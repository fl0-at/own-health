#!/usr/bin/env node
// Verifies the dependency boundaries between workspace packages by reading
// their manifests. pnpm's strict node_modules layout means a package can only
// import what it declares, so the declared graph is the real one.
//
//   contracts, domain,  platform-neutral: no server, Node-only or framework
//   design-tokens, i18n, dependency, and never the database package
//   icons
//   database            server-only: nothing but Prisma and the driver
//   mobile (later)      never the database package or any server dependency
//   web                 test tooling (Playwright, axe, Vitest) only as dev dependencies
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SERVER_ONLY = [
  '@ownhealth/database',
  '@prisma/client',
  '@prisma/adapter-pg',
  'prisma',
  'pg',
  'better-auth',
  '@node-rs/argon2',
  'server-only',
  'next',
];

const RULES = [
  {
    manifest: 'packages/domain/package.json',
    allowedRuntime: ['@js-temporal/polyfill'],
    forbidden: SERVER_ONLY,
  },
  {
    manifest: 'packages/design-tokens/package.json',
    allowedRuntime: [],
    forbidden: SERVER_ONLY,
  },
  {
    // Icon path data only; the Phosphor package is a dev dependency of its generator.
    manifest: 'packages/icons/package.json',
    allowedRuntime: [],
    forbidden: SERVER_ONLY,
  },
  {
    // Message catalogues and their checks: shared by the web app, the PDF renderer
    // and later the Android app (docs/adr/0012).
    manifest: 'packages/i18n/package.json',
    allowedRuntime: ['@formatjs/icu-messageformat-parser'],
    forbidden: SERVER_ONLY,
  },
  {
    manifest: 'packages/contracts/package.json',
    allowedRuntime: ['zod', 'zod-openapi', '@ownhealth/domain'],
    forbidden: SERVER_ONLY,
  },
  {
    manifest: 'packages/database/package.json',
    allowedRuntime: ['@prisma/client', '@prisma/adapter-pg', 'pg'],
    forbidden: ['next', 'react', 'react-dom', 'better-auth'],
  },
  {
    manifest: 'apps/mobile/package.json',
    optional: true,
    forbidden: SERVER_ONLY,
  },
  {
    // Test tooling stays a dev dependency: it must never reach a production bundle.
    manifest: 'apps/web/package.json',
    forbidden: ['@axe-core/playwright', 'axe-core', '@playwright/test', 'vitest'],
  },
];

const problems = [];

for (const rule of RULES) {
  const file = path.join(root, rule.manifest);
  if (!existsSync(file)) {
    if (!rule.optional) {
      problems.push(`${rule.manifest}: missing`);
    }
    continue;
  }
  const manifest = JSON.parse(readFileSync(file, 'utf8'));
  const runtime = Object.keys(manifest.dependencies ?? {});
  const all = [
    ...runtime,
    ...Object.keys(manifest.peerDependencies ?? {}),
    ...Object.keys(manifest.optionalDependencies ?? {}),
  ];

  for (const name of all) {
    if (rule.forbidden.includes(name)) {
      problems.push(`${rule.manifest}: must not depend on ${name}`);
    }
  }
  if (rule.allowedRuntime) {
    for (const name of runtime) {
      if (!rule.allowedRuntime.includes(name)) {
        problems.push(
          `${rule.manifest}: unexpected runtime dependency ${name} (extend scripts/check-boundaries.mjs deliberately)`,
        );
      }
    }
  }
}

// The database package must refuse to load in browser and React Native bundles.
const database = JSON.parse(
  readFileSync(path.join(root, 'packages/database/package.json'), 'utf8'),
);
const entry = database.exports?.['.'] ?? {};
for (const condition of ['browser', 'react-native']) {
  if (entry[condition] !== './src/forbidden.ts') {
    problems.push(
      `packages/database/package.json: the "${condition}" export condition must point at ./src/forbidden.ts`,
    );
  }
}

if (problems.length > 0) {
  process.stderr.write(
    `Package boundary violations:\n${problems.map((problem) => `  - ${problem}`).join('\n')}\n`,
  );
  process.exit(1);
}
process.stdout.write('Package boundaries are intact.\n');
