#!/usr/bin/env node
// End-to-end smoke test of the real deployment (infra/compose.yaml):
// images are built, the stack is started with random secrets on a free
// loopback port, exercised over verified HTTPS, restarted, and removed.
//
// TLS verification is never disabled. The script trusts exactly one thing:
// the root certificate it reads from this stack's own Caddy container.
//
// Requires Docker. Takes several minutes on the first run (image builds).
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const composeFile = path.join(root, 'infra', 'compose.yaml');
const project = `ownhealth-smoke-${randomBytes(4).toString('hex')}`;
const keep = process.argv.includes('--keep');
const secret = () => randomBytes(24).toString('hex');

const results = [];
function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition) });
  process.stdout.write(
    `${condition ? '  ok  ' : ' FAIL '} ${name}${condition || !detail ? '' : ` (${detail})`}\n`,
  );
}
function step(title) {
  process.stdout.write(`\n=== ${title} ===\n`);
}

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

function run(command, args, { input, inherit = false } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: [
        input === undefined ? 'ignore' : 'pipe',
        inherit ? 'inherit' : 'pipe',
        inherit ? 'inherit' : 'pipe',
      ],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk) => (stdout += chunk));
    child.stderr?.on('data', (chunk) => (stderr += chunk));
    child.once('error', reject);
    child.once('exit', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    if (input !== undefined) {
      child.stdin.end(input);
    }
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * `docker run` that is expected to exit on its own; the named container is removed
 * after `timeoutMs` if it does not. `args` must contain `--name <name>`.
 */
async function runWithTimeout(args, timeoutMs) {
  const name = args[args.indexOf('--name') + 1];
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    void run('docker', ['rm', '-f', name]);
  }, timeoutMs);
  const result = await run('docker', args);
  clearTimeout(timer);
  return { ...result, timedOut };
}

/**
 * Drives an interactive program: waits for each prompt to appear in the
 * output, then types the answer.
 */
function runInteractive(command, args, steps, timeoutMs = 180_000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: root, stdio: ['pipe', 'pipe', 'pipe'] });
    let output = '';
    let searchFrom = 0;
    let next = 0;
    const timer = setTimeout(() => child.kill(), timeoutMs);
    const onData = (chunk) => {
      output += chunk;
      while (next < steps.length) {
        const found = output.indexOf(steps[next].expect, searchFrom);
        if (found === -1) {
          break;
        }
        searchFrom = found + steps[next].expect.length;
        child.stdin.write(`${steps[next].answer}\n`);
        next += 1;
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.once('error', reject);
    child.once('exit', (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, output, answered: next });
    });
  });
}

