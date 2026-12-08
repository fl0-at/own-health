#!/usr/bin/env node
// Rewrites eslint-rules/literal-ui-string-baseline.json from the current code: the
// number of literal UI texts per file (docs/adr/0012). Run it after moving text into
// the catalogues; the lint rule rejects a baseline that is higher than needed.
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';

import { UNTRANSLATED } from '../eslint-rules/no-literal-ui-string.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RULE = 'ownhealth/no-literal-ui-string';

const eslint = new ESLint({
  cwd: root,
  overrideConfig: {
    files: ['apps/web/src/**/*.tsx'],
    ignores: ['apps/web/src/**/*.test.tsx'],
    rules: { [RULE]: ['error', { allow: UNTRANSLATED, baseline: {} }] },
  },
  ruleFilter: ({ ruleId }) => ruleId === RULE,
});
const results = await eslint.lintFiles(['apps/web/src/**/*.tsx']);
const baseline = Object.fromEntries(
  results
    .map((result) => [
      path.relative(root, result.filePath).split(path.sep).join('/'),
      result.messages.filter((message) => message.ruleId === RULE).length,
    ])
    .filter(([, count]) => count > 0)
    .sort(([a], [b]) => a.localeCompare(b)),
);
writeFileSync(
  path.join(root, 'eslint-rules', 'literal-ui-string-baseline.json'),
  `${JSON.stringify(baseline, null, 2)}\n`,
);
const total = Object.values(baseline).reduce((sum, count) => sum + count, 0);
console.log(`${String(Object.keys(baseline).length)} files, ${String(total)} literal UI texts.`);
