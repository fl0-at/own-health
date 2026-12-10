import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// Lints probe snippets as if they were a client component, through the real
// workspace configuration, to prove the project bans cannot be sidestepped.
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const clientComponent = fileURLToPath(new URL('./components/theme-control.tsx', import.meta.url));
const eslint = new ESLint({ cwd: repoRoot });

async function restrictedRules(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: clientComponent });
  return (result?.messages ?? [])
    .map((message) => message.ruleId ?? `fatal: ${message.message}`)
    .filter((rule) => rule.startsWith('no-restricted-') || rule.startsWith('fatal'));
}

describe('web-storage and browser-dialog lint bans', () => {
  it.each([
    ['bare global', `export const probe = () => localStorage.getItem('k');`],
    ['window property', `export const probe = () => window.indexedDB.open('k');`],
    ['globalThis property', `export const probe = () => globalThis.localStorage.getItem('k');`],
    ['self property', `export const probe = () => self.sessionStorage.setItem('k', 'v');`],
    ['globalThis indexedDB', `export const probe = () => globalThis.indexedDB.open('k');`],
    ['self indexedDB', `export const probe = () => self.indexedDB.open('k');`],
    ['computed literal', `export const probe = () => globalThis['sessionStorage'];`],
    ['computed template', 'export const probe = () => self[`localStorage`];'],
    ['dynamic key', `const key = 'localStorage';\nexport const probe = () => globalThis[key];`],
    ['destructuring', `const { localStorage: store } = globalThis;\nexport const probe = store;`],
    ['dialog via self', `export const probe = () => self.confirm('sure?');`],
  ])(
    'rejects %s',
    async (_name, code) => {
      expect(await restrictedRules(code)).not.toHaveLength(0);
    },
    60_000,
  );

  it('accepts unrelated global access', async () => {
    expect(
      await restrictedRules(
        `export const probe = () => globalThis.setTimeout(() => undefined, window.innerWidth);`,
      ),
    ).toEqual([]);
  }, 60_000);
});
