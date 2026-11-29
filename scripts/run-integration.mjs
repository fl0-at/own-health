#!/usr/bin/env node
// Runs the PostgreSQL integration tests against a fresh, real PostgreSQL.
//
//   1. starts a throwaway PostgreSQL container (infra/compose.dev.yaml) with
//      random per-run passwords; nothing is written to disk,
//   2. applies the committed migrations with the migration role, twice
//      (the second run must be a no-op),
//   3. runs the bootstrap tests on the still-empty database (no default
//      account, administrative CLI),
//   4. runs the database tests and the HTTP tests against the production
//      build of the web application using the least-privilege runtime role,
//   5. runs the Playwright browser tests against the same production build,
//      behind a local TLS-terminating forwarder that plays the reverse proxy,
//   6. removes the container and its data.
//
// Requires Docker and a prior `pnpm generate && pnpm build`.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const webDir = path.join(root, 'apps', 'web');
const databaseDir = path.join(root, 'packages', 'database');
const composeFile = path.join(root, 'infra', 'compose.dev.yaml');
const project = `ownhealth-it-${randomBytes(4).toString('hex')}`;

const secret = () => randomBytes(24).toString('hex');

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function run(command, args, { cwd = root, env = process.env, capture = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    });
    let output = '';
    if (capture) {
      child.stdout.on('data', (chunk) => (output += chunk));
      child.stderr.on('data', (chunk) => (output += chunk));
    }
    child.once('error', reject);
    child.once('exit', (code) => resolve({ code: code ?? 1, output }));
  });
}

/**
 * A throwaway self-signed certificate for `localhost`, valid for one day. It is
 * minted by the OpenSSL that ships in the pinned PostgreSQL image (so no host tool
 * or extra dependency is needed), is held only in memory, and dies with this run.
 */
async function localhostCertificate(composeArgs, env) {
  const result = await run(
    'docker',
    [
      ...composeArgs,
      'exec',
      '-T',
      'db',
      'openssl',
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost',
      '-keyout',
      '-',
      '-out',
      '-',
    ],
    { env, capture: true },
  );
  const key = /-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----/.exec(result.output);
  const cert = /-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/.exec(result.output);
  if (result.code !== 0 || !key || !cert) {
    throw new Error('Could not create the throwaway TLS certificate for the browser tests');
  }
  return { key: `${key[0]}\n`, cert: `${cert[0]}\n` };
}

/**
 * Terminates TLS on the loopback interface and forwards every request, streamed and
 * unchanged, to the application over plain HTTP, as Caddy does in the deployment.
 * The production build only accepts an https public origin.
 */
function startTlsForwarder({ key, cert }, listenPort, upstreamPort) {
  const server = https.createServer({ key, cert }, (request, response) => {
    const upstream = http.request(
      {
        host: '127.0.0.1',
        port: upstreamPort,
        method: request.method,
        path: request.url,
        headers: request.headers,
      },
      (upstreamResponse) => {
        response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.rawHeaders);
        upstreamResponse.pipe(response);
      },
    );
    upstream.once('error', () => {
      if (!response.headersSent) {
        response.writeHead(502);
      }
      response.end();
    });
    request.pipe(upstream);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, '127.0.0.1', () => resolve(server));
  });
}

function step(title) {
  process.stdout.write(`\n=== ${title} ===\n`);
}

