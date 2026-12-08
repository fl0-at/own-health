import { RuleTester } from 'eslint';
import { describe, it } from 'node:test';
import path from 'node:path';

import rule from './no-literal-ui-string.mjs';

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
  languageOptions: { parserOptions: { ecmaFeatures: { jsx: true } } },
});
const filename = path.join(process.cwd(), 'apps', 'web', 'src', 'example.jsx');
const options = [{ allow: ['OwnHealth'] }];

tester.run('no-literal-ui-string', rule, {
  valid: [
    { code: '<p>{t("title")}</p>', filename, options },
    { code: '<p>{count} · {" "} – 12/3</p>', filename, options },
    { code: '<p className="page-title" id="x" />', filename, options },
    { code: '<span>OwnHealth</span>', filename, options },
    { code: '<input aria-label={t("label")} />', filename, options },
    { code: 'void confirm({ title: t("a"), tone: "danger" })', filename, options },
  ],
  invalid: [
    { code: '<p>Sign in</p>', filename, options, errors: [{ messageId: 'literal' }] },
    { code: '<p>{"Sign in"}</p>', filename, options, errors: [{ messageId: 'literal' }] },
    { code: '<p>{a ? "Saving" : t("x")}</p>', filename, options, errors: 1 },
    { code: '<p>{`Hello ${name}`}</p>', filename, options, errors: 1 },
    { code: '<button aria-label="Close" />', filename, options, errors: 1 },
    { code: '<img alt={"Chart"} />', filename, options, errors: 1 },
    { code: '<p>Über</p>', filename, options, errors: 1 },
    {
      code: 'void confirm({ title: "Delete?", body: t("x"), confirmLabel: `Delete` })',
      filename,
      options,
      errors: 2,
    },
  ],
});
