import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { INTEGRATION_PARTS } from './integration-parts.mjs';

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

/** The workflow's jobs by id, each with the text of its body. */
function workflowJobs(workflow) {
  const section = workflow.match(/^jobs:\s*$([\s\S]*?)(?=^[^\s#]|(?![\s\S]))/m);
  assert.ok(section, 'the workflow has no jobs');
  const pieces = section[1].split(/^ {2}([\w-]+):\s*$/m);
  const jobs = new Map();
  for (let index = 1; index < pieces.length; index += 2) {
    jobs.set(pieces[index], pieces[index + 1]);
  }
  return jobs;
}

/**
 * "CI result" must run even when a job failed or was cancelled and must need every other
 * job, and every part of the integration runner must run in some job. The browser shards'
 * completeness is checked at run time by the CI result job itself.
 */
function assertJobWiring(workflow, parts) {
  const jobs = workflowJobs(workflow);
  const ci = jobs.get('ci');
  assert.ok(ci, 'the CI result job is missing');
  assert.match(ci, /^ {4}if: always\(\)\s*$/m, 'the CI result job must run with if: always()');
  const needs = ci.match(/^ {4}needs: \[([^\]]*)\]\s*$/m);
  assert.ok(needs, 'the CI result job must list its needs inline');
  assert.deepEqual(
    needs[1]
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean)
      .sort(),
    [...jobs.keys()].filter((id) => id !== 'ci').sort(),
    'the CI result job must need every other job',
  );

  const covered = new Set();
  for (const body of jobs.values()) {
    for (const step of body.split(/^(?= {6}- )/m)) {
      if (!/^ {6}(?:- | {2})run: pnpm test:integration\s*$/m.test(step)) {
        continue;
      }
      // Without the variable, the runner runs every part.
      const part = step.match(/^ {10}OWNHEALTH_INTEGRATION_PART: ['"]?([\w-]+)['"]?\s*$/m);
      for (const name of part ? [part[1]] : parts) {
        covered.add(name);
      }
    }
  }
  for (const part of parts) {
    assert.ok(covered.has(part), `no CI job runs the ${part} part of pnpm test:integration`);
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

test('the CI result job needs every job, and CI runs every integration part', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assertJobWiring(workflow, INTEGRATION_PARTS);
});

test('dropped jobs, needs or integration parts fail the guard', () => {
  const wired = `on:
  push:
  pull_request:
jobs:
  verify:
    steps:
      - run: pnpm check
  integration:
    steps:
      - uses: actions/checkout
      - name: Integration tests
        env:
          OWNHEALTH_INTEGRATION_PART: database
        run: pnpm test:integration
  browser:
    steps:
      - name: Browser tests
        env:
          OWNHEALTH_INTEGRATION_PART: browser
          OWNHEALTH_BROWSER_SHARD: 1/4
        run: pnpm test:integration
  ci:
    if: always()
    needs: [verify, integration, browser]
    steps:
      - run: echo
`;
  const parts = ['database', 'browser'];
  assertJobWiring(wired, parts);
  // Without the variable, one step runs every part.
  assertJobWiring(wired.replace('          OWNHEALTH_INTEGRATION_PART: database\n', ''), parts);

  const broken = (from, to) => () => assertJobWiring(wired.replace(from, to), parts);
  assert.throws(
    broken('needs: [verify, integration, browser]', 'needs: [verify, browser]'),
    /need every other job/,
  );
  assert.throws(broken(/ {2}integration:\n[\s\S]*?(?= {2}browser:)/, ''), /need every other job/);
  assert.throws(
    broken('OWNHEALTH_INTEGRATION_PART: database', 'OWNHEALTH_INTEGRATION_PART: browser'),
    /no CI job runs the database part/,
  );
  assert.throws(
    broken(
      '          OWNHEALTH_INTEGRATION_PART: database\n        run: pnpm test:integration',
      '          OWNHEALTH_INTEGRATION_PART: database\n        # run: pnpm test:integration',
    ),
    /no CI job runs the database part/,
  );
  assert.throws(broken('if: always()', 'if: ${{ !cancelled() }}'), /if: always\(\)/);
  assert.throws(broken(/ {2}ci:\n[\s\S]*/, ''), /CI result job is missing/);
});
