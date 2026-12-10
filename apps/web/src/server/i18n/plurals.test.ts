import { decimalPluralCategory } from '@ownhealth/domain';
import { buildRegistry, flattenMessages, PLURAL_TEST_LOCALE } from '@ownhealth/i18n';
import { createTranslator } from 'use-intl/core';
import { describe, expect, it } from 'vitest';

// The plural test locale (ru-x-test, four categories) through the formatter the web
// UI uses, so a message that only works for English one/other fails here.
const meta = (locale: string) => ({ locale, name: locale, englishName: locale, direction: 'ltr' });
const { registry } = buildRegistry(
  [
    {
      fileName: 'en.json',
      text: JSON.stringify({
        $meta: meta('en'),
        entries: '{count, plural, =0 {No entries} one {# entry} other {# entries}}',
        weight: '{value, plural, one {# kilogram} other {# kilograms}}',
      }),
    },
  ],
  { testLocales: true },
);

const translator = createTranslator({
  locale: PLURAL_TEST_LOCALE,
  messages: registry.messages(PLURAL_TEST_LOCALE),
  onError: (error) => {
    throw error;
  },
});
const t = (key: 'entries' | 'weight', value: number) =>
  translator(key as never, { count: value, value } as never);

describe('plural test locale', () => {
  it('has the four Russian categories in every plural message', () => {
    for (const message of flattenMessages(registry.messages(PLURAL_TEST_LOCALE)).values()) {
      for (const category of ['one', 'few', 'many', 'other']) {
        expect(message).toContain(`${category}{⟨${category}⟩`);
      }
    }
  });

  it.each([
    [1, 'one'],
    [2, 'few'],
    [5, 'many'],
    [11, 'many'],
    [21, 'one'],
    [22, 'few'],
    [25, 'many'],
    [111, 'many'],
    [1.5, 'other'],
    [0.5, 'other'],
    [21.25, 'other'],
  ])('selects the category for %s', (count, category) => {
    expect(t('entries', count)).toMatch(new RegExp(`^⟨${category}⟩`));
    expect(t('weight', count)).toMatch(new RegExp(`^⟨${category}⟩`));
  });

  it('keeps an explicit =0 branch and otherwise selects many for 0', () => {
    expect(t('entries', 0)).toBe('No entries');
    expect(t('weight', 0)).toBe('⟨many⟩0 kilograms');
  });

  it('formats the count with the locale decimal separator', () => {
    expect(t('weight', 1.5)).toBe('⟨other⟩1,5 kilograms');
    expect(t('entries', 21)).toBe('⟨one⟩21 entry');
  });

  it('selects categories for exact decimals as displayed, not as JavaScript numbers', () => {
    expect(decimalPluralCategory('21', PLURAL_TEST_LOCALE, 0)).toBe('one');
    expect(decimalPluralCategory('21', PLURAL_TEST_LOCALE, 1)).toBe('other');
    expect(decimalPluralCategory('21.5', PLURAL_TEST_LOCALE, 1)).toBe('other');
    expect(decimalPluralCategory('900000000021', PLURAL_TEST_LOCALE, 0)).toBe('one');
    expect(decimalPluralCategory('900000000025.5', PLURAL_TEST_LOCALE, 1)).toBe('other');
    expect(decimalPluralCategory('900000000025', PLURAL_TEST_LOCALE, 0)).toBe('many');
    expect(decimalPluralCategory('1', 'en', 1)).toBe('other');
    expect(decimalPluralCategory('1', 'en', 0)).toBe('one');
  });
});
