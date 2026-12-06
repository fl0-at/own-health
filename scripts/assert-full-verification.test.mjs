import { spawnSync } from 'node:child_process';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';

test('final verification rejects a set browser selector, including empty', () => {
  for (const value of ['', 'chart']) {
    const result = spawnSync(process.execPath, ['scripts/assert-full-verification.mjs'], {
      env: { ...process.env, OWNHEALTH_BROWSER_GREP: value },
      encoding: 'utf8',
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /refuses OWNHEALTH_BROWSER_GREP/);
  }
});

test('final verification permits an unset browser selector', () => {
  const env = { ...process.env };
  delete env.OWNHEALTH_BROWSER_GREP;
  const result = spawnSync(process.execPath, ['scripts/assert-full-verification.mjs'], { env });
  assert.equal(result.status, 0);
});
