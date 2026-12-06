#!/usr/bin/env node
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import https from 'node:https';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const composeFile = path.join(root, 'infra', 'compose.yaml');
const backupComposeFile = path.join(root, 'infra', 'compose.backup.yaml');
const restoreComposeFile = path.join(root, 'infra', 'compose.restore.yaml');
// Exact infra/postgres/initdb/10-ownhealth-roles.sh from commit c43b356beacf3728dc3deb50232aa021898af339.
const historicalRolesFixture = path.join(
  root,
  'infra',
  'postgres',
  'test-fixtures',
  'c43b356-10-ownhealth-roles.sh',
);
const historicalRolesSha256 = '99db7eb4cbef38d8e8e902cb9659f057a2b808d111be82f77b4b9140ae21d4c2';
const sessionCookieName = '__Secure-ownhealth.session_token';
const uid = typeof process.getuid === 'function' ? process.getuid() : 1000;
const gid = typeof process.getgid === 'function' ? process.getgid() : 1000;
const sensitiveValues = new Set();

function redact(value) {
  for (const secret of [...sensitiveValues].sort((a, b) => b.length - a.length)) {
    if (secret) value = value.replaceAll(secret, '[REDACTED]');
  }
  return value
    .replace(/(postgres(?:ql)?:\/\/[^:\s/]+:)[^@\s]+@/gi, '$1[REDACTED]@')
    .replace(/AGE-SECRET-KEY-[A-Z0-9]+/g, '[REDACTED]');
}

function step(message) {
  process.stdout.write(`\n=== ${message} ===\n`);
}

function run(command, args, { cwd = root, env = process.env, input } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      env,
      stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.once('error', reject);
    child.once('close', (code) => resolve({ code: code ?? 1, stdout, stderr }));
    if (input !== undefined) {
      child.stdin.end(input);
    }
  });
}

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

function composeArgs(project, envFile, overrideFile, extraFiles = [], profiles = []) {
  return [
    'compose',
    ...profiles.flatMap((profile) => ['--profile', profile]),
    '-p',
    project,
    '--env-file',
    envFile,
    '-f',
    composeFile,
    ...extraFiles.flatMap((file) => ['-f', file]),
    '-f',
    overrideFile,
  ];
}

async function runCompose(project, envFile, overrideFile, extraFiles, args, options = {}) {
  const commandArgs = [
    ...composeArgs(project, envFile, overrideFile, extraFiles, options.profiles),
    ...args,
  ];
  const result = await run('docker', commandArgs, { env: options.env, input: options.input });
  if (result.code !== 0) {
    process.stderr.write(
      redact(
        `docker ${commandArgs.map((arg) => JSON.stringify(arg)).join(' ')} failed (exit ${result.code}).\n${result.stderr}\n`,
      ),
    );
  }
  return result;
}

