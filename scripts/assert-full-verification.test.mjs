import { spawnSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';

for (const variable of ['OWNHEALTH_BROWSER_GREP', 'OWNHEALTH_BROWSER_REPEAT']) {
  test(`final verification rejects ${variable}, including empty`, () => {
    for (const value of ['', '20']) {
      const result = spawnSync(process.execPath, ['scripts/assert-full-verification.mjs'], {
        env: { ...process.env, [variable]: value },
        encoding: 'utf8',
      });
      assert.equal(result.status, 1);
      assert.ok(result.stderr.includes(`refuses ${variable}`));
    }
  });
}

test('final verification permits unset browser overrides', () => {
  const env = { ...process.env };
  delete env.OWNHEALTH_BROWSER_GREP;
  delete env.OWNHEALTH_BROWSER_REPEAT;
  const result = spawnSync(process.execPath, ['scripts/assert-full-verification.mjs'], { env });
  assert.equal(result.status, 0);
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
