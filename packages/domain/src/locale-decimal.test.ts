import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  decimalPluralCategory,
  decimalSeparator,
  durationParts,
  formatExactDecimal,
  formatFixedDecimal,
  parseLocalizedDecimal,
  relocalizeDecimalInput,
} from './locale-decimal';

describe('parseLocalizedDecimal', () => {
  it.each([
    ['en', '72.5', '72.5'],
    ['en', ' 72.50 ', '72.5'],
    ['de', '\t72,5\u00a0', '72.5'],
    ['de', '72,5', '72.5'],
    ['de', '−0,25', '-0.25'],
    ['de', '-0,0', '0'],
    ['de', '007', '7'],
    ['pl', '1234,5', '1234.5'],
  ])('%s accepts %j as %s', (locale, input, expected) => {
    expect(parseLocalizedDecimal(input, locale)).toEqual({ ok: true, value: expected });
  });

  it.each([
    ['de', '72.5'],
    ['de', '1.234,5'],
    ['en', '72,5'],
    ['en', '1,234.5'],
    ['en', '1e3'],
    ['en', '+1'],
    ['en', '.5'],
    ['en', '5.'],
    ['en', '1 234'],
    ['de', '72 ,5'],
    ['de', '- 1'],
    ['de', ' '],
    ['en', '١٢'],
    ['en', ''],
  ])('%s rejects %j instead of guessing', (locale, input) => {
    expect(parseLocalizedDecimal(input, locale)).toEqual({ ok: false, error: 'not_a_decimal' });
  });

  it('keeps the range errors of canonical parsing', () => {
    expect(parseLocalizedDecimal('1,1234567', 'de')).toEqual({
      ok: false,
      error: 'too_many_fraction_digits',
    });
    expect(parseLocalizedDecimal('1234567890123', 'de')).toEqual({
      ok: false,
      error: 'too_many_integer_digits',
    });
  });

  it('reads the separator from Intl, not from a list', () => {
    expect(decimalSeparator('de')).toBe(',');
    expect(decimalSeparator('en')).toBe('.');
    expect(decimalSeparator('ar')).toBe('.');
  });
});

describe('formatExactDecimal', () => {
  it.each([
    ['en', '72.5', {}, '72.5'],
    ['de', '72.5', {}, '72,5'],
    ['de', '72', { minimumFractionDigits: 1 }, '72,0'],
    ['de', '0.123456', {}, '0,123456'],
    ['de', '-0.5', {}, '-0,5'],
    ['de', '-1234567.25', { grouping: true }, '-1.234.567,25'],
    ['en', '999999999999.999999', { grouping: true }, '999,999,999,999.999999'],
    ['de', '1234', { grouping: true }, '1.234'],
    ['pl', '1234', { grouping: true }, '1234'],
    ['de', '1234567', {}, '1234567'],
  ] as const)('%s formats %s (%j) as %s without rounding', (locale, value, options, expected) => {
    expect(formatExactDecimal(value, locale, options)).toBe(expected);
  });

  it('rejects non-canonical input', () => {
    expect(() => formatExactDecimal('1.50', 'en')).toThrow(TypeError);
  });
});

describe('formatFixedDecimal', () => {
  it.each([
    ['en', '121.0', {}, '121.0'],
    ['de', '121.0', {}, '121,0'],
    ['de', '-0.50', {}, '-0,50'],
    ['de', '12345678901234567890', { grouping: true }, '12.345.678.901.234.567.890'],
  ] as const)('%s keeps every digit of %s (%j): %s', (locale, value, options, expected) => {
    expect(formatFixedDecimal(value, locale, options)).toBe(expected);
  });

  it.each(['1,5', '.5', '1e3', ''])('rejects %j', (value) => {
    expect(() => formatFixedDecimal(value, 'en')).toThrow(TypeError);
  });
});

