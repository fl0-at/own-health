// Local ESLint rule: user-visible text in JSX comes from the message catalogues
// (packages/i18n, docs/adr/0012), not from string literals in components.
//
// Flagged: JSX text and string literals in JSX expression containers that contain
// a letter, string literals in text-bearing attributes (aria-label, title,
// placeholder, alt, label) and in confirm({ title, body, confirmLabel, cancelLabel }).
// Punctuation, digits and whitespace are allowed, as are the words in `allow` (the
// product name).
//
// Text that predates localisation is listed per file in a baseline. A file may
// not exceed its baseline count, and a baseline above the current count must be
// lowered, so the list only shrinks as text moves into the catalogues.
import path from 'node:path';

const TEXT_ATTRIBUTES = new Set([
  'alt',
  'aria-label',
  'aria-description',
  'aria-placeholder',
  'aria-roledescription',
  'aria-valuetext',
  'label',
  'placeholder',
  'title',
]);

// Text properties of useConfirm() dialogs: confirm({ title, body, … }).
const CONFIRM_TEXT_PROPERTIES = new Set(['title', 'body', 'confirmLabel', 'cancelLabel']);

const LETTER = /\p{L}/u;

/** Words that are never translated. */
export const UNTRANSLATED = ['OwnHealth'];

function attributeName(node) {
  const name = node.name;
  return name.type === 'JSXNamespacedName' ? `${name.namespace.name}:${name.name.name}` : name.name;
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Disallow literal user-visible text in JSX; use the message catalogues.' },
    schema: [
      {
        type: 'object',
        properties: {
          allow: { type: 'array', items: { type: 'string' } },
          baseline: { type: 'object', additionalProperties: { type: 'integer', minimum: 1 } },
        },
        additionalProperties: false,
      },
    ],
    messages: {
      literal:
        'Literal UI text "{{text}}". Add a key to packages/i18n/catalogues/en.json and use t() (docs/i18n/adding-a-language.md).',
      stale:
        'This file has {{count}} literal UI text(s) but its baseline allows {{baseline}}. Lower the baseline in eslint-rules/literal-ui-string-baseline.json to {{count}}.',
    },
  },
  create(context) {
    const options = context.options[0] ?? {};
    const allowed = new Set(options.allow ?? []);
    const relative = path.relative(context.cwd, context.filename).split(path.sep).join('/');
    const baseline = options.baseline?.[relative] ?? 0;
    const found = [];

    const isText = (value) => {
      const trimmed = value.trim();
      return trimmed !== '' && LETTER.test(trimmed) && !allowed.has(trimmed);
    };
    const check = (node, value) => {
      if (typeof value === 'string' && isText(value)) found.push({ node, text: value.trim() });
    };
    const checkExpression = (expression) => {
      if (!expression) return;
      if (expression.type === 'Literal') check(expression, expression.value);
      else if (expression.type === 'TemplateLiteral') {
        for (const quasi of expression.quasis) check(quasi, quasi.value.cooked ?? '');
      } else if (expression.type === 'ConditionalExpression') {
        checkExpression(expression.consequent);
        checkExpression(expression.alternate);
      } else if (expression.type === 'LogicalExpression') {
        checkExpression(expression.right);
      }
    };

    return {
      JSXText(node) {
        check(node, node.value);
      },
      JSXExpressionContainer(node) {
        if (node.parent.type !== 'JSXAttribute') checkExpression(node.expression);
      },
      JSXAttribute(node) {
        if (!TEXT_ATTRIBUTES.has(attributeName(node))) return;
        if (node.value?.type === 'Literal') check(node.value, node.value.value);
        else if (node.value?.type === 'JSXExpressionContainer') {
          checkExpression(node.value.expression);
        }
      },
      CallExpression(node) {
        const callee = node.callee;
        const name =
          callee.type === 'Identifier'
            ? callee.name
            : callee.type === 'MemberExpression' && !callee.computed
              ? callee.property.name
              : null;
        const options = node.arguments[0];
        if (name !== 'confirm' || options?.type !== 'ObjectExpression') return;
        for (const property of options.properties) {
          if (
            property.type === 'Property' &&
            !property.computed &&
            CONFIRM_TEXT_PROPERTIES.has(property.key.name ?? property.key.value)
          ) {
            checkExpression(property.value);
          }
        }
      },
      'Program:exit'(program) {
        if (found.length > baseline) {
          for (const { node, text } of found) {
            context.report({
              node,
              messageId: 'literal',
              data: { text: text.length > 40 ? `${text.slice(0, 37)}…` : text },
            });
          }
        } else if (found.length < baseline) {
          context.report({
            node: program,
            messageId: 'stale',
            data: { count: String(found.length), baseline: String(baseline) },
          });
        }
      },
    };
  },
};
