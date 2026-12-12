import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  estimatedSeconds,
  listedTests,
  parseShard,
  planShards,
  testListFile,
} from './browser-shards.mjs';

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'apps', 'web');

/** Every test in exactly one shard, and nothing else. */
function assertPartition(ids, shards) {
  const assigned = shards.flatMap((shard) => shard.tests);
  assert.equal(assigned.length, ids.length);
  assert.deepEqual(new Set(assigned), new Set(ids));
}

test('parses current/total shards', () => {
  assert.deepEqual(parseShard('1/1'), { current: 1, total: 1 });
  assert.deepEqual(parseShard('3/4'), { current: 3, total: 4 });
  for (const value of [undefined, '', '0/4', '5/4', '1', '1/0', '01/4', '2/4/6', 'a/b', ' 1/4']) {
    assert.throws(() => parseShard(value), /must be "current\/total"/);
  }
});

test('reads nested describe titles from the JSON list', () => {
  const report = {
    errors: [],
    suites: [
      {
        title: 'a.spec.ts',
        file: 'a.spec.ts',
        specs: [{ title: 'top', file: 'a.spec.ts' }],
        suites: [
          {
            title: 'outer',
            specs: [{ title: 'one', file: 'a.spec.ts' }],
            suites: [{ title: 'inner', specs: [{ title: 'two', file: 'a.spec.ts' }] }],
          },
        ],
      },
    ],
  };
  assert.deepEqual(listedTests(report), [
    'a.spec.ts › top',
    'a.spec.ts › outer › one',
    'a.spec.ts › outer › inner › two',
  ]);
  assert.throws(() => listedTests({ errors: [{ message: 'boom' }], suites: [] }), /boom/);
  const separator = { suites: [{ specs: [{ title: 'a › b', file: 'a.spec.ts' }] }] };
  assert.throws(() => listedTests(separator), /contains "›"/);
});

test('every test lands in exactly one shard, deterministically', () => {
  const ids = Array.from({ length: 40 }, (_, index) => `f${index % 7}.spec.ts › test ${index}`);
  for (let total = 1; total <= 6; total += 1) {
    const shards = planShards(ids, total);
    assert.equal(shards.length, total);
    assertPartition(ids, shards);
    // The assignment does not depend on the listing order.
    const members = (planned) => planned.map((shard) => [...shard.tests].sort());
    assert.deepEqual(members(planShards([...ids].reverse(), total)), members(shards));
  }
});

test('shards keep the listed order and differ by at most the longest test', () => {
  const walks = Array.from(
    { length: 12 },
    (_, index) =>
      `accessibility.spec.ts › every page and state › passes axe and reflows (${index})`,
  );
  const ids = [...walks, ...Array.from({ length: 30 }, (_, index) => `b.spec.ts › t${index}`)];
  const shards = planShards(ids, 4);
  for (const shard of shards) {
    assert.equal(shard.tests.filter((id) => walks.includes(id)).length, 3);
    assert.deepEqual(
      shard.tests,
      ids.filter((id) => shard.tests.includes(id)),
    );
  }
  const seconds = shards.map((shard) => shard.seconds);
  assert.ok(Math.max(...seconds) - Math.min(...seconds) <= 80);
  assert.equal(testListFile(['a › b', 'c › d']), 'a › b\nc › d\n');
});

test('the planned shards of the real browser suite cover every test once', () => {
  const env = {
    ...process.env,
    NODE_OPTIONS: '--conditions=react-server',
    OWNHEALTH_ORIGIN: 'https://localhost:1',
  };
  delete env.OWNHEALTH_BROWSER_GREP;
  const listing = spawnSync(
    process.execPath,
    [
      path.join(webDir, 'node_modules', '@playwright', 'test', 'cli.js'),
      'test',
      '--list',
      '--reporter=json',
    ],
    {
      cwd: webDir,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      env,
    },
  );
  assert.equal(listing.status, 0, listing.stderr);
  const ids = listedTests(JSON.parse(listing.stdout));
  assert.ok(ids.length > 100, `only ${ids.length} browser tests listed`);
  assert.ok(
    ids.some((id) => estimatedSeconds(id) === 80),
    'the accessibility walks are estimated',
  );
  for (const total of [2, 3, 4]) {
    assertPartition(ids, planShards(ids, total));
  }
});
