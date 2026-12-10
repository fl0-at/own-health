import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { Messages } from 'use-intl';
import { createTranslator } from 'use-intl/core';

import { createFormatters, type Translator } from '../../src/components/i18n/create-formatters';

/**
 * A catalogue as the app renders it, for tests that compute the text a page is
 * expected to show. Existing tests assert English.
 */
export function catalogueTranslator(locale: string): Translator {
  const catalogue = JSON.parse(
    readFileSync(
      fileURLToPath(
        new URL(`../../../../packages/i18n/catalogues/${locale}.json`, import.meta.url),
      ),
      'utf8',
    ),
  ) as Messages & { $meta?: unknown };
  delete catalogue.$meta;
  return createTranslator({ locale, messages: catalogue });
}

export const englishT: Translator = catalogueTranslator('en');

export const englishFormatters = createFormatters('en', (key, values) => englishT(key, values));
