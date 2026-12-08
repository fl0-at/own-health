import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import type { Messages } from 'use-intl';
import { createTranslator } from 'use-intl/core';

import { createFormatters, type Translator } from '../../src/components/i18n/create-formatters';

/**
 * The English catalogue as the app renders it, for tests that compute the text
 * a page is expected to show. Existing tests assert English.
 */
const catalogue = JSON.parse(
  readFileSync(
    fileURLToPath(new URL('../../../../packages/i18n/catalogues/en.json', import.meta.url)),
    'utf8',
  ),
) as Messages & { $meta?: unknown };
delete catalogue.$meta;

export const englishT: Translator = createTranslator({ locale: 'en', messages: catalogue });

export const englishFormatters = createFormatters('en', (key, values) => englishT(key, values));