function writeEnvFile(file, config) {
  for (const [key, value] of Object.entries(config)) {
    if (/password|secret/i.test(key)) sensitiveValues.add(value);
  }
  const lines = [
    'OWNHEALTH_HOSTNAME=localhost',
    `OWNHEALTH_HTTPS_PORT=${config.port}`,
    `OWNHEALTH_ORIGIN=https://localhost:${config.port}`,
    'OWNHEALTH_BIND_ADDRESS=127.0.0.1',
    `OWNHEALTH_AUTH_SECRET=${config.authSecret}`,
    `OWNHEALTH_RECEIPT_HMAC_KEY=${config.receiptSecret}`,
    `OWNHEALTH_DB_SUPERUSER_PASSWORD=${config.superuserPassword}`,
    `OWNHEALTH_DB_MIGRATOR_PASSWORD=${config.migratorPassword}`,
    `OWNHEALTH_DB_APP_PASSWORD=${config.appPassword}`,
    `OWNHEALTH_DB_BACKUP_PASSWORD=${config.backupPassword}`,
    `OWNHEALTH_AGE_RECIPIENT=${config.recipient}`,
    `OWNHEALTH_BACKUP_DIR=${config.backupDir}`,
    `OWNHEALTH_BACKUP_UID=${uid}`,
    `OWNHEALTH_BACKUP_GID=${gid}`,
    'OWNHEALTH_BACKUP_TMPFS_SIZE=1g',
  ];
  if (config.restoreProject) {
    lines.push(
      `OWNHEALTH_RESTORE_TARGET_PROJECT=${config.restoreProject}`,
      `OWNHEALTH_RESTORE_CONFIRMATION='RESTORE ${config.restoreProject}'`,
    );
  }
  writeFileSync(file, `${lines.join('\n')}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
}

function imageOverride(file, suffix) {
  const contents = `services:
  migrate:
    image: ownhealth-restore-drill-${suffix}-tools:local
  admin:
    image: ownhealth-restore-drill-${suffix}-tools:local
  web:
    image: ownhealth-restore-drill-${suffix}-web:local
  caddy:
    image: ownhealth-restore-drill-${suffix}-caddy:local
  backup:
    profiles: [backup]
    image: ownhealth-restore-drill-${suffix}-backup:local
  restore:
    profiles: [restore]
    image: ownhealth-restore-drill-${suffix}-backup:local
`;
  writeFileSync(file, contents, { mode: 0o600 });
  return {
    web: `ownhealth-restore-drill-${suffix}-web:local`,
    caddy: `ownhealth-restore-drill-${suffix}-caddy:local`,
    tools: `ownhealth-restore-drill-${suffix}-tools:local`,
    backup: `ownhealth-restore-drill-${suffix}-backup:local`,
  };
}

function migrationOverride(file, migrationsDir) {
  writeFileSync(
    file,
    `services:
  migrate:
    volumes:
      - type: bind
        source: ${JSON.stringify(migrationsDir)}
        target: /repo/packages/database/prisma/migrations
        read_only: true
`,
    { mode: 0o600 },
  );
}

function assertCommand(result, message) {
  if (result.code !== 0) {
    throw new Error(`${message}\n${redact(result.stderr)}`);
  }
  return result;
}

function keyFromOutput(result) {
  assertCommand(result, 'Could not generate an ephemeral age identity.');
  const publicKey = `${result.stdout}\n${result.stderr}`.match(/# public key: (age1\S+)/)?.[1];
  const privateKey = result.stdout.match(/^AGE-SECRET-KEY-[A-Z0-9]+$/m)?.[0];
  if (!publicKey || !privateKey) {
    throw new Error('Age key generation returned an invalid identity.');
  }
  return { publicKey, privateKey: `${privateKey}\n` };
}

function request(port, ca, method, pathname, { cookie, json, origin } = {}) {
  return new Promise((resolve, reject) => {
    const body = json === undefined ? undefined : JSON.stringify(json);
    const headers = {};
    if (cookie) headers['cookie'] = cookie;
    if (origin) headers['origin'] = origin;
    if (body !== undefined) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(body);
    }
    const req = https.request(
      {
        host: '127.0.0.1',
        port,
        servername: 'localhost',
        method,
        path: pathname,
        headers: { host: `localhost:${port}`, ...headers },
        ca,
        agent: false,
        timeout: 15_000,
      },
      (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          let value;
          if (text) {
            try {
              value = JSON.parse(text);
            } catch {
              return reject(new Error('Application returned an invalid JSON response.'));
            }
          }
          resolve({ status: res.statusCode ?? 0, headers: res.headers, value });
        });
      },
    );
    req.once('timeout', () => req.destroy(new Error('request timed out')));
    req.once('error', reject);
    req.end(body);
  });
}

async function waitForReady(port, ca) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    try {
      const response = await request(port, ca, 'GET', '/api/v1/health/ready');
      if (response.status === 200) return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  throw new Error('Application did not become ready.');
}

function cookieFrom(response) {
  const setCookie = response.headers['set-cookie']?.find((value) =>
    value.startsWith(`${sessionCookieName}=`),
  );
  if (!setCookie) throw new Error('Login did not return the expected session cookie.');
  return setCookie.split(';', 1)[0];
}

async function psql(project, envFile, overrideFile, args, input) {
  return runCompose(
    project,
    envFile,
    overrideFile,
    [],
    [
      'exec',
      '-T',
      'db',
      'psql',
      '--username',
      'postgres',
      '--dbname',
      'ownhealth',
      '--no-psqlrc',
      '--set',
      'ON_ERROR_STOP=1',
      '--tuples-only',
      '--no-align',
      ...args,
    ],
    { input },
  );
}

async function backupPsql(project, envFile, overrideFile, sql) {
  return runCompose(
    project,
    envFile,
    overrideFile,
    [],
    [
      'exec',
      '-T',
      'db',
      'sh',
      '-c',
      'export PGPASSWORD="$OWNHEALTH_DB_BACKUP_PASSWORD"; exec psql --host=127.0.0.1 --username=ownhealth_backup --dbname=ownhealth --no-psqlrc --set=ON_ERROR_STOP=1 --tuples-only --no-align',
    ],
    { input: sql },
  );
}

async function drillDatabase(project, envFile, overrideFile, operation, ownerId, trackerId) {
  const result = await runCompose(
    project,
    envFile,
    overrideFile,
    [],
    [
      'run',
      '--rm',
      '-T',
      '--entrypoint',
      'node',
      'admin',
      '/repo/apps/web/test/support/restore-drill-db.mjs',
      operation,
      ...(ownerId ? [ownerId] : []),
      ...(trackerId ? [trackerId] : []),
    ],
    { profiles: ['admin'] },
  );
  assertCommand(result, `Restore drill database ${operation} operation failed.`);
  return result.stdout.trim();
}

async function apiCreateEntry(port, ca, origin, cookie, trackerId, fields) {
  const entryId = randomUUID();
  const path = `/api/v1/trackers/${trackerId}/entries`;
  const response = await request(port, ca, 'POST', path, {
    cookie,
    origin,
    json: {
      mutationId: randomUUID(),
      entityId: entryId,
      operation: 'create',
      baseVersion: null,
      payload: {
        data: {
          kind: 'blood_pressure',
          schemaVersion: 1,
          values: {
            systolicMmhg: fields.systolicMmhg,
            diastolicMmhg: fields.diastolicMmhg,
            pulseBpm: fields.pulseBpm ?? null,
            arm: fields.arm ?? null,
            posture: fields.posture ?? null,
          },
        },
        measurementTime: { measuredAtLocal: fields.measuredAtLocal, timeZone: 'Europe/Vienna' },
        note: fields.note ?? null,
        measurementSessionId: null,
      },
    },
  });
  if (response.status !== 201 || response.value.entryId !== entryId) {
    throw new Error('Could not create a synthetic blood-pressure entry.');
  }
  const read = await request(port, ca, 'GET', `${path}/${entryId}`, { cookie });
  if (read.status !== 200) throw new Error('Could not read the synthetic blood-pressure entry.');
  return read.value;
}

async function readDashboard(port, ca, cookie) {
  const query = new URLSearchParams({
    fromDate: '2026-10-25',
    throughDate: '2026-10-25',
    timeZone: 'Europe/Vienna',
  });
  const directory = await request(port, ca, 'GET', '/api/v1/trackers', { cookie });
  if (directory.status !== 200) throw new Error('Could not read dashboard tracker directory.');
  const tracker = directory.value.trackers.find(
    (tracker) => tracker.builtinKey === 'blood_pressure',
  );
  if (!tracker) throw new Error('Could not find the dashboard tracker.');
  const response = await request(
    port,
    ca,
    'GET',
    `/api/v1/trackers/${tracker.id}/dashboard?${query}`,
    {
      cookie,
    },
  );
  if (response.status !== 200) throw new Error('Could not read the dashboard reference.');
  if (!response.value.dashboard) throw new Error('Missing blood-pressure dashboard reference.');
  return response.value.dashboard;
}

async function readEntries(port, ca, cookie) {
  const query = new URLSearchParams({
    fromDate: '2026-10-25',
    throughDate: '2026-10-25',
    timeZone: 'Europe/Vienna',
    limit: '50',
  });
  const response = await request(port, ca, 'GET', `/api/v1/entries?${query}`, { cookie });
  if (response.status !== 200) throw new Error('Could not read the diary reference.');
  return response.value;
}

function parseJsonOutput(value, label) {
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`Could not parse the ${label} database snapshot.`);
  }
}

function assertDatabaseNotPublished(result) {
  assertCommand(result, 'Could not inspect Compose database port publishing.');
  const output = result.stdout.trim();
  const containers = output.startsWith('[')
    ? JSON.parse(output)
    : output
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line));
  const database = containers.find((container) => container.Service === 'db');
  if (!database || (database.Publishers ?? []).some((publisher) => publisher.PublishedPort > 0)) {
    throw new Error('Isolated restore-drill database is missing or has a published port.');
  }
}

async function main() {
  const historicalRoles = readFileSync(historicalRolesFixture);
  if (createHash('sha256').update(historicalRoles).digest('hex') !== historicalRolesSha256) {
    throw new Error('Historical roles fixture SHA-256 does not match the pinned original.');
  }

  const docker = await run('docker', ['info', '--format', '{{.ServerVersion}}']);
  if (docker.code !== 0) {
    throw new Error('Docker Engine is unavailable; no restore drill resources were created.');
  }

  const suffix = randomBytes(8).toString('hex');
  const sourceProject = `ownhealth-restore-drill-source-${suffix}`;
  const targetProject = `ownhealth-restore-drill-target-${suffix}`;
  const sourcePort = await freePort();
  let targetPort = await freePort();
  while (targetPort === sourcePort) targetPort = await freePort();
  const rootDir = mkdtempSync(path.join(tmpdir(), 'ownhealth-restore-drill-'));
  const backupDir = path.join(rootDir, 'backups');
  mkdirSync(backupDir, { mode: 0o700 });
  chmodSync(backupDir, 0o700);
  const placeholderRecipient = 'age1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq';
  const sourceSecrets = {
    authSecret: randomBytes(32).toString('hex'),
    receiptSecret: randomBytes(32).toString('hex'),
    superuserPassword: randomBytes(32).toString('hex'),
    migratorPassword: randomBytes(32).toString('hex'),
    appPassword: randomBytes(32).toString('hex'),
    backupPassword: randomBytes(32).toString('hex'),
  };
  const targetSecrets = {
    superuserPassword: randomBytes(32).toString('hex'),
    migratorPassword: randomBytes(32).toString('hex'),
    appPassword: randomBytes(32).toString('hex'),
    backupPassword: randomBytes(32).toString('hex'),
  };
  const sourceEnvFile = path.join(rootDir, 'source.env');
  const targetEnvFile = path.join(rootDir, 'target.env');
  const overrideFile = path.join(rootDir, 'image-tags.yaml');
  const sourceImages = imageOverride(overrideFile, `${suffix}-source`);
  const historicalInitDir = path.join(rootDir, 'historical-initdb');
  mkdirSync(historicalInitDir);
  const historicalOverride = path.join(rootDir, 'historical-initdb.yaml');
  writeFileSync(
    historicalOverride,
    `services:
  db:
    volumes:
      - type: bind
        source: ${JSON.stringify(historicalInitDir)}
        target: /docker-entrypoint-initdb.d
        read_only: true
`,
    { mode: 0o600 },
  );
  const migrationsDir = path.join(rootDir, 'migrations');
  cpSync(path.join(root, 'packages', 'database', 'prisma', 'migrations'), migrationsDir, {
    recursive: true,
  });
  const legacyMigrationsDir = path.join(rootDir, 'legacy-migrations');
  mkdirSync(legacyMigrationsDir);
  cpSync(
    path.join(root, 'packages', 'database', 'prisma', 'migrations', '20261124170000_init'),
    path.join(legacyMigrationsDir, '20261124170000_init'),
    { recursive: true },
  );
  copyFileSync(
    path.join(root, 'packages', 'database', 'prisma', 'migrations', 'migration_lock.toml'),
    path.join(legacyMigrationsDir, 'migration_lock.toml'),
  );
  const legacyMigrationOverride = path.join(rootDir, 'legacy-migration.yaml');
  migrationOverride(legacyMigrationOverride, legacyMigrationsDir);
  const laterMigration = '20261126000000_backup_upgrade_probe';
  mkdirSync(path.join(migrationsDir, laterMigration));
  writeFileSync(
    path.join(migrationsDir, laterMigration, 'migration.sql'),
    'CREATE TABLE public.backup_upgrade_probe (id serial PRIMARY KEY, value text NOT NULL);\n' +
      "INSERT INTO public.backup_upgrade_probe (value) VALUES ('synthetic later migration');\n",
  );
  const laterMigrationOverride = path.join(rootDir, 'later-migration.yaml');
  migrationOverride(laterMigrationOverride, migrationsDir);
  const targetOverrideFile = path.join(rootDir, 'target-image-tags.yaml');
  const targetImages = imageOverride(targetOverrideFile, `${suffix}-target`);
  const backupNameOverride = path.join(rootDir, 'backup-image-tags.yaml');
  const backupImages = imageOverride(backupNameOverride, `${suffix}-backup`);
  const backupImage = backupImages.backup;
  const backupIdentityFile = path.join(rootDir, 'age-identity.txt');
  const wrongIdentityFile = path.join(rootDir, 'wrong-age-identity.txt');
  const resources = [];
  const imageTags = new Set([
    ...Object.values(sourceImages),
    ...Object.values(targetImages),
    ...Object.values(backupImages),
  ]);
  let failure;
  let safeToRemoveImages = false;

  const sourceConfig = {
    port: sourcePort,
    ...sourceSecrets,
    recipient: placeholderRecipient,
    backupDir,
  };
  const targetConfig = {
    port: targetPort,
    authSecret: sourceSecrets.authSecret,
    receiptSecret: sourceSecrets.receiptSecret,
    ...targetSecrets,
    recipient: placeholderRecipient,
    backupDir,
    restoreProject: targetProject,
  };
  async function runProject(project, envFile, override, extraFiles, args, options = {}) {
    const result = await runCompose(project, envFile, override, extraFiles, args, options);
    assertCommand(result, `Compose operation failed for isolated project ${project}.`);
    return result;
  }

  async function restoreAttempt(env, filename) {
    return runCompose(
      targetProject,
      targetEnvFile,
      backupNameOverride,
      [restoreComposeFile],
      ['run', '--rm', 'restore', filename],
      { profiles: ['restore'], env },
    );
  }

  async function targetObjectCount() {
    const result = await psql(targetProject, targetEnvFile, targetOverrideFile, [
      '--command',
      "SELECT count(*) FROM pg_catalog.pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm', 'S', 'f')",
    ]);
    assertCommand(result, 'Could not check the isolated restore database.');
    return Number(result.stdout.trim());
  }

  try {
    writeFileSync(path.join(historicalInitDir, '10-ownhealth-roles.sh'), historicalRoles, {
      mode: 0o644,
    });
    writeEnvFile(sourceEnvFile, sourceConfig);
    writeEnvFile(targetEnvFile, targetConfig);
    const projectList = assertCommand(
      await run('docker', ['compose', 'ls', '--all', '--format', 'json']),
      'Could not verify isolated Compose project names.',
    );
    let existingProjects;
    try {
      existingProjects = JSON.parse(projectList.stdout);
    } catch {
      throw new Error('Could not parse the existing Compose project list.');
    }
    if (!Array.isArray(existingProjects)) {
      throw new Error('Could not parse the existing Compose project list.');
    }
    if (
      existingProjects.some(
        (project) => project.Name === sourceProject || project.Name === targetProject,
      )
    ) {
      throw new Error('A randomized restore-drill project name already exists; refusing reuse.');
    }

    const initialImageCheck = await Promise.all(
      [...imageTags].map((image) => run('docker', ['image', 'inspect', image])),
    );
    if (initialImageCheck.some((result) => result.code === 0)) {
      throw new Error('A randomized restore-drill image tag already exists; refusing to reuse it.');
    }
    if (
      initialImageCheck.some(
        (result) => !`${result.stdout}${result.stderr}`.includes('No such image'),
      )
    ) {
      throw new Error('Could not verify that randomized restore-drill image tags are unused.');
    }
    safeToRemoveImages = true;

    step('Build uniquely tagged backup tooling');
    await runProject(
      sourceProject,
      sourceEnvFile,
      backupNameOverride,
      [backupComposeFile],
      ['build', 'backup'],
      { profiles: ['backup'] },
    );
    resources.push(sourceProject, targetProject);

    const keyPair = keyFromOutput(
      await run('docker', ['run', '--rm', '--entrypoint', 'age-keygen', backupImage]),
    );
    const wrongKeyPair = keyFromOutput(
      await run('docker', ['run', '--rm', '--entrypoint', 'age-keygen', backupImage]),
    );
    writeFileSync(backupIdentityFile, keyPair.privateKey, { mode: 0o600 });
    writeFileSync(wrongIdentityFile, wrongKeyPair.privateKey, { mode: 0o600 });
    chmodSync(backupIdentityFile, 0o600);
    chmodSync(wrongIdentityFile, 0o600);
    writeEnvFile(sourceEnvFile, { ...sourceConfig, recipient: keyPair.publicKey });
    writeEnvFile(targetEnvFile, { ...targetConfig, recipient: keyPair.publicKey });

    step('Initialize a historical database and apply the existing migrations');
    await runProject(
      sourceProject,
      sourceEnvFile,
      overrideFile,
      [historicalOverride],
      ['up', '-d', '--wait', 'db'],
    );
    await runProject(
      sourceProject,
      sourceEnvFile,
      overrideFile,
      [legacyMigrationOverride],
      ['run', '--build', '--rm', 'migrate'],
    );
    const backupRoleCount = async () =>
      assertCommand(
        await psql(sourceProject, sourceEnvFile, overrideFile, [
          '--command',
          "SELECT count(*) FROM pg_roles WHERE rolname = 'ownhealth_backup'",
        ]),
        'Could not check historical backup role existence.',
      ).stdout.trim();
    if ((await backupRoleCount()) !== '0') {
      throw new Error('Historical initialization unexpectedly created a backup role.');
    }
    const upgradeSql = readFileSync(
      path.join(root, 'infra', 'postgres', 'upgrade-backup-role.sql'),
      'utf8',
    );
    step('Reject a missing upgrade password without changing roles');
    for (const unsetPassword of [
      ['env', '-u', 'OWNHEALTH_DB_BACKUP_PASSWORD'],
      ['env', 'OWNHEALTH_DB_BACKUP_PASSWORD='],
    ]) {
      const missingPassword = await runCompose(
        sourceProject,
        sourceEnvFile,
        overrideFile,
        [],
        [
          'exec',
          '-T',
          'db',
          ...unsetPassword,
          'psql',
          '--username=postgres',
          '--dbname=ownhealth',
          '--no-psqlrc',
        ],
        { input: upgradeSql },
      );
      if (
        missingPassword.code === 0 ||
        !`${missingPassword.stdout}${missingPassword.stderr}`.includes(
          'OWNHEALTH_DB_BACKUP_PASSWORD must be set and non-empty',
        ) ||
        (await backupRoleCount()) !== '0'
      ) {
        throw new Error(
          `Missing/empty upgrade password did not fail without role changes (exit ${missingPassword.code}).\n${redact(missingPassword.stdout + missingPassword.stderr)}`,
        );
      }
    }
    step('Run the documented backup-role upgrade twice');
    for (let attempt = 0; attempt < 2; attempt++) {
      assertCommand(
        await psql(sourceProject, sourceEnvFile, overrideFile, [], upgradeSql),
        'Backup-role upgrade failed.',
      );
    }
    const backupRead = assertCommand(
      await backupPsql(
        sourceProject,
        sourceEnvFile,
        overrideFile,
        'SELECT current_user; SELECT count(*) FROM public._prisma_migrations;\n',
      ),
      'Upgraded backup role cannot read existing migration tables.',
    );
    if (!backupRead.stdout.startsWith('ownhealth_backup\n')) {
      throw new Error('Backup read check did not authenticate as the backup role.');
    }
    for (const sql of [
      'DELETE FROM public._prisma_migrations WHERE false;',
      'CREATE TABLE public.backup_write_probe (id integer);',
    ]) {
      const denied = await backupPsql(sourceProject, sourceEnvFile, overrideFile, sql);
      if (denied.code === 0 || !denied.stderr.includes('permission denied')) {
        throw new Error('Upgraded backup role was not denied write/DDL access.');
      }
    }

    step('Back up seeded legacy entries and restore them before upgrading');
    const legacyOwners = [randomUUID(), randomUUID()];
    const legacyTracker = randomUUID();
    const legacyIds = [randomUUID(), randomUUID(), randomUUID()];
    const legacySession = randomUUID();
    const legacySql = `
      INSERT INTO users (id, name, email) VALUES
        ('${legacyOwners[0]}', 'Synthetic legacy owner', 'legacy-${suffix}@example.test'),
        ('${legacyOwners[1]}', 'Synthetic owner without tracker', 'legacy-empty-${suffix}@example.test');
      INSERT INTO trackers (id, owner_id, kind, builtin_key, name, unit, version)
      VALUES ('${legacyTracker}', '${legacyOwners[0]}', 'blood_pressure', 'blood_pressure', 'Legacy BP', 'mmHg', 4);
      INSERT INTO entries (id, owner_id, tracker_id, kind, occurred_at, original_timezone,
        original_utc_offset_minutes, systolic_mmhg, diastolic_mmhg, pulse_bpm, note,
        measurement_session_id, version, created_at, updated_at, deleted_at) VALUES
        ('${legacyIds[0]}', '${legacyOwners[0]}', '${legacyTracker}', 'blood_pressure',
         '2026-10-25T00:30:00.123Z', 'Europe/Vienna', 120, 128, 82, 64, 'Synthetic active',
         '${randomUUID()}', 3, '2026-01-01T00:00:00.123Z', '2026-11-01T00:00:00.456Z', NULL),
        ('${legacyIds[1]}', '${legacyOwners[0]}', '${legacyTracker}', 'blood_pressure',
         '2026-10-25T01:30:00.987Z', 'Europe/Vienna', 60, 130, 84, NULL, NULL,
         NULL, 7, '2026-01-01T00:00:00.123Z', '2026-11-01T00:00:00.456Z', NULL),
        ('${legacyIds[2]}', '${legacyOwners[0]}', '${legacyTracker}', 'blood_pressure',
         '2026-10-25T02:30:00.789Z', 'Europe/Vienna', 60, 140, 90, 70, 'Synthetic deleted',
         '${randomUUID()}', 5, '2026-01-01T00:00:00.123Z', '2026-11-01T00:00:00.456Z',
         '2026-11-02T00:00:00.789Z');
      INSERT INTO browser_sessions (id, token, user_id, expires_at)
      VALUES ('${legacySession}', 'synthetic-${suffix}', '${legacyOwners[0]}', '2099-01-01T00:00:00Z');
    `;
    assertCommand(
      await psql(sourceProject, sourceEnvFile, overrideFile, [], legacySql),
      'Could not seed the historical database.',
    );
    async function legacyEntries(project, envFile, override) {
      const result = await psql(project, envFile, override, [
        '--command',
        `SELECT COALESCE(jsonb_agg(to_jsonb(e) ORDER BY id), '[]'::jsonb)::text FROM entries e WHERE owner_id = '${legacyOwners[0]}'`,
      ]);
      assertCommand(result, 'Could not inspect synthetic legacy entries.');
      return JSON.parse(result.stdout.trim());
    }
    async function encryptedBackup(project, envFile) {
      const result = await runProject(
        project,
        envFile,
        backupNameOverride,
        [backupComposeFile],
        ['run', '--rm', 'backup'],
        { profiles: ['backup'] },
      );
      const name = `${result.stdout}\n${result.stderr}`.match(
        /Encrypted backup created: (ownhealth-[\wTZ.-]+\.dump\.age)/,
      )?.[1];
      if (
        !name ||
        !readFileSync(path.join(backupDir, name))
          .subarray(0, 20)
          .toString('utf8')
          .startsWith('age-encryption.org/')
      ) {
        throw new Error('Pre-upgrade backup was not encrypted.');
      }
      return name;
    }
    const legacyBefore = await legacyEntries(sourceProject, sourceEnvFile, overrideFile);
    if (legacyBefore.length !== 3) throw new Error('Legacy fixture is incomplete.');
    const legacyArchive = await encryptedBackup(sourceProject, sourceEnvFile);
    await runProject(
      targetProject,
      targetEnvFile,
      targetOverrideFile,
      [],
      ['up', '-d', '--wait', 'db'],
    );
    assertCommand(
      await restoreAttempt(
        { ...process.env, OWNHEALTH_AGE_IDENTITY_FILE: backupIdentityFile },
        legacyArchive,
      ),
      'Encrypted pre-migration archive could not be restored.',
    );
    if (
      JSON.stringify(await legacyEntries(targetProject, targetEnvFile, targetOverrideFile)) !==
      JSON.stringify(legacyBefore)
    ) {
      throw new Error('The pre-migration restore changed legacy entries.');
    }
    const oldSessions = await psql(targetProject, targetEnvFile, targetOverrideFile, [
      '--command',
      'SELECT count(*) FROM browser_sessions',
    ]);
    assertCommand(oldSessions, 'Could not verify old sessions.');
    if (oldSessions.stdout.trim() !== '0') throw new Error('Legacy sessions survived restore.');
    await runProject(
      targetProject,
      targetEnvFile,
      targetOverrideFile,
      [],
      ['run', '--build', '--rm', 'migrate'],
    );
    const expectedLegacy = legacyBefore.map((entry) =>
      entry.deleted_at === null
        ? entry
        : {
            ...entry,
            occurred_at: null,
            original_timezone: null,
            original_utc_offset_minutes: null,
            systolic_mmhg: null,
            diastolic_mmhg: null,
            pulse_bpm: null,
            arm: null,
            posture: null,
            numeric_value: null,
            count_value: null,
            duration_seconds: null,
            note: null,
            measurement_session_id: null,
          },
    );
    const upgradedLegacy = await legacyEntries(targetProject, targetEnvFile, targetOverrideFile);
    if (JSON.stringify(upgradedLegacy) !== JSON.stringify(expectedLegacy)) {
      throw new Error('Upgraded active entries changed or legacy tombstones were not scrubbed.');
    }
    const legacyTrackers = await psql(targetProject, targetEnvFile, targetOverrideFile, [
      '--command',
      `SELECT count(*) FROM trackers WHERE (owner_id = '${legacyOwners[0]}' AND id = '${legacyTracker}' AND name = 'Legacy BP' AND version = 4) OR (owner_id = '${legacyOwners[1]}' AND builtin_key = 'blood_pressure')`,
    ]);
    assertCommand(legacyTrackers, 'Could not inspect upgraded tracker provisioning.');
    if (legacyTrackers.stdout.trim() !== '2')
      throw new Error('Legacy tracker provisioning changed existing data or missed an owner.');
    const restoredOwner = randomUUID();
    assertCommand(
      await psql(
        targetProject,
        targetEnvFile,
        targetOverrideFile,
        [],
        `
      INSERT INTO users (id, name, email)
      VALUES ('${restoredOwner}', 'Synthetic restored owner', 'restored-${suffix}@example.test');
      DELETE FROM trackers WHERE owner_id = '${restoredOwner}' AND builtin_key = 'blood_pressure';
    `,
      ),
      'Could not seed the restored-owner provisioning case.',
    );
    const upgradedArchive = await encryptedBackup(targetProject, targetEnvFile);
    await runProject(
      targetProject,
      targetEnvFile,
      targetOverrideFile,
      [],
      ['down', '--volumes', '--remove-orphans'],
    );
    await runProject(
      targetProject,
      targetEnvFile,
      targetOverrideFile,
      [],
      ['up', '-d', '--wait', 'db'],
    );
    assertCommand(
      await restoreAttempt(
        { ...process.env, OWNHEALTH_AGE_IDENTITY_FILE: backupIdentityFile },
        upgradedArchive,
      ),
      'Encrypted upgraded archive could not be restored.',
    );
    if (
      JSON.stringify(await legacyEntries(targetProject, targetEnvFile, targetOverrideFile)) !==
      JSON.stringify(expectedLegacy)
    ) {
      throw new Error('Second restore changed upgraded legacy entries.');
    }
    const restoredTrackers = await psql(targetProject, targetEnvFile, targetOverrideFile, [
      '--command',
      `SELECT count(*) FROM trackers WHERE
        (owner_id = '${restoredOwner}' AND builtin_key = 'blood_pressure') OR
        (owner_id = '${legacyOwners[0]}' AND id = '${legacyTracker}' AND name = 'Legacy BP' AND version = 4) OR
        (owner_id = '${legacyOwners[1]}' AND builtin_key = 'blood_pressure')`,
    ]);
    assertCommand(restoredTrackers, 'Could not inspect restored-owner provisioning.');
    if (restoredTrackers.stdout.trim() !== '3')
      throw new Error(
        'Restore changed an existing BP tracker or failed to provision a missing one.',
      );
    const receiptRead = await backupPsql(
      targetProject,
      targetEnvFile,
      targetOverrideFile,
      'SELECT count(*) FROM mutation_identities; SELECT count(*) FROM mutation_receipts; SELECT count(*) FROM tracker_mutation_receipts;',
    );
    assertCommand(receiptRead, 'Backup role cannot read restored mutation tables.');
    const restoredReceiptPrivileges = await psql(targetProject, targetEnvFile, targetOverrideFile, [
      '--command',
      `
      SELECT bool_and(has_table_privilege('ownhealth_app', name, 'SELECT')
        AND has_table_privilege('ownhealth_app', name, 'INSERT')
        AND NOT has_table_privilege('ownhealth_app', name, 'UPDATE')
        AND NOT has_table_privilege('ownhealth_app', name, 'DELETE')
        AND NOT has_table_privilege('ownhealth_app', name, 'TRUNCATE')
        AND NOT has_table_privilege('ownhealth_app', name, 'REFERENCES')
        AND NOT has_table_privilege('ownhealth_app', name, 'TRIGGER'))
      FROM unnest(ARRAY['mutation_identities', 'mutation_receipts', 'tracker_mutation_receipts']) AS name`,
    ]);
    assertCommand(restoredReceiptPrivileges, 'Could not check restored receipt privileges.');
    if (restoredReceiptPrivileges.stdout.trim() !== 't')
      throw new Error('Restored app role receipt privileges are too broad.');
    await runProject(
      targetProject,
      targetEnvFile,
      targetOverrideFile,
      [],
      ['down', '--volumes', '--remove-orphans'],
    );
    await runProject(sourceProject, sourceEnvFile, overrideFile, [], ['run', '--rm', 'migrate']);
    assertCommand(
      await psql(
        sourceProject,
        sourceEnvFile,
        overrideFile,
        [],
        `
      DELETE FROM browser_sessions WHERE user_id = '${legacyOwners[0]}';
      DELETE FROM entries WHERE owner_id = '${legacyOwners[0]}';
      DELETE FROM trackers WHERE owner_id IN ('${legacyOwners[0]}', '${legacyOwners[1]}');
      DELETE FROM users WHERE id IN ('${legacyOwners[0]}', '${legacyOwners[1]}');
    `,
      ),
      'Could not remove synthetic upgrade fixtures.',
    );

    step('Start source deployment with only its randomized project resources');
    await runProject(
      sourceProject,
      sourceEnvFile,
      overrideFile,
      [],
      ['up', '-d', '--build', '--wait'],
    );
    assertDatabaseNotPublished(
      await runCompose(
        sourceProject,
        sourceEnvFile,
        overrideFile,
        [],
        ['ps', '--all', '--format', 'json'],
      ),
    );

    const caResult = await runCompose(
      sourceProject,
      sourceEnvFile,
      overrideFile,
      [],
      ['exec', '-T', 'caddy', 'cat', '/data/caddy/pki/authorities/local/root.crt'],
    );
    assertCommand(caResult, 'Could not retrieve the source deployment CA.');
    const sourceCa = caResult.stdout;
    const sourceOrigin = `https://localhost:${sourcePort}`;
    await waitForReady(sourcePort, sourceCa);

    const account = {
      email: `restore-${suffix}@example.test`,
      name: 'Synthetic Restore Drill',
      password: `OH-RESTORE-DRILL-${randomBytes(24).toString('hex')}`,
    };
    sensitiveValues.add(account.email);
    sensitiveValues.add(account.password);
    const accountResult = await runCompose(
      sourceProject,
      sourceEnvFile,
      overrideFile,
      [],
      [
        'run',
        '--rm',
        '-T',
        'admin',
        'create-user',
        '--email',
        account.email,
        '--name',
        account.name,
        '--password-stdin',
      ],
      { profiles: ['admin'], input: `${account.password}\n` },
    );
    assertCommand(accountResult, 'Could not create the synthetic restore-drill account.');

    const login = await request(sourcePort, sourceCa, 'POST', '/api/v1/auth/login', {
      origin: sourceOrigin,
      json: { email: account.email, password: account.password },
    });
    if (login.status !== 200) throw new Error('Synthetic account login failed.');
    const oldCookie = cookieFrom(login);
    const session = await request(sourcePort, sourceCa, 'GET', '/api/v1/auth/session', {
      cookie: oldCookie,
    });
    if (session.status !== 200) throw new Error('Source browser session was not valid.');
    const ownerId = session.value.user.id;

    const trackerResponse = await request(sourcePort, sourceCa, 'GET', '/api/v1/trackers', {
      cookie: oldCookie,
    });
    if (trackerResponse.status !== 200) throw new Error('Could not read the BP tracker.');
    const trackerId = trackerResponse.value.trackers.find(
      (tracker) => tracker.builtinKey === 'blood_pressure',
    )?.id;
    if (!trackerId) throw new Error('The BP tracker was not provisioned.');

    const trackerMutation = await request(sourcePort, sourceCa, 'POST', '/api/v1/trackers', {
      cookie: oldCookie,
      origin: sourceOrigin,
      json: {
        mutationId: randomUUID(),
        entityId: randomUUID(),
        operation: 'create',
        baseVersion: null,
        payload: { kind: 'count', configSchemaVersion: 1, name: 'Synthetic receipt tracker' },
      },
    });
    if (trackerMutation.status !== 201)
      throw new Error('Could not create synthetic tracker receipt.');

    const noteEntry = await apiCreateEntry(
      sourcePort,
      sourceCa,
      sourceOrigin,
      oldCookie,
      trackerId,
      {
        measuredAtLocal: '2026-10-25T04:15:00',
        systolicMmhg: 131,
        diastolicMmhg: 79,
        pulseBpm: 67,
        note: 'Synthetic note for restore drill',
        arm: 'left',
        posture: 'sitting',
      },
    );
    const editedEntry = await apiCreateEntry(
      sourcePort,
      sourceCa,
      sourceOrigin,
      oldCookie,
      trackerId,
      {
        measuredAtLocal: '2026-10-25T05:30:00',
        systolicMmhg: 120,
        diastolicMmhg: 80,
        pulseBpm: null,
      },
    );
    const deletedEntry = await apiCreateEntry(
      sourcePort,
      sourceCa,
      sourceOrigin,
      oldCookie,
      trackerId,
      {
        measuredAtLocal: '2026-10-25T06:45:00',
        systolicMmhg: 140,
        diastolicMmhg: 90,
        pulseBpm: 70,
      },
    );
    const extraEntry = await apiCreateEntry(
      sourcePort,
      sourceCa,
      sourceOrigin,
      oldCookie,
      trackerId,
      {
        measuredAtLocal: '2026-10-25T07:15:00',
        systolicMmhg: 124,
        diastolicMmhg: 78,
        pulseBpm: null,
      },
    );

    const updated = await request(
      sourcePort,
      sourceCa,
      'PUT',
      `/api/v1/trackers/${trackerId}/entries/${editedEntry.id}`,
      {
        cookie: oldCookie,
        origin: sourceOrigin,
        json: {
          mutationId: randomUUID(),
          entityId: editedEntry.id,
          operation: 'update',
          baseVersion: editedEntry.version,
          payload: {
            data: {
              kind: 'blood_pressure',
              schemaVersion: 1,
              values: {
                systolicMmhg: 122,
                diastolicMmhg: 81,
                pulseBpm: 65,
                arm: 'right',
                posture: 'standing',
              },
            },
            note: 'Synthetic edited entry',
            measurementSessionId: null,
          },
        },
      },
    );
    if (updated.status !== 200 || updated.value.resultingVersion <= 1) {
      throw new Error('Synthetic entry edit did not increment its version.');
    }

    const deleted = await request(
      sourcePort,
      sourceCa,
      'DELETE',
      `/api/v1/trackers/${trackerId}/entries/${deletedEntry.id}`,
      {
        cookie: oldCookie,
        origin: sourceOrigin,
        json: {
          mutationId: randomUUID(),
          entityId: deletedEntry.id,
          operation: 'delete',
          baseVersion: deletedEntry.version,
          payload: null,
        },
      },
    );
    if (deleted.status !== 200) throw new Error('Synthetic soft delete failed.');

    const fixture = await drillDatabase(
      sourceProject,
      sourceEnvFile,
      overrideFile,
      'seed-dst',
      ownerId,
      trackerId,
    );
    if (fixture !== 'seeded') throw new Error('Repeated-hour fixtures were not seeded.');

    const sourceApiEntries = await readEntries(sourcePort, sourceCa, oldCookie);
    const sourceDashboard = await readDashboard(sourcePort, sourceCa, oldCookie);
    const sourceDatabase = parseJsonOutput(
      await drillDatabase(sourceProject, sourceEnvFile, overrideFile, 'snapshot', ownerId),
      'source',
    );
    if (
      sourceDatabase.sessionCount !== 1 ||
      !sourceDatabase.entries.some((entry) => entry.id === deletedEntry.id && entry.deleted_at) ||
      !sourceDatabase.entries.some((entry) => entry.id === editedEntry.id && entry.version > 1) ||
      !sourceDatabase.entries.some((entry) => entry.numeric_value === '123456789012.340006') ||
      sourceDatabase.entryReceipts.length !== 6 ||
      sourceDatabase.trackerReceipts.length !== 1
    ) {
      throw new Error('Synthetic source database did not contain all restore fixtures.');
    }
    if (noteEntry.note !== 'Synthetic note for restore drill' || extraEntry.version !== 1) {
      throw new Error('Synthetic BP API fixture validation failed.');
    }

    step('Back up existing tables before applying a later migration');
    const initialBackup = await runCompose(
      sourceProject,
      sourceEnvFile,
      backupNameOverride,
      [backupComposeFile],
      ['run', '--rm', 'backup'],
      { profiles: ['backup'] },
    );
    assertCommand(initialBackup, 'Real backup of the upgraded historical database failed.');
    if (!initialBackup.stdout.includes('Encrypted backup created:')) {
      throw new Error('Historical database backup did not produce an archive.');
    }
    step('Apply a later migration and verify default table and sequence privileges');
    const laterDeploy = await runProject(
      sourceProject,
      sourceEnvFile,
      overrideFile,
      [laterMigrationOverride],
      ['run', '--rm', 'migrate'],
    );
    if (!`${laterDeploy.stdout}${laterDeploy.stderr}`.includes(laterMigration)) {
      throw new Error('The later migration was not applied.');
    }
    const laterRead = assertCommand(
      await backupPsql(
        sourceProject,
        sourceEnvFile,
        overrideFile,
        'SELECT value FROM public.backup_upgrade_probe; SELECT last_value FROM public.backup_upgrade_probe_id_seq;',
      ),
      'Backup role cannot read the later migration table/sequence.',
    );
    if (laterRead.stdout.trim() !== 'synthetic later migration\n1') {
      throw new Error('Backup role did not read the later migration fixture exactly.');
    }
    for (const sql of [
      "INSERT INTO public.backup_upgrade_probe (value) VALUES ('must fail');",
      "SELECT nextval('public.backup_upgrade_probe_id_seq');",
    ]) {
      const denied = await backupPsql(sourceProject, sourceEnvFile, overrideFile, sql);
      if (denied.code === 0 || !denied.stderr.includes('permission denied')) {
        throw new Error('Backup role could write to a later migration table/sequence.');
      }
    }
    const databaseLogs = await runProject(
      sourceProject,
      sourceEnvFile,
      overrideFile,
      [],
      ['logs', '--no-color', 'db'],
    );
    if (
      [...sensitiveValues].some((secret) =>
        `${databaseLogs.stdout}${databaseLogs.stderr}`.includes(secret),
      )
    ) {
      throw new Error('Historical database/upgrade logs contain a generated secret.');
    }

    step('Create and verify encrypted backup including the later migration');
    const backupResult = await runCompose(
      sourceProject,
      sourceEnvFile,
      backupNameOverride,
      [backupComposeFile],
      ['run', '--rm', 'backup'],
      { profiles: ['backup'] },
    );
    assertCommand(backupResult, 'Real encrypted backup command failed.');
    const backupName = `${backupResult.stdout}\n${backupResult.stderr}`.match(
      /Encrypted backup created: (ownhealth-[\wTZ.-]+\.dump\.age)/,
    )?.[1];
    if (!backupName) throw new Error('Backup command did not report a completed archive.');
    const backupPath = path.join(backupDir, backupName);
    const checksumPath = `${backupPath}.sha256`;
    if (!existsSync(backupPath) || !existsSync(checksumPath)) {
      throw new Error('Encrypted backup or checksum file is missing.');
    }
    const encryptedBytes = readFileSync(backupPath);
    if (!encryptedBytes.subarray(0, 20).toString('utf8').startsWith('age-encryption.org/')) {
      throw new Error('Backup does not have the expected age encrypted format.');
    }
    const expectedHash = readFileSync(checksumPath, 'utf8').split('  ')[0];
    const actualHash = createHash('sha256').update(encryptedBytes).digest('hex');
    if (actualHash !== expectedHash)
      throw new Error('Encrypted backup checksum verification failed.');
    if (
      process.platform !== 'win32' &&
      ((statSync(backupPath).mode & 0o777) !== 0o600 ||
        (statSync(checksumPath).mode & 0o777) !== 0o600)
    ) {
      throw new Error('Backup artifacts do not have restrictive file permissions.');
    }

    step('Start a separate clean restore target');
    await runProject(
      targetProject,
      targetEnvFile,
      targetOverrideFile,
      [],
      ['up', '-d', '--wait', 'db'],
    );
    assertDatabaseNotPublished(
      await runCompose(
        targetProject,
        targetEnvFile,
        targetOverrideFile,
        [],
        ['ps', '--all', '--format', 'json'],
      ),
    );
    const emptyBefore = await targetObjectCount();
    if (emptyBefore !== 0) throw new Error('Fresh restore database was not empty.');

    const missingKeyEnv = { ...process.env };
    delete missingKeyEnv['OWNHEALTH_AGE_IDENTITY_FILE'];
    const missingKey = await restoreAttempt(missingKeyEnv, backupName);
    if (missingKey.code === 0 || (await targetObjectCount()) !== 0) {
      throw new Error('Missing decryption key did not fail before writing.');
    }

    const wrongKey = await restoreAttempt(
      { ...process.env, OWNHEALTH_AGE_IDENTITY_FILE: wrongIdentityFile },
      backupName,
    );
    if (wrongKey.code === 0 || (await targetObjectCount()) !== 0) {
      throw new Error('Wrong decryption key did not fail before writing.');
    }

    const corruptName = `ownhealth-corrupt-${suffix}.dump.age`;
    const corruptPath = path.join(backupDir, corruptName);
    copyFileSync(backupPath, corruptPath);
    truncateSync(corruptPath, Math.max(1, Math.floor(encryptedBytes.length / 2)));
    const corruptHash = createHash('sha256').update(readFileSync(corruptPath)).digest('hex');
    writeFileSync(`${corruptPath}.sha256`, `${corruptHash}  ${corruptName}\n`, {
      mode: 0o600,
    });
    const corrupt = await restoreAttempt(
      { ...process.env, OWNHEALTH_AGE_IDENTITY_FILE: backupIdentityFile },
      corruptName,
    );
    if (corrupt.code === 0 || (await targetObjectCount()) !== 0) {
      throw new Error('Corrupt encrypted backup did not fail before writing.');
    }

    const guard = await psql(targetProject, targetEnvFile, targetOverrideFile, [
      '--command',
      'CREATE TABLE public.restore_guard (id integer)',
    ]);
    assertCommand(guard, 'Could not prepare non-empty-target guard check.');
    const nonEmpty = await restoreAttempt(
      { ...process.env, OWNHEALTH_AGE_IDENTITY_FILE: backupIdentityFile },
      backupName,
    );
    if (nonEmpty.code === 0 || (await targetObjectCount()) !== 1) {
      throw new Error('Restore did not refuse a non-empty database.');
    }
    assertCommand(
      await psql(targetProject, targetEnvFile, targetOverrideFile, [
        '--command',
        'DROP TABLE public.restore_guard',
      ]),
      'Could not clean the isolated non-empty-target guard.',
    );

    const restored = await restoreAttempt(
      { ...process.env, OWNHEALTH_AGE_IDENTITY_FILE: backupIdentityFile },
      backupName,
    );
    assertCommand(restored, 'Valid encrypted backup could not be restored.');

    step('Apply migrations and start the restored application');
    await runProject(
      targetProject,
      targetEnvFile,
      targetOverrideFile,
      [laterMigrationOverride],
      ['up', '-d', '--build', '--wait'],
    );
    const targetCaResult = await runCompose(
      targetProject,
      targetEnvFile,
      targetOverrideFile,
      [],
      ['exec', '-T', 'caddy', 'cat', '/data/caddy/pki/authorities/local/root.crt'],
    );
    assertCommand(targetCaResult, 'Could not retrieve the target deployment CA.');
    const targetCa = targetCaResult.stdout;
    await waitForReady(targetPort, targetCa);

    const migrations = await psql(targetProject, targetEnvFile, targetOverrideFile, [
      '--command',
      'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY started_at',
    ]);
    assertCommand(migrations, 'Could not verify restored migration history.');
    const sourceMigration = await psql(sourceProject, sourceEnvFile, overrideFile, [
      '--command',
      'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY started_at',
    ]);
    assertCommand(sourceMigration, 'Could not read source migration history.');
    if (migrations.stdout.trim() !== sourceMigration.stdout.trim()) {
      throw new Error('Restored migration history differs from the source.');
    }

    const rerunMigrations = await runCompose(
      targetProject,
      targetEnvFile,
      targetOverrideFile,
      [laterMigrationOverride],
      ['run', '--rm', 'migrate'],
    );
    assertCommand(rerunMigrations, 'A subsequent migrate deploy failed.');
    if (
      !`${rerunMigrations.stdout}${rerunMigrations.stderr}`.includes(
        'No pending migrations to apply',
      )
    ) {
      throw new Error('A subsequent migrate deploy was not a no-op.');
    }
    const restoredProbe = assertCommand(
      await backupPsql(
        targetProject,
        targetEnvFile,
        targetOverrideFile,
        'SELECT value FROM public.backup_upgrade_probe;',
      ),
      'Restored backup role could not read the later migration fixture.',
    );
    if (restoredProbe.stdout.trim() !== 'synthetic later migration') {
      throw new Error('Backup/restore lost the later migration table data.');
    }

    const beforeLoginSession = await request(targetPort, targetCa, 'GET', '/api/v1/auth/session', {
      cookie: oldCookie,
    });
    if (beforeLoginSession.status !== 401) {
      throw new Error('A browser session from the backup remained valid after restore.');
    }

    const newLogin = await request(targetPort, targetCa, 'POST', '/api/v1/auth/login', {
      origin: `https://localhost:${targetPort}`,
      json: { email: account.email, password: account.password },
    });
    if (newLogin.status !== 200) throw new Error('Login failed after restore.');
    const newCookie = cookieFrom(newLogin);
    const targetApiEntries = await readEntries(targetPort, targetCa, newCookie);
    const targetDashboard = await readDashboard(targetPort, targetCa, newCookie);
    const targetDatabase = parseJsonOutput(
      await drillDatabase(targetProject, targetEnvFile, targetOverrideFile, 'snapshot', ownerId),
      'target',
    );
    if (
      JSON.stringify(targetApiEntries) !== JSON.stringify(sourceApiEntries) ||
      JSON.stringify(targetDashboard) !== JSON.stringify(sourceDashboard) ||
      JSON.stringify(targetDatabase.trackers) !== JSON.stringify(sourceDatabase.trackers) ||
      JSON.stringify(targetDatabase.entries) !== JSON.stringify(sourceDatabase.entries) ||
      JSON.stringify(targetDatabase.identities) !== JSON.stringify(sourceDatabase.identities) ||
      JSON.stringify(targetDatabase.entryReceipts) !==
        JSON.stringify(sourceDatabase.entryReceipts) ||
      JSON.stringify(targetDatabase.trackerReceipts) !==
        JSON.stringify(sourceDatabase.trackerReceipts) ||
      JSON.stringify(targetDatabase.settings) !== JSON.stringify(sourceDatabase.settings) ||
      JSON.stringify(targetDatabase.profile) !== JSON.stringify(sourceDatabase.profile) ||
      targetDatabase.sessionCount !== 1
    ) {
      throw new Error(
        'Restored diary, metadata, versions, deletions or dashboard differs from source.',
      );
    }

    const runtimeCheck = await drillDatabase(
      targetProject,
      targetEnvFile,
      targetOverrideFile,
      'assert-runtime',
    );
    if (runtimeCheck !== 'verified') {
      throw new Error('Restored runtime database role boundaries were not verified.');
    }

    const restoredBackup = await runCompose(
      targetProject,
      targetEnvFile,
      backupNameOverride,
      [backupComposeFile],
      ['run', '--rm', 'backup'],
      { profiles: ['backup'] },
    );
    assertCommand(restoredBackup, 'Could not back up the restored deployment.');
    const restoredBackupName = `${restoredBackup.stdout}\n${restoredBackup.stderr}`.match(
      /Encrypted backup created: (ownhealth-[\wTZ.-]+\.dump\.age)/,
    )?.[1];
    if (!restoredBackupName || !existsSync(path.join(backupDir, restoredBackupName))) {
      throw new Error('The restored deployment did not produce a readable encrypted backup.');
    }

    step('Restore drill passed');
  } catch (error) {
    failure = redact(error instanceof Error ? error.message : 'Restore drill failed.');
  } finally {
    const cleanupFailures = [];
    for (const project of resources.reverse()) {
      const envFile = project === sourceProject ? sourceEnvFile : targetEnvFile;
      const override = project === sourceProject ? overrideFile : targetOverrideFile;
      try {
        const result = await runCompose(
          project,
          envFile,
          override,
          [],
          ['down', '--volumes', '--remove-orphans'],
        );
        if (result.code !== 0) cleanupFailures.push(project);
      } catch (error) {
        cleanupFailures.push(
          `${project}: ${redact(error instanceof Error ? error.message : 'cleanup failed')}`,
        );
      }
    }
    if (safeToRemoveImages) {
      for (const image of imageTags) {
        try {
          const inspected = await run('docker', ['image', 'inspect', image]);
          if (inspected.code === 0) {
            const removed = await run('docker', ['image', 'rm', image]);
            if (removed.code !== 0) cleanupFailures.push(`image ${image}`);
          } else if (!`${inspected.stdout}${inspected.stderr}`.includes('No such image')) {
            cleanupFailures.push(`image ${image}`);
          }
        } catch (error) {
          cleanupFailures.push(
            `image ${image}: ${redact(error instanceof Error ? error.message : 'cleanup failed')}`,
          );
        }
      }
    }
    try {
      rmSync(rootDir, { recursive: true, force: true });
    } catch (error) {
      cleanupFailures.push(
        `temporary files: ${redact(error instanceof Error ? error.message : 'cleanup failed')}`,
      );
    }
    if (cleanupFailures.length > 0) {
      failure = [failure, `Could not clean isolated projects: ${cleanupFailures.join(', ')}.`]
        .filter(Boolean)
        .join('\n');
    }
  }

  if (failure) {
    process.stderr.write(`${failure}\n`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  const message = redact(error instanceof Error ? error.message : 'Restore drill failed.');
  process.stderr.write(`${message}\n`);
  process.exitCode = 1;
});
