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
//   5. removes the container and its data.
//
// Requires Docker and a prior `pnpm generate && pnpm build`.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, rmSync } from 'node:fs';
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
  const compose = (...args) =>
    run('docker', ['compose', '-p', project, '-f', composeFile, ...args], { env: composeEnv });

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

    const browserPort = await freePort();
    const browserOrigin = `http://127.0.0.1:${browserPort}`;
    const browserEnv = {
      ...testEnv,
      NODE_ENV: 'development',
      NODE_OPTIONS: [process.env.NODE_OPTIONS, '--conditions=react-server']
        .filter(Boolean)
        .join(' '),
      OWNHEALTH_ORIGIN: browserOrigin,
      OWNHEALTH_BROWSER_PORT: String(browserPort),
    };
    step('Browser: authentication and navigation in Chromium (direct Next.js app)');
    // Start `next dev` from an empty dev cache. A Turbopack dev cache persisted by an
    // earlier run was observed to put the dev server into a recompile/reload loop
    // ("Compiled in 2ms" after every browser log), so pages never hydrated. The
    // production build in .next is not touched.
    rmSync(path.join(webDir, '.next', 'dev'), { recursive: true, force: true });
    const browserResult = await run(
      process.execPath,
      [path.join(webDir, 'node_modules', '@playwright', 'test', 'cli.js'), 'test'],
      { cwd: webDir, env: browserEnv },
    );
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