async function main() {
  const port = await freePort();
  const origin = `https://localhost:${port}`;
  const secrets = {
    auth: secret(),
    receipt: randomBytes(32).toString('hex'),
    superuser: secret(),
    migrator: secret(),
    app: secret(),
    backup: secret(),
  };
  const account = {
    email: `smoke-${randomBytes(3).toString('hex')}@example.test`,
    name: 'Smoke Test',
    password: `OH-TEST-PW-${secret()}`,
  };

  // The env file lives outside the repository and is deleted afterwards.
  const workDir = mkdtempSync(path.join(tmpdir(), 'ownhealth-smoke-'));
  const envFile = path.join(workDir, '.env');
  writeFileSync(
    envFile,
    [
      'OWNHEALTH_HOSTNAME=localhost',
      `OWNHEALTH_HTTPS_PORT=${port}`,
      `OWNHEALTH_ORIGIN=${origin}`,
      'OWNHEALTH_BIND_ADDRESS=127.0.0.1',
      `OWNHEALTH_AUTH_SECRET=${secrets.auth}`,
      `OWNHEALTH_RECEIPT_HMAC_KEY=${secrets.receipt}`,
      `OWNHEALTH_DB_SUPERUSER_PASSWORD=${secrets.superuser}`,
      `OWNHEALTH_DB_MIGRATOR_PASSWORD=${secrets.migrator}`,
      `OWNHEALTH_DB_APP_PASSWORD=${secrets.app}`,
      `OWNHEALTH_DB_BACKUP_PASSWORD=${secrets.backup}`,
      '',
    ].join('\n'),
    { mode: 0o600 },
  );

  const imageOverride = path.join(workDir, 'image-tags.yaml');
  const images = {
    web: `${project}-web:local`,
    tools: `${project}-tools:local`,
    caddy: `${project}-caddy:local`,
  };
  writeFileSync(
    imageOverride,
    `services:
  web:
    image: ${images.web}
  migrate:
    image: ${images.tools}
  admin:
    image: ${images.tools}
  caddy:
    image: ${images.caddy}
`,
    { mode: 0o600 },
  );
  const composeArgs = [
    'compose',
    '-p',
    project,
    '--env-file',
    envFile,
    '-f',
    composeFile,
    '-f',
    imageOverride,
  ];
  const compose = (args, options) => run('docker', [...composeArgs, ...args], options);
  const exec = (service, command) => compose(['exec', '-T', service, ...command]);

  let rootCertificate = '';
  function request(method, pathname, { headers = {}, body, ca = rootCertificate } = {}) {
    return new Promise((resolve, reject) => {
      const req = https.request(
        {
          host: '127.0.0.1',
          port,
          servername: 'localhost',
          method,
          path: pathname,
          headers: { host: `localhost:${port}`, ...headers },
          // Verification stays on. `ca` replaces the default trust store.
          ...(ca ? { ca } : {}),
          agent: false,
          timeout: 15_000,
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () =>
            resolve({
              status: res.statusCode,
              headers: res.headers,
              body: Buffer.concat(chunks).toString('utf8'),
            }),
          );
        },
      );
      req.once('timeout', () => req.destroy(new Error('request timed out')));
      req.once('error', reject);
      req.end(body);
    });
  }
  const json = (method, pathname, value, headers = {}) =>
    request(method, pathname, {
      headers: { 'content-type': 'application/json', origin, ...headers },
      body: JSON.stringify(value),
    });
  const login = (password = account.password, headers = {}) =>
    json('POST', '/api/v1/auth/login', { email: account.email, password }, headers);
  const cookieOf = (response) => (response.headers['set-cookie']?.[0] ?? '').split(';')[0];

  async function waitForReady(expectedStatus, seconds) {
    const deadline = Date.now() + seconds * 1000;
    let last = 'no response';
    while (Date.now() < deadline) {
      try {
        const response = await request('GET', '/api/v1/health/ready');
        if (response.status === expectedStatus) {
          return response;
        }
        last = `status ${response.status}`;
      } catch (error) {
        last = error instanceof Error ? error.message : String(error);
      }
      await sleep(1000);
    }
    throw new Error(`readiness never became ${expectedStatus}: ${last}`);
  }

  try {
    step(`Building and starting the stack (${project}, ${origin})`);
    const up = await compose(['up', '-d', '--build', '--wait'], { inherit: true });
    if (up.code !== 0) {
      throw new Error('docker compose up failed');
    }

    step('Exposure');
    const ps = await compose(['ps', '--all', '--format', 'json']);
    const containers = ps.stdout
      .trim()
      .split('\n')
      .filter(Boolean)
      .flatMap((line) => {
        const parsed = JSON.parse(line);
        return Array.isArray(parsed) ? parsed : [parsed];
      });
    const published = (service) =>
      (containers.find((container) => container.Service === service)?.Publishers ?? []).filter(
        (publisher) => publisher.PublishedPort > 0,
      );
    check('PostgreSQL publishes no host port', published('db').length === 0);
    check('the web application publishes no host port', published('web').length === 0);
    const caddyPorts = published('caddy');
    check(
      'the reverse proxy publishes exactly one port, on the loopback interface',
      caddyPorts.length === 1 &&
        caddyPorts[0].URL === '127.0.0.1' &&
        caddyPorts[0].PublishedPort === port,
      JSON.stringify(caddyPorts),
    );
    const network = await run('docker', [
      'network',
      'inspect',
      `${project}_backend`,
      '--format',
      '{{.Internal}}',
    ]);
    check(
      'the backend network is internal (no route to the outside)',
      network.stdout.trim() === 'true',
    );
    const migrate = containers.find((container) => container.Service === 'migrate');
    check(
      'the migration job ran to completion before the application started',
      migrate?.State === 'exited' && migrate?.ExitCode === 0,
    );

    step('TLS');
    const certificate = await exec('caddy', ['cat', '/data/caddy/pki/authorities/local/root.crt']);
    rootCertificate = certificate.stdout;
    check(
      'the proxy issued a root certificate for its private CA',
      rootCertificate.includes('BEGIN CERTIFICATE'),
    );
    const untrusted = await request('GET', '/api/v1/health/live', { ca: null }).then(
      () => 'accepted',
      (error) => error.code ?? error.message,
    );
    check(
      'a client that does not trust the private CA refuses the connection',
      untrusted !== 'accepted',
      untrusted,
    );
    const ready = await waitForReady(200, 60);
    check('readiness succeeds over verified HTTPS', ready.status === 200);
    check(
      'the readiness body discloses nothing but a status',
      ready.body === '{"status":"ok"}',
      ready.body,
    );
    check(
      'health responses are not cacheable',
      ready.headers['cache-control'] === 'private, no-store',
    );
    check(
      'responses do not advertise server software',
      !ready.headers.server && !ready.headers.via && !ready.headers['x-powered-by'],
    );
    const plainHttp = await fetch(`http://127.0.0.1:${port}/api/v1/health/live`, {
      signal: AbortSignal.timeout(5000),
    }).then(
      (response) => response.status,
      () => 'refused',
    );
    check('plain HTTP is not served on the published port', plainHttp !== 200, String(plainHttp));

    step('No account, no default credentials');
    const anonymousPage = await request('GET', '/');
    check(
      'an unauthenticated page request is redirected to the login page',
      anonymousPage.status === 307 && anonymousPage.headers.location === `${origin}/login`,
      `${anonymousPage.status} ${anonymousPage.headers.location}`,
    );
    const anonymousSession = await request('GET', '/api/v1/auth/session');
    check('an unauthenticated API request is rejected', anonymousSession.status === 401);
    const beforeAccount = await login();
    check('nobody can sign in before the account is created', beforeAccount.status === 401);

    step('Language');
    const htmlLang = (body) => /<html\b[^>]*\slang="([^"]+)"/.exec(body)?.[1] ?? null;
    const german = await request('GET', '/login', {
      headers: { 'accept-language': 'de-AT, en;q=0.5' },
    });
    check(
      'the login page renders in German from the built image for a German browser',
      german.status === 200 && htmlLang(german.body) === 'de' && german.body.includes('Sprache'),
      `${german.status} ${htmlLang(german.body)}`,
    );
    const chosen = await request('GET', '/login', {
      headers: { 'accept-language': 'de', cookie: 'ownhealth-locale=en' },
    });
    check(
      'a language stored on the device overrides the browser language',
      chosen.status === 200 && htmlLang(chosen.body) === 'en',
      `${chosen.status} ${htmlLang(chosen.body)}`,
    );
    const webLog = await compose(['logs', '--no-color', 'web']);
    const webLogText = `${webLog.stdout}${webLog.stderr}`;
    check(
      'the web container logged no fatal catalogue error',
      webLog.code === 0 && !webLogText.includes('i18n.catalogue.fatal'),
      webLogText.slice(-300),
    );
    const catalogueDir = await exec('web', [
      'sh',
      '-c',
      'printf %s "$OWNHEALTH_CATALOGUE_DIR"; ls "$OWNHEALTH_CATALOGUE_DIR" | grep -c "^en.json$"',
    ]);
    check(
      'the image reads the catalogues from an absolute path that contains en.json',
      catalogueDir.stdout.trim() === '/app/packages/i18n/catalogues1',
      catalogueDir.stdout.trim(),
    );
    // Negative control: the same image with a wrong catalogue path must not start.
    const misconfigured = await runWithTimeout(
      [
        'run',
        '--rm',
        '--name',
        `${project}-catalogue-probe`,
        '--network',
        'none',
        '--read-only',
        '-e',
        'OWNHEALTH_CATALOGUE_DIR=/app/packages/i18n/missing',
        images.web,
      ],
      60_000,
    );
    check(
      'the image stops with i18n.catalogue.fatal when the catalogue path is wrong',
      misconfigured.code !== 0 &&
        !misconfigured.timedOut &&
        `${misconfigured.stdout}${misconfigured.stderr}`.includes('i18n.catalogue.fatal'),
      `exit ${misconfigured.code}${misconfigured.timedOut ? ', timed out' : ''}`,
    );

    step('Administrative account creation');
    // The documented interactive path, on a real pseudo-terminal: `script`
    // allocates one inside the container, so the hidden password prompt is
    // exercised exactly as an operator would see it.
    const created = await runInteractive(
      'docker',
      [
        ...composeArgs,
        'run',
        '--rm',
        '-T',
        '--entrypoint',
        'script',
        'admin',
        '-qec',
        'sh /repo/infra/docker/tools-entrypoint.sh admin create-user',
        '/dev/null',
      ],
      [
        { expect: 'E-mail: ', answer: account.email },
        { expect: 'Display name: ', answer: account.name },
        { expect: 'Password (', answer: account.password },
        { expect: 'Repeat password: ', answer: account.password },
      ],
    );
    check(
      'the admin CLI creates the account interactively',
      created.code === 0 &&
        created.answered === 4 &&
        created.output.includes(`Created account ${account.email}`),
      created.output.slice(-300),
    );
    check(
      'the password prompt does not echo what is typed',
      !created.output.includes(account.password),
    );
    const again = await compose(
      [
        'run',
        '--rm',
        '-T',
        'admin',
        'create-user',
        '--email',
        `second-${account.email}`,
        '--name',
        'Second',
        '--password-stdin',
      ],
      { input: `${account.password}\n` },
    );
    check(
      'the admin CLI refuses a second account',
      again.code !== 0 && `${again.stdout}${again.stderr}`.includes('An account already exists'),
    );
    const status = await compose(['run', '--rm', '-T', 'migrate', 'migrate-status']);
    check(
      'the migration status command reports an up-to-date schema',
      status.code === 0 &&
        `${status.stdout}${status.stderr}`.includes('Database schema is up to date'),
    );

    step('Sign-in through the reverse proxy');
    const wrong = await login('OH-TEST-PW-wrong-password');
    check('a wrong password is rejected', wrong.status === 401);
    const signedIn = await login();
    const setCookie = signedIn.headers['set-cookie']?.[0] ?? '';
    check('the correct password signs in', signedIn.status === 200);
    check(
      'the session cookie is Secure, HttpOnly, SameSite and host-only',
      /; Secure/i.test(setCookie) &&
        /; HttpOnly/i.test(setCookie) &&
        /; SameSite=Lax/i.test(setCookie) &&
        !/; Domain=/i.test(setCookie),
    );
    const cookie = cookieOf(signedIn);
    const session = await request('GET', '/api/v1/auth/session', { headers: { cookie } });
    check('the session is valid', session.status === 200 && session.body.includes(account.email));
    check(
      'the session response is not cacheable',
      session.headers['cache-control'] === 'private, no-store',
    );
    const page = await request('GET', '/', { headers: { cookie } });
    check(
      'the landing page renders the signed-in identity',
      page.status === 200 && page.body.includes(account.email),
    );
    check(
      'the landing page is not cacheable',
      /no-store/.test(page.headers['cache-control'] ?? '') &&
        /private/.test(page.headers['cache-control'] ?? ''),
    );
    check(
      'the landing page carries a nonce-based Content Security Policy',
      /'nonce-[^']+'/.test(page.headers['content-security-policy'] ?? ''),
    );
    const foreign = await json(
      'POST',
      '/api/v1/auth/logout',
      {},
      { origin: 'https://evil.example', cookie },
    );
    check('a cross-origin logout is rejected', foreign.status === 403);

    step('Isolation through the reverse proxy');
    const second = cookieOf(await login());
    const mixed = await Promise.all(
      Array.from({ length: 10 }, () => [
        request('GET', '/', { headers: { cookie } }),
        request('GET', '/api/v1/auth/session'),
        request('GET', '/'),
        request('GET', '/api/v1/auth/session', { headers: { cookie: second } }),
      ]).flat(),
    );
    const anonymous = mixed.filter((_, index) => index % 4 === 1 || index % 4 === 2);
    check(
      'interleaved anonymous requests never receive a signed-in response',
      anonymous.every(
        (response) => !response.body.includes(account.email) && response.status !== 200,
      ),
    );
    check(
      'every proxied response is marked private and no-store',
      mixed.every(
        (response) =>
          /no-store/.test(response.headers['cache-control'] ?? '') &&
          /private/.test(response.headers['cache-control'] ?? ''),
      ),
    );
    const loggedOut = await json('POST', '/api/v1/auth/logout', {}, { cookie: second });
    const afterLogout = await request('GET', '/api/v1/auth/session', {
      headers: { cookie: second },
    });
    const stillValid = await request('GET', '/api/v1/auth/session', { headers: { cookie } });
    check(
      'logout invalidates that session and only that session',
      loggedOut.status === 204 && afterLogout.status === 401 && stillValid.status === 200,
    );

    step('Containers');
    const ids = {};
    for (const service of ['web', 'caddy', 'db']) {
      ids[service] = (await exec(service, ['id', '-u'])).stdout.trim();
    }
    check(
      'no container runs as root',
      Object.values(ids).every((id) => id !== '' && id !== '0'),
      JSON.stringify(ids),
    );
    const webEnv = (await exec('web', ['env'])).stdout;
    check(
      'the web container holds neither the migration nor the superuser credential',
      !webEnv.includes(secrets.migrator) &&
        !webEnv.includes(secrets.superuser) &&
        !webEnv.includes('MIGRATION_DATABASE_URL'),
    );
    check(
      'the web container does not enable the test-only locales',
      !webEnv.includes('OWNHEALTH_TEST_LOCALES'),
    );
    const tooling = await exec('web', [
      'sh',
      '-c',
      'ls /app/node_modules/prisma /app/packages/database/prisma 2>/dev/null | head -n 1',
    ]);
    check(
      'the web image contains neither the Prisma CLI nor migration files',
      tooling.stdout.trim() === '',
    );
    // Both images redistribute OwnHealth and bundled third-party material (ADR 0024).
    const licenceFiles = 'test -s LICENSE && test -s THIRD_PARTY_NOTICES.md && echo present';
    const webLicence = await exec('web', ['sh', '-c', licenceFiles]);
    check(
      'the web image carries LICENSE and THIRD_PARTY_NOTICES.md',
      webLicence.stdout.trim() === 'present',
      `${webLicence.stdout}${webLicence.stderr}`.trim(),
    );
    const toolsLicence = await runWithTimeout(
      [
        'run',
        '--rm',
        '--name',
        `${project}-licence-probe`,
        '--network',
        'none',
        '--entrypoint',
        'sh',
        images.tools,
        '-c',
        licenceFiles,
      ],
      60_000,
    );
    check(
      'the tools image carries LICENSE and THIRD_PARTY_NOTICES.md',
      toolsLicence.stdout.trim() === 'present' && !toolsLicence.timedOut,
      `${toolsLicence.stdout}${toolsLicence.stderr}`.trim(),
    );
    const egress = await exec('web', [
      'node',
      '-e',
      "fetch('https://example.com',{signal:AbortSignal.timeout(4000)}).then(()=>process.exit(0),()=>process.exit(7))",
    ]);
    check(
      'the web container cannot make outbound requests',
      egress.code === 7,
      `exit ${egress.code}`,
    );

    step('Readiness follows the database');
    await compose(['stop', 'db']);
    const down = await waitForReady(503, 40);
    check('readiness reports unavailable while PostgreSQL is down', down.status === 503);
    check(
      'the failure body discloses nothing but a status',
      down.body === '{"status":"unavailable"}',
      down.body,
    );
    await compose(['start', 'db']);
    await waitForReady(200, 90);
    check('readiness recovers when PostgreSQL is back', true);

    step('Restart with persistent data');
    await compose(['down']);
    const restarted = await compose(['up', '-d', '--wait'], { inherit: true });
    check('the stack starts again', restarted.code === 0);
    await waitForReady(200, 60);
    const migrateLog = await compose(['logs', '--no-color', 'migrate']);
    check(
      'the second start finds no pending migrations',
      migrateLog.stdout.includes('No pending migrations to apply'),
    );
    const afterRestart = await login();
    check('the account survives the restart', afterRestart.status === 200);
    const oldSession = await request('GET', '/api/v1/auth/session', { headers: { cookie } });
    check('sessions are stored server-side and survive the restart', oldSession.status === 200);

    step('Client address cannot be spoofed past the proxy');
    let limitedAfter = 0;
    for (let attempt = 1; attempt <= 6 && limitedAfter === 0; attempt += 1) {
      const response = await login('OH-TEST-PW-guess', {
        'x-ownhealth-client-ip': `203.0.113.${attempt}`,
        'x-forwarded-for': `203.0.113.${attempt}`,
      });
      if (response.status === 429) {
        limitedAfter = attempt;
      }
    }
    check(
      'login attempts are rate limited even when the client varies forwarding headers',
      limitedAfter > 0 && limitedAfter <= 5,
      `limited after ${limitedAfter}`,
    );

    step('Logs');
    const logs = await compose(['logs', '--no-color']);
    const allLogs = `${logs.stdout}${logs.stderr}`;
    const leaks = [
      ['the account password', account.password],
      ['the auth secret', secrets.auth],
      ['the receipt HMAC key', secrets.receipt],
      ['the superuser password', secrets.superuser],
      ['the migrator password', secrets.migrator],
      ['the app password', secrets.app],
      ['a session cookie', cookie.split('=')[1] ?? 'missing-cookie'],
      ['the account e-mail', account.email],
    ].filter(([, needle]) => allLogs.includes(needle));
    check(
      'container logs contain no secret, session or account identifier',
      leaks.length === 0,
      leaks.map(([label]) => label).join(', '),
    );
  } catch (error) {
    check('smoke test completed', false, error instanceof Error ? error.message : String(error));
    const logs = await compose(['logs', '--no-color', '--tail', '40']);
    process.stdout.write(`\n--- container logs (tail) ---\n${logs.stdout}${logs.stderr}\n`);
  } finally {
    if (keep) {
      process.stdout.write(
        `\nStack kept running. Env file: ${envFile}\nRemove with: docker compose -p ${project} --env-file "${envFile}" -f infra/compose.yaml -f "${imageOverride}" down --volumes\n`,
      );
    } else {
      step('Removing the stack and its volumes');
      const removed = await compose(['down', '--volumes', '--remove-orphans'], { inherit: true });
      check('the isolated stack and volumes were removed', removed.code === 0);
      if (removed.code === 0) {
        for (const image of Object.values(images)) {
          const inspected = await run('docker', ['image', 'inspect', image]);
          if (inspected.code === 0) {
            const result = await run('docker', ['image', 'rm', image]);
            check(`the isolated image ${image} was removed`, result.code === 0, result.stderr);
          }
        }
      }
      rmSync(workDir, { recursive: true, force: true });
    }
  }

  const failed = results.filter((result) => !result.ok);
  process.stdout.write(`\n${results.length - failed.length} of ${results.length} checks passed.\n`);
  if (failed.length > 0) {
    process.exit(1);
  }
}

main().catch((error) => {
  process.stderr.write(`\n${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
