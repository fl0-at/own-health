import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { lockedVersions, topLevelMap } from './workspace-files.mjs';

/**
 * Every entry of `overrides` in pnpm-workspace.yaml, with the version of its parent package
 * it was written for. An override is a temporary fix for a parent that pins a vulnerable
 * dependency. When the parent changes, this test fails, so someone checks whether the new
 * parent still needs it: remove the override if not, or update its version here if it does.
 */
const WRITTEN_FOR = {
  // GHSA-7589-6fvf-x4pw: @prisma/config 7.10.1 pins effect 3.20.0.
  '@prisma/config>effect': '7.10.1',
};

/**
 * The parent package of an override key such as `@prisma/config>effect` or `foo@1>bar`,
 * or null for a global override. Like pnpm, only a `>` that does not follow `@`, a space
 * or `|` separates parent and child, so `effect@>=3.0.0 <3.22.1` is global.
 */
function parentName(key) {
  const delimiter = key.search(/[^ |@]>/);
  if (delimiter === -1) return null;
  const parent = key.slice(0, delimiter + 1);
  const versionAt = parent.indexOf('@', 1);
  return versionAt === -1 ? parent : parent.slice(0, versionAt);
}

/**
 * The overrides are read from pnpm-lock.yaml, where pnpm records the ones it applied, in one
 * layout and without comments. `pnpm install --frozen-lockfile` in CI fails when they
 * differ from pnpm-workspace.yaml.
 */
function assertOverridesCurrent(lockfile, writtenFor) {
  const overrides = [...topLevelMap(lockfile, 'overrides', 'pnpm-lock.yaml').keys()];
  for (const key of overrides) {
    assert.ok(
      parentName(key),
      `override ${key} applies everywhere; scope it to the parent that needs it (parent>child)`,
    );
  }
  assert.deepEqual(
    [...overrides].sort(),
    Object.keys(writtenFor).sort(),
    'every override needs an entry in WRITTEN_FOR (scripts/check-overrides.test.mjs), and every entry an override',
  );
  for (const key of overrides) {
    const parent = parentName(key);
    const locked = [...lockedVersions(lockfile, parent)];
    assert.deepEqual(
      locked,
      [writtenFor[key]],
      `override ${key} was written for ${parent} ${writtenFor[key]}, but the lockfile resolves ` +
        `${parent} ${locked.join(', ') || 'nowhere'}. Check whether that version still needs ` +
        'it: remove the override if not, or update WRITTEN_FOR if it does.',
    );
  }
}

test('every override is tied to the parent version it was written for', () => {
  const lockfile = readFileSync(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8');
  assertOverridesCurrent(lockfile, WRITTEN_FOR);
});

test('a changed parent, an unregistered or a global override fails the guard', () => {
  const lockfile = `lockfileVersion: '9.0'

overrides:
  '@prisma/config>effect': 3.22.6

importers:

packages:

  '@prisma/config@7.10.1':
    resolution: {}

snapshots:

  '@prisma/config@7.10.1':
    dependencies:
      effect: 3.22.6
`;
  const writtenFor = { '@prisma/config>effect': '7.10.1' };
  assert.doesNotThrow(() => assertOverridesCurrent(lockfile, writtenFor));

  const upgraded = lockfile.replaceAll('@prisma/config@7.10.1', '@prisma/config@7.10.2');
  assert.throws(
    () => assertOverridesCurrent(upgraded, writtenFor),
    /written for @prisma\/config 7\.10\.1, but the lockfile resolves @prisma\/config 7\.10\.2/,
  );

  const parentGone = lockfile.slice(0, lockfile.indexOf('packages:'));
  assert.throws(() => assertOverridesCurrent(parentGone, writtenFor), /nowhere/);

  const unregistered = lockfile.replace(
    "  '@prisma/config>effect': 3.22.6",
    "  '@prisma/config>effect': 3.22.6\n  'foo@1>bar': 2.0.0",
  );
  assert.throws(
    () => assertOverridesCurrent(unregistered, writtenFor),
    /needs an entry in WRITTEN_FOR/,
  );
  assert.throws(() => assertOverridesCurrent(lockfile, {}), /WRITTEN_FOR/);

  // Once the last override is removed, pnpm drops the section from the lockfile.
  const none = lockfile.replace("overrides:\n  '@prisma/config>effect': 3.22.6\n\n", '');
  assert.doesNotThrow(() => assertOverridesCurrent(none, {}));
  assert.throws(() => assertOverridesCurrent(none, writtenFor), /WRITTEN_FOR/);

  for (const global of ['effect', "'effect@>=3.0.0 <3.22.1'"]) {
    const globalOverride = lockfile.replace("'@prisma/config>effect'", global);
    assert.throws(() => assertOverridesCurrent(globalOverride, writtenFor), /applies everywhere/);
  }

  assert.equal(parentName('foo@1>bar'), 'foo');
  assert.equal(parentName('@scope/foo@^2>@scope/bar'), '@scope/foo');
  assert.equal(parentName('foo@>1 <2>bar'), 'foo');
  assert.equal(parentName('effect@>=3.0.0 <3.22.1'), null);
});

test('the reader skips no entry of a map', () => {
  const text = `overrides:
  '@prisma/config>effect': 3.22.6 # GHSA-7589-6fvf-x4pw
# a comment at column 0 does not end the map
  "foo>bar": 1.0.1
  baz@>=1 <2>qux: 2.0.0

next: 1
`;
  assert.deepEqual(
    [...topLevelMap(text, 'overrides', 'pnpm-workspace.yaml')],
    [
      ['@prisma/config>effect', '3.22.6'],
      ['foo>bar', '1.0.1'],
      ['baz@>=1 <2>qux', '2.0.0'],
    ],
  );
  assert.deepEqual([...topLevelMap(text, 'catalog', 'pnpm-workspace.yaml')], []);

  const nested = text.replace('  baz@>=1 <2>qux: 2.0.0', '  baz:\n    qux: 2.0.0');
  assert.throws(
    () => topLevelMap(nested, 'overrides', 'pnpm-workspace.yaml'),
    /pnpm-workspace\.yaml: cannot read this line of overrides: baz:/,
  );
});
