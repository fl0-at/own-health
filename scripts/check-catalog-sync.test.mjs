import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

/**
 * Catalog entries that must stay in step with another package. Dependabot can update each
 * of them on its own, and CI would stay green while the versions drift apart.
 */

/** The version of one entry in the `catalog` of pnpm-workspace.yaml. */
function catalogVersion(workspace, name) {
  const section = workspace.match(/^catalog:\s*$([\s\S]*?)(?=^\S|(?![\s\S]))/m);
  assert.ok(section, 'pnpm-workspace.yaml has no catalog');
  const escaped = name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const entry = section[1].match(new RegExp(`^ {2}'?${escaped}'?: (\\S+)\\s*$`, 'm'));
  assert.ok(entry, `the catalog has no entry for ${name}`);
  return entry[1];
}

/** Every version of a package that pnpm-lock.yaml resolves. */
function lockedVersions(lockfile, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
  const keys = lockfile.matchAll(new RegExp(`^ {2}'?${escaped}@([^'(:]+)'?:`, 'gm'));
  return new Set([...keys].map((match) => match[1]));
}

/**
 * The ICU parser that validates the catalogues must be the one intl-messageformat (via
 * use-intl) uses at run time: exactly one version in the lockfile, the catalog's.
 * `next` and `@next/eslint-plugin-next` are released together with equal versions.
 */
function assertCatalogSync(workspace, lockfile) {
  const parser = '@formatjs/icu-messageformat-parser';
  const wanted = catalogVersion(workspace, parser);
  assert.deepEqual(
    [...lockedVersions(lockfile, parser)],
    [wanted],
    `${parser} must resolve only to the catalog's ${wanted}, the version intl-messageformat uses`,
  );
  assert.equal(
    catalogVersion(workspace, '@next/eslint-plugin-next'),
    catalogVersion(workspace, 'next'),
    'next and @next/eslint-plugin-next must have the same version',
  );
}

test('catalog entries that move together are in step', () => {
  const workspace = readFileSync(new URL('../pnpm-workspace.yaml', import.meta.url), 'utf8');
  const lockfile = readFileSync(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8');
  assertCatalogSync(workspace, lockfile);
});

test('a drifted parser or Next.js plugin fails the guard', () => {
  const workspace = `packages:
  - apps/*

catalog:
  '@formatjs/icu-messageformat-parser': 3.5.23
  '@next/eslint-plugin-next': 16.4.6
  next: 16.4.6

saveExact: true
`;
  const lockfile = `packages:

  '@formatjs/icu-messageformat-parser@3.5.23':
    resolution: {}

snapshots:

  '@formatjs/icu-messageformat-parser@3.5.23':
    dependencies: {}
`;
  assert.doesNotThrow(() => assertCatalogSync(workspace, lockfile));

  const twoParsers = `${lockfile}
  '@formatjs/icu-messageformat-parser@3.5.24':
    dependencies: {}
`;
  assert.throws(() => assertCatalogSync(workspace, twoParsers), /must resolve only/);

  const bumpedParser = workspace.replace(
    "'@formatjs/icu-messageformat-parser': 3.5.23",
    "'@formatjs/icu-messageformat-parser': 3.5.24",
  );
  assert.throws(() => assertCatalogSync(bumpedParser, lockfile), /must resolve only/);

  const bumpedNext = workspace.replace('next: 16.4.6', 'next: 16.4.7');
  assert.throws(() => assertCatalogSync(bumpedNext, lockfile), /same version/);
});
