import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { lockedVersions, workspaceEntries } from './workspace-files.mjs';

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

/** The parent package of an override key such as `@prisma/config>effect` or `foo@1>bar`. */
function parentName(key) {
  const parent = key.slice(0, key.lastIndexOf('>'));
  const versionAt = parent.indexOf('@', 1);
  return versionAt === -1 ? parent : parent.slice(0, versionAt);
}

function assertOverridesCurrent(workspace, lockfile, writtenFor) {
  const overrides = [...workspaceEntries(workspace, 'overrides').keys()];
  for (const key of overrides) {
    assert.ok(
      key.includes('>'),
      `override ${key} applies everywhere; scope it to the parent that needs it (parent>${key})`,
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
  const workspace = readFileSync(new URL('../pnpm-workspace.yaml', import.meta.url), 'utf8');
  const lockfile = readFileSync(new URL('../pnpm-lock.yaml', import.meta.url), 'utf8');
  assertOverridesCurrent(workspace, lockfile, WRITTEN_FOR);
});

test('a changed parent, an unregistered or a global override fails the guard', () => {
  const workspace = `catalog:
  prisma: 7.10.1

overrides:
  # a reason
  '@prisma/config>effect': 3.22.6

minimumReleaseAge: 4320
`;
  const lockfile = `packages:

  '@prisma/config@7.10.1':
    resolution: {}

snapshots:

  '@prisma/config@7.10.1':
    dependencies:
      effect: 3.22.6
`;
  const writtenFor = { '@prisma/config>effect': '7.10.1' };
  assert.doesNotThrow(() => assertOverridesCurrent(workspace, lockfile, writtenFor));

  const upgraded = lockfile.replaceAll('@prisma/config@7.10.1', '@prisma/config@7.10.2');
  assert.throws(
    () => assertOverridesCurrent(workspace, upgraded, writtenFor),
    /written for @prisma\/config 7\.10\.1, but the lockfile resolves @prisma\/config 7\.10\.2/,
  );

  const parentGone = 'packages:\n\nsnapshots:\n';
  assert.throws(() => assertOverridesCurrent(workspace, parentGone, writtenFor), /nowhere/);

  const unregistered = workspace.replace(
    "  '@prisma/config>effect': 3.22.6",
    "  '@prisma/config>effect': 3.22.6\n  'foo@1>bar': 2.0.0",
  );
  assert.throws(
    () => assertOverridesCurrent(unregistered, lockfile, writtenFor),
    /needs an entry in WRITTEN_FOR/,
  );
  assert.throws(() => assertOverridesCurrent(workspace, lockfile, {}), /WRITTEN_FOR/);

  const global = workspace.replace("'@prisma/config>effect'", 'effect');
  assert.throws(() => assertOverridesCurrent(global, lockfile, writtenFor), /applies everywhere/);

  assert.equal(parentName('foo@1>bar'), 'foo');
  assert.equal(parentName('@scope/foo@^2>@scope/bar'), '@scope/foo');
});