async function main() {
  if (!existsSync(path.join(webDir, '.next', 'BUILD_ID'))) {
    throw new Error('No production build found. Run `pnpm generate && pnpm build` first.');
  }

  const port = await freePort();
  const passwords = { superuser: secret(), migrator: secret(), app: secret(), backup: secret() };
  const composeEnv = {
    ...process.env,
    OWNHEALTH_DB_SUPERUSER_PASSWORD: passwords.superuser,
    OWNHEALTH_DB_MIGRATOR_PASSWORD: passwords.migrator,
    OWNHEALTH_DB_APP_PASSWORD: passwords.app,
    OWNHEALTH_DB_BACKUP_PASSWORD: passwords.backup,
    OWNHEALTH_DEV_DB_PORT: String(port),
  };
  const composeArgs = ['compose', '-p', project, '-f', composeFile];
  const compose = (...args) => run('docker', [...composeArgs, ...args], { env: composeEnv });

  const testEnv = {
    ...process.env,
    CHECKPOINT_DISABLE: '1',
    NEXT_TELEMETRY_DISABLED: '1',
    DATABASE_URL: `postgresql://ownhealth_app:${passwords.app}@127.0.0.1:${port}/ownhealth`,
    BACKUP_DATABASE_URL: `postgresql://ownhealth_backup:${passwords.backup}@127.0.0.1:${port}/ownhealth`,
    MIGRATION_DATABASE_URL: `postgresql://ownhealth_migrator:${passwords.migrator}@127.0.0.1:${port}/ownhealth`,
    // The public origin as a reverse proxy would present it. The tests talk
    // plain HTTP to the application directly, exactly like the proxy does.
    OWNHEALTH_ORIGIN: 'https://ownhealth.test',
    OWNHEALTH_AUTH_SECRET: secret(),
  };

  const prisma = path.join(databaseDir, 'node_modules', 'prisma', 'build', 'index.js');
  const vitest = (dir) => path.join(dir, 'node_modules', 'vitest', 'vitest.mjs');
  const forwarded = process.argv.slice(2);
  let failed = false;

  try {
    step(`Starting throwaway PostgreSQL (${project}, 127.0.0.1:${port})`);
    if ((await compose('up', '-d', '--wait')).code !== 0) {
      throw new Error('PostgreSQL did not start');
    }

    step('prisma migrate deploy on the empty database (migration role)');
    const first = await run(process.execPath, [prisma, 'migrate', 'deploy'], {
      cwd: databaseDir,
      env: testEnv,
    });
    if (first.code !== 0) {
      throw new Error('prisma migrate deploy failed');
    }

    step('prisma migrate deploy again (must be a no-op)');
    const second = await run(process.execPath, [prisma, 'migrate', 'deploy'], {
      cwd: databaseDir,
      env: testEnv,
      capture: true,
    });
    process.stdout.write(second.output);
    if (second.code !== 0 || !second.output.includes('No pending migrations to apply')) {
      throw new Error('second prisma migrate deploy was not a no-op');
    }

    step('The migrated database matches schema.prisma (no drift)');
    const drift = await run(
      process.execPath,
      [
        prisma,
        'migrate',
        'diff',
        '--from-config-datasource',
        '--to-schema',
        'prisma/schema.prisma',
        '--exit-code',
      ],
      { cwd: databaseDir, env: testEnv, capture: true },
    );
    process.stdout.write(drift.output);
    if (drift.code !== 0 || !drift.output.includes('No difference detected')) {
      throw new Error('the committed migrations and schema.prisma have drifted apart');
    }

    const suites = [
      ['Bootstrap: empty database, administrative CLI', webDir, ['--project', 'bootstrap']],
      ['Database: constraints, ownership, privileges, fidelity', databaseDir, []],
      [
        'HTTP: authentication, origin checks, caching, isolation',
        webDir,
        ['--project', 'integration'],
      ],
    ];
    for (const [title, dir, args] of suites) {
      step(title);
      const result = await run(process.execPath, [vitest(dir), 'run', ...args, ...forwarded], {
        cwd: dir,
        env: testEnv,
      });
      if (result.code !== 0) {
        failed = true;
        process.stdout.write(`\nFAILED: ${title}\n`);
      }
    }

    const appPort = await freePort();
    const tlsPort = await freePort();
    const browserEnv = {
      ...testEnv,
      NODE_OPTIONS: [process.env.NODE_OPTIONS, '--conditions=react-server']
        .filter(Boolean)
        .join(' '),
      // What the browser sees; 'localhost' resolves locally without host rules.
      OWNHEALTH_ORIGIN: `https://localhost:${tlsPort}`,
      OWNHEALTH_BROWSER_PORT: String(appPort),
    };
    step('Browser: Chromium against the production build behind a local TLS forwarder');
    const forwarder = await startTlsForwarder(
      await localhostCertificate(composeArgs, composeEnv),
      tlsPort,
      appPort,
    );
    let browserResult;
    try {
      browserResult = await run(
        process.execPath,
        [path.join(webDir, 'node_modules', '@playwright', 'test', 'cli.js'), 'test'],
        { cwd: webDir, env: browserEnv },
      );
    } finally {
      forwarder.closeAllConnections();
      forwarder.close();
    }
    if (browserResult.code !== 0) {
      failed = true;
      process.stdout.write('\nFAILED: Browser authentication and navigation\n');
    }
  } finally {
    step('Removing the throwaway PostgreSQL');
    await compose('down', '--volumes', '--remove-orphans');
  }

  if (failed) {
    throw new Error('integration tests failed');
  }
  process.stdout.write('\nAll integration suites passed.\n');
}

main().catch((error) => {
  process.stderr.write(`\n${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