describe('formatter reuse', () => {
  afterEach(() => vi.restoreAllMocks());

  it('constructs Intl formatters once per locale and options', () => {
    const numberFormat = vi.spyOn(Intl, 'NumberFormat');
    const pluralRules = vi.spyOn(Intl, 'PluralRules');
    // A locale no other test in this file uses, so nothing is cached before the first round.
    const round = () => {
      formatFixedDecimal('-1234.50', 'fr-CH');
      formatFixedDecimal('1234.5', 'fr-CH', { grouping: true });
      formatExactDecimal('72.5', 'fr-CH', { minimumFractionDigits: 2 });
      parseLocalizedDecimal('72,5', 'fr-CH');
      decimalSeparator('fr-CH');
      decimalPluralCategory('1.5', 'fr-CH', 1);
    };
    round();
    const formats = numberFormat.mock.calls.length;
    const rules = pluralRules.mock.calls.length;
    expect(formats).toBeGreaterThan(0);
    expect(rules).toBe(1);
    round();
    round();
    expect(numberFormat.mock.calls.length).toBe(formats);
    expect(pluralRules.mock.calls.length).toBe(rules);
  });
});

describe('relocalizeDecimalInput', () => {
  it.each([
    ['72.5', 'en', 'de', '72,5'],
    ['72,50', 'de', 'en', '72.50'],
    [' -0.5 ', 'en', 'de', '-0,5'],
    ['\u22121.5', 'en', 'de', '\u22121,5'],
    ['72', 'en', 'de', '72'],
    ['72.5', 'en', 'en-GB', '72.5'],
  ] as const)('%j from %s to %s is %j', (input, from, to, expected) => {
    expect(relocalizeDecimalInput(input, from, to)).toBe(expected);
    if (from !== to && expected !== input) {
      expect(parseLocalizedDecimal(expected, to)).toEqual(parseLocalizedDecimal(input, from));
    }
  });

  it.each([
    ['1,234', 'en', 'de'],
    ['abc', 'en', 'de'],
    ['72,5', 'en', 'de'],
    ['', 'en', 'de'],
  ] as const)('leaves %j unchanged when it is not a decimal in %s', (input, from, to) => {
    expect(relocalizeDecimalInput(input, from, to)).toBe(input);
  });
});

describe('durationParts', () => {
  it('splits exact seconds', () => {
    expect(durationParts('27005')).toEqual({ hours: 7n, minutes: 30n, seconds: 5n });
    expect(() => durationParts(-1)).toThrow(TypeError);
  });
});

describe('decimalPluralCategory', () => {
  const counts = ['0', '1', '2', '5', '11', '21', '22', '25'];

  it('selects all four Russian categories for whole counts', () => {
    expect(counts.map((count) => decimalPluralCategory(count, 'ru', 0))).toEqual([
      'many',
      'one',
      'few',
      'many',
      'many',
      'one',
      'few',
      'many',
    ]);
  });

  it('follows Polish, where 21 is many and 22 few', () => {
    expect(counts.map((count) => decimalPluralCategory(count, 'pl', 0))).toEqual([
      'many',
      'one',
      'few',
      'many',
      'many',
      'many',
      'few',
      'many',
    ]);
  });

  it('treats visible fraction digits as CLDR does', () => {
    expect(decimalPluralCategory('1', 'en', 0)).toBe('one');
    expect(decimalPluralCategory('1', 'en', 1)).toBe('other');
    expect(decimalPluralCategory('1.5', 'ru', 1)).toBe('other');
    expect(decimalPluralCategory('0.5', 'pl', 1)).toBe('other');
    expect(decimalPluralCategory('1.5', 'fr', 1)).toBe('one');
    expect(() => decimalPluralCategory('1.25', 'en', 1)).toThrow(RangeError);
  });

  it('stays exact beyond safe integers', () => {
    expect(decimalPluralCategory('999999999121', 'ru', 0)).toBe('one');
    expect(decimalPluralCategory('999999999122', 'ru', 0)).toBe('few');
    expect(decimalPluralCategory('2000000', 'fr', 0)).toBe('many');
    expect(decimalPluralCategory('2000001', 'fr', 0)).toBe('other');
  });
});
