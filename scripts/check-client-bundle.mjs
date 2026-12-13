#!/usr/bin/env node
// Scans everything the browser can download from a production build
// (apps/web/.next/static) and fails if it contains server-only code or a
// secret. It also measures the JavaScript each page loads (gzip, as served
// over the wire) and fails when a page exceeds its budget.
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
import { runInNewContext } from 'node:vm';
import { gzipSync } from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const nextDir = path.join(root, 'apps', 'web', '.next');
const staticDir = path.join(nextDir, 'static');

// Client JavaScript budgets per page, in KiB after gzip: the framework, every
// layout and the page itself. The longest matching route prefix applies.
// Measured 2026-12-10 (milestone 2e baseline): signed-in pages 379-383 KiB,
// sign-in 149 KiB. Removing Recharts (2e step 11, 2026-12-11) took the signed-in
// pages to 271-275 KiB. Lower a budget when a change shrinks the bundle; never
// raise one to make a change pass.
const PAGE_BUDGETS_KIB = {
  '(app)': 285,
  '(public)/login': 155,
  '_not-found': 155,
  '_global-error': 140,
};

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
// Per-page JavaScript: the root main files plus every entry (root layout,
// group layout, page) listed in the page's client reference manifest.
function budgetFor(route) {
  const key = Object.keys(PAGE_BUDGETS_KIB)
    .filter((prefix) => route === prefix || route.startsWith(`${prefix}/`))
    .sort((a, b) => b.length - a.length)[0];
  return key === undefined ? undefined : PAGE_BUDGETS_KIB[key];
}

const buildManifest = JSON.parse(readFileSync(path.join(nextDir, 'build-manifest.json'), 'utf8'));
const serverAppDir = path.join(nextDir, 'server', 'app');
const gzipSizes = new Map();
function gzipSize(chunk) {
  if (!gzipSizes.has(chunk)) {
    gzipSizes.set(chunk, gzipSync(readFileSync(path.join(nextDir, chunk)), { level: 9 }).length);
  }
  return gzipSizes.get(chunk);
}

// Next.js writes each manifest as a script that registers it on
// globalThis.__RSC_MANIFEST. Since Next.js 16.5 the script assembles it from shared path
// prefixes instead of one JSON literal, so it is run in an empty context and the object
// read back. The file is this build's own output.
function readClientReferenceManifest(file) {
  const context = {};
  try {
    runInNewContext(readFileSync(file, 'utf8'), context, { filename: file, timeout: 1000 });
  } catch (error) {
    return { error: error.message };
  }
  const manifests = Object.values(context.__RSC_MANIFEST ?? {});
  if (manifests.length !== 1 || typeof manifests[0]?.entryJSFiles !== 'object') {
    return { error: `expected one manifest with entryJSFiles, found ${manifests.length}` };
  }
  return { manifest: manifests[0] };
}

const pages = [];
const overBudget = [];
for (const file of walk(serverAppDir)) {
  if (!file.endsWith('page_client-reference-manifest.js')) continue;
  const route = path.relative(serverAppDir, path.dirname(file)).split(path.sep).join('/');
  const { manifest, error } = readClientReferenceManifest(file);
  if (error !== undefined) {
    process.stderr.write(`Cannot read the client reference manifest of ${route}: ${error}\n`);
    process.exit(1);
  }
  const chunks = new Set(buildManifest.rootMainFiles);
  for (const list of Object.values(manifest.entryJSFiles)) {
    for (const chunk of list) chunks.add(chunk);
  }
  const kib = [...chunks].reduce((sum, chunk) => sum + gzipSize(chunk), 0) / 1024;
  const budget = budgetFor(route);
  pages.push(`  ${route}: ${kib.toFixed(1)} KiB gzip (budget ${budget ?? 'none'} KiB)`);
  if (budget === undefined) {
    overBudget.push(`${route} has no budget; add one to PAGE_BUDGETS_KIB`);
  } else if (kib > budget) {
    overBudget.push(`${route}: ${kib.toFixed(1)} KiB gzip exceeds its budget of ${budget} KiB`);
  }
}
if (pages.length === 0) {
  process.stderr.write('No page client reference manifests found; cannot measure page sizes.\n');
  process.exit(1);
}
// Every page is listed, also when one is over budget, so a regression shows its context.
process.stdout.write(`Client JavaScript per page:\n${pages.sort().join('\n')}\n`);
if (overBudget.length > 0) {
  process.stderr.write(
    `Client JavaScript over budget:\n${overBudget.map((line) => `  - ${line}`).join('\n')}\n`,
  );
  process.exit(1);
}
process.stdout.write(
  `Client bundle is clean: ${files} files, ${Math.round(bytes / 1024)} KiB, ${MARKERS.length} markers checked.\n`,
);
