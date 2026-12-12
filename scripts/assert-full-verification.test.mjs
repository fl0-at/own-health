import { spawnSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';

const OVERRIDES = [
  'OWNHEALTH_BROWSER_GREP',
  'OWNHEALTH_BROWSER_REPEAT',
  'OWNHEALTH_INTEGRATION_PART',
  'OWNHEALTH_BROWSER_SHARD',
];

for (const variable of OVERRIDES) {
  test(`final verification rejects ${variable}, including empty`, () => {
    for (const value of ['', '20', 'browser']) {
      const result = spawnSync(process.execPath, ['scripts/assert-full-verification.mjs'], {
        env: { ...process.env, [variable]: value },
        encoding: 'utf8',
      });
      assert.equal(result.status, 1);
      assert.ok(result.stderr.includes(`refuses ${variable}`));
    }
  });
}

test('final verification permits unset overrides', () => {
  const env = { ...process.env };
  for (const variable of OVERRIDES) {
    delete env[variable];
  }
  const result = spawnSync(process.execPath, ['scripts/assert-full-verification.mjs'], { env });
  assert.equal(result.status, 0);
});

test('integration runner rejects an unknown part before starting resources', () => {
  for (const value of ['', 'http', 'Browser', 'database,browser']) {
    const result = spawnSync(process.execPath, ['scripts/run-integration.mjs'], {
      env: { ...process.env, OWNHEALTH_INTEGRATION_PART: value },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /OWNHEALTH_INTEGRATION_PART must be one of: database, browser/);
    assert.doesNotMatch(result.stdout, /Starting throwaway PostgreSQL/);
  }
});

test('integration runner rejects an invalid browser shard before starting resources', () => {
  for (const value of ['', '0/4', '5/4', '1', '1/0', '2/4/6', 'a/b', ' 1/4']) {
    const result = spawnSync(process.execPath, ['scripts/run-integration.mjs'], {
      env: { ...process.env, OWNHEALTH_BROWSER_SHARD: value },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /OWNHEALTH_BROWSER_SHARD must be "current\/total"/);
    assert.doesNotMatch(result.stdout, /Starting throwaway PostgreSQL/);
  }
});

test('integration runner rejects a browser shard with the database part or repeats', () => {
  for (const [variables, message] of [
    [{ OWNHEALTH_INTEGRATION_PART: 'database' }, /OWNHEALTH_BROWSER_SHARD needs the browser part/],
    [{ OWNHEALTH_BROWSER_REPEAT: '3' }, /cannot be combined/],
  ]) {
    const result = spawnSync(process.execPath, ['scripts/run-integration.mjs'], {
      env: { ...process.env, OWNHEALTH_BROWSER_SHARD: '1/4', ...variables },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, message);
    assert.doesNotMatch(result.stdout, /Starting throwaway PostgreSQL/);
  }
});

test('integration runner rejects invalid browser repeat counts before starting resources', () => {
  for (const value of ['', '0', '-1', '1.5', '20x', '1e2', '9007199254740992']) {
    const result = spawnSync(process.execPath, ['scripts/run-integration.mjs'], {
      env: { ...process.env, OWNHEALTH_BROWSER_REPEAT: value },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /OWNHEALTH_BROWSER_REPEAT must be a positive safe integer/);
    assert.doesNotMatch(result.stdout, /Starting throwaway PostgreSQL/);
  }
});
