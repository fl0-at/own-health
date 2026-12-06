#!/usr/bin/env node
// Developer helper: starts the throwaway PostgreSQL, applies the migrations
// and then runs a command with the same environment the integration tests
// use. The database is removed when the command exits.
//
//   node scripts/with-dev-db.mjs -- <command> [args...]
//
// Example: node scripts/with-dev-db.mjs -- pnpm --filter @ownhealth/web dev
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const databaseDir = path.join(root, 'packages', 'database');
const composeFile = path.join(root, 'infra', 'compose.dev.yaml');
const project = `ownhealth-dev-${randomBytes(4).toString('hex')}`;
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

function run(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
}

const separator = process.argv.indexOf('--');
const command = separator === -1 ? [] : process.argv.slice(separator + 1);
if (command.length === 0) {
  process.stderr.write('Usage: node scripts/with-dev-db.mjs -- <command> [args...]\n');
  process.exit(1);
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

const env = {
  ...process.env,
  CHECKPOINT_DISABLE: '1',
  NEXT_TELEMETRY_DISABLED: '1',
  DATABASE_URL: `postgresql://ownhealth_app:${passwords.app}@127.0.0.1:${port}/ownhealth`,
  MIGRATION_DATABASE_URL: `postgresql://ownhealth_migrator:${passwords.migrator}@127.0.0.1:${port}/ownhealth`,
  BACKUP_DATABASE_URL: `postgresql://ownhealth_backup:${passwords.backup}@127.0.0.1:${port}/ownhealth`,
  OWNHEALTH_ORIGIN: process.env.OWNHEALTH_ORIGIN ?? 'http://localhost:3000',
  OWNHEALTH_AUTH_SECRET: process.env.OWNHEALTH_AUTH_SECRET ?? secret(),
  OWNHEALTH_RECEIPT_HMAC_KEY:
    process.env.OWNHEALTH_RECEIPT_HMAC_KEY ?? randomBytes(32).toString('hex'),
};

let exitCode = 1;
try {
  if ((await compose('up', '-d', '--wait')) !== 0) {
    throw new Error('PostgreSQL did not start');
  }
  const prisma = path.join(databaseDir, 'node_modules', 'prisma', 'build', 'index.js');
  if (
    !process.argv.slice(2, separator).includes('--no-migrate') &&
    (await run(process.execPath, [prisma, 'migrate', 'deploy'], { cwd: databaseDir, env })) !== 0
  ) {
    throw new Error('prisma migrate deploy failed');
  }
  // A shell is needed on Windows to resolve commands such as `pnpm`.
  exitCode =
    process.platform === 'win32'
      ? await run(command.join(' '), [], { cwd: process.cwd(), env, shell: true })
      : await run(command[0], command.slice(1), { cwd: process.cwd(), env });
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
} finally {
  await compose('down', '--volumes', '--remove-orphans');
}
process.exit(exitCode);
