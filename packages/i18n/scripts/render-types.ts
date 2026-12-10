import { fileURLToPath } from 'node:url';

export const SOURCE_CATALOGUE = fileURLToPath(new URL('../catalogues/en.json', import.meta.url));
export const GENERATED_TYPES = fileURLToPath(
  new URL('../src/generated/source-messages.ts', import.meta.url),
);

function renderTree(tree: Record<string, unknown>, indent: string): string {
  const lines = Object.entries(tree).map(([key, value]) => {
    const name = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
    const type =
      typeof value === 'string'
        ? JSON.stringify(value)
        : renderTree(value as Record<string, unknown>, `${indent}  `);
    return `${indent}  readonly ${name}: ${type};`;
  });
  return `{\n${lines.join('\n')}\n${indent}}`;
}

/**
 * Literal message types of the source catalogue. The web app registers them with
 * use-intl, so unknown keys and wrong ICU arguments fail type checking.
 */
export function renderSourceMessageTypes(sourceJson: string): string {
  const messages = JSON.parse(sourceJson) as Record<string, unknown>;
  delete messages['$meta'];
  return [
    '// Generated from catalogues/en.json by `pnpm messages:types`. Do not edit.',
    '',
    `export interface SourceMessages ${renderTree(messages, '')}`,
    '',
  ].join('\n');
}
