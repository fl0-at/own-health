import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const expected = [
  'pnpm generate',
  'pnpm lint',
  'pnpm format:check',
  'pnpm typecheck',
  'pnpm check:boundaries',
  'pnpm test:unit',
];

function assertCiSteps(check, workflow) {
  const commands = check.split('&&').map((command) => command.trim());
  assert.deepEqual(commands, expected, 'pnpm check must contain the fast checks in order');

  const verifyJob = workflow.match(/^ {2}verify:\s*$([\s\S]*?)(?=^ {2}[\w-]+:\s*$|(?![\s\S]))/m);
  assert.ok(verifyJob, 'CI verification job is missing');
  const steps = [...verifyJob[1].matchAll(/^ {8}run: (.+?)\s*$/gm)].map((match) => match[1]);
  let index = 0;
  for (const command of commands) {
    const next = steps.indexOf(command, index);
    assert.notEqual(next, -1, `CI verification job is missing or out of order: ${command}`);
    index = next + 1;
  }
}

test('pnpm check matches the CI verification steps', () => {
  const { scripts } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assertCiSteps(scripts.check, workflow);
});

test('missing, commented out or reordered CI steps fail the guard', () => {
  const check = expected.join(' && ');
  const workflow = (commands) =>
    `jobs:\n  verify:\n    steps:\n${commands.map((command) => `        run: ${command}`).join('\n')}\n  deployment:\n`;
  assertCiSteps(check, workflow(expected));
  assert.throws(() => assertCiSteps(check, workflow(expected.slice(1))), /missing or out of order/);
  assert.throws(
    () =>
      assertCiSteps(
        check,
        workflow(expected).replace('        run: pnpm lint', '        # run: pnpm lint'),
      ),
    /missing or out of order/,
  );
  assert.throws(
    () => assertCiSteps(check, workflow([expected[1], expected[0], ...expected.slice(2)])),
    /missing or out of order/,
  );
  assert.throws(() => assertCiSteps(expected.slice(1).join(' && '), workflow(expected)));
});
