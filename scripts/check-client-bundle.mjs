#!/usr/bin/env node
// Scans everything the browser can download from a production build
// (apps/web/.next/static) and fails if it contains server-only code or a
// secret.
//
// Run after `pnpm build`. To also prove that secrets present in the
// environment at build time are not inlined, build with sentinel values:
//
//   OWNHEALTH_AUTH_SECRET=... DATABASE_URL=... pnpm build && pnpm check:bundle
//
// The values of those variables, when set, are searched for as well.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const staticDir = path.join(root, 'apps', 'web', '.next', 'static');

if (!existsSync(staticDir)) {
  process.stderr.write('No build output found. Run `pnpm build` first.\n');
  process.exit(1);
}

// Strings that only occur in server-side code or configuration.
const MARKERS = [
  ['Prisma Client', 'PrismaClient'],
  ['Prisma runtime', '@prisma/client'],
  ['Prisma driver adapter', 'PrismaPg'],
  ['PostgreSQL driver', 'pg-protocol'],
  ['PostgreSQL connection URL', 'postgresql://'],
  ['PostgreSQL connection URL', 'postgres://'],
  ['Argon2 binding', '@node-rs/argon2'],
  ['Argon2 hash', '$argon2'],
  ['auth library server code', 'better-auth'],
  ['auth library server code', 'prismaAdapter'],
  ['internal auth base path', '/internal/auth'],
  ['server environment variable name', 'DATABASE_URL'],
  ['server environment variable name', 'MIGRATION_DATABASE_URL'],
  ['server environment variable name', 'OWNHEALTH_AUTH_SECRET'],
  ['server environment variable name', 'OWNHEALTH_RECEIPT_HMAC_KEY'],
  ['migration role name', 'ownhealth_migrator'],
  ['runtime role name', 'ownhealth_app'],
  ['backup role name', 'ownhealth_backup'],
  ['server configuration module', 'ConfigurationError'],
  ['administrative account service', 'AccountExistsError'],
  ['database table name', 'browser_sessions'],
  ['database table name', 'auth_accounts'],
];

// Secret values from the build environment, if any were present.
const SECRET_VARIABLES = [
  'OWNHEALTH_AUTH_SECRET',
  'OWNHEALTH_RECEIPT_HMAC_KEY',
  'DATABASE_URL',
  'MIGRATION_DATABASE_URL',
  'OWNHEALTH_DB_APP_PASSWORD',
  'OWNHEALTH_DB_BACKUP_PASSWORD',
  'OWNHEALTH_DB_MIGRATOR_PASSWORD',
  'OWNHEALTH_DB_SUPERUSER_PASSWORD',
];
for (const name of SECRET_VARIABLES) {
  const value = process.env[name];
  if (value && value.length >= 8) {
    MARKERS.push([`value of ${name}`, value]);
  }
}

function* walk(directory) {
  for (const name of readdirSync(directory)) {
    const file = path.join(directory, name);
    if (statSync(file).isDirectory()) {
      yield* walk(file);
    } else {
      yield file;
    }
  }
}

const findings = [];
let files = 0;
let bytes = 0;
for (const file of walk(staticDir)) {
  const content = readFileSync(file, 'latin1');
  files += 1;
  bytes += content.length;
  for (const [label, needle] of MARKERS) {
    if (content.includes(needle)) {
      findings.push(`${path.relative(root, file)}: ${label}`);
    }
  }
}

if (files === 0) {
  process.stderr.write('The client bundle is empty; the scan would prove nothing.\n');
  process.exit(1);
}
if (findings.length > 0) {
  process.stderr.write(
    `Server-only code or secrets found in the client bundle:\n${findings.map((finding) => `  - ${finding}`).join('\n')}\n`,
  );
  process.exit(1);
}
process.stdout.write(
  `Client bundle is clean: ${files} files, ${Math.round(bytes / 1024)} KiB, ${MARKERS.length} markers checked.\n`,
);
