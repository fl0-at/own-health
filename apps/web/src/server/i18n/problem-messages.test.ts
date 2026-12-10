import { readFileSync } from 'node:fs';
import path from 'node:path';

import { PROBLEM_CODES } from '@ownhealth/contracts';
import type { Messages } from 'use-intl';
import { createTranslator } from 'use-intl/core';
import { describe, expect, it } from 'vitest';

import type { Translator } from '../../components/i18n/create-formatters';
import { problemKey, renderMessage, uiMessage } from '../../components/i18n/ui-message';
import { CATALOGUE_DIR } from './catalogues';

// The client maps every API problem code to a catalogue message; the shipped
// catalogues are read here because client modules may not import node:fs.
function translator(locale: 'en' | 'de'): { t: Translator; missing: string[] } {
  const messages = JSON.parse(
    readFileSync(path.join(CATALOGUE_DIR, `${locale}.json`), 'utf8'),
  ) as Messages & { $meta?: unknown };
  delete messages.$meta;
  const missing: string[] = [];
  const t = createTranslator({
    locale,
    messages,
    onError: (error) => missing.push(error.message),
  });
  return { t, missing };
}

describe('API problem messages', () => {
  it.each(PROBLEM_CODES)('maps %s to its own message in English and German', (code) => {
    const key = problemKey({ code, message: 'Server text that is never shown.' });
    expect(key).toBe(`errors.${code}`);
    for (const locale of ['en', 'de'] as const) {
      const { t, missing } = translator(locale);
      const text = renderMessage(t, uiMessage(key ?? 'errors.unknown'));
      expect(missing).toEqual([]);
      expect(text).not.toBe(`errors.${code}`);
      expect(text).not.toContain('Server text');
    }
  });

  it('maps a code this client does not know to errors.unknown, never to the server text', () => {
    expect(problemKey({ code: 'added_in_a_later_version', message: 'English text' })).toBe(
      'errors.unknown',
    );
    expect(problemKey({ code: PROBLEM_CODES[0], message: 'English text', extra: true })).toBe(
      'errors.unknown',
    );
    for (const locale of ['en', 'de'] as const) {
      const { t, missing } = translator(locale);
      expect(renderMessage(t, uiMessage('errors.unknown'))).not.toBe('errors.unknown');
      expect(missing).toEqual([]);
    }
  });

  it('leaves bodies that are not problems to the caller', () => {
    for (const body of [null, undefined, 'text', 42, {}, { message: 'no code' }, { code: 7 }]) {
      expect(problemKey(body)).toBeNull();
    }
  });
});
