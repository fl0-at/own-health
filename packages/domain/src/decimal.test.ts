import { describe, expect, it } from 'vitest';

import {
  compareDecimal,
  isCanonicalDecimal,
  isOutsideInputBounds,
  parseDecimal,
  type DecimalString,
} from './decimal';
import { INVALID_DECIMAL_FIXTURES, VALID_DECIMAL_FIXTURES } from './fixtures';

function mustParse(input: string): DecimalString {
  const result = parseDecimal(input);
  if (!result.ok) {
    throw new Error(`expected ${input} to parse`);
  }
  return result.value;
}

describe('parseDecimal', () => {
  it.each(VALID_DECIMAL_FIXTURES)('normalises $input to $canonical', ({ input, canonical }) => {
    expect(parseDecimal(input)).toEqual({ ok: true, value: canonical });
    expect(isCanonicalDecimal(canonical)).toBe(true);
  });

  it.each(INVALID_DECIMAL_FIXTURES)('rejects %j without rounding or clamping', (input) => {
    expect(parseDecimal(input).ok).toBe(false);
    expect(isCanonicalDecimal(input)).toBe(false);
  });

  it('reports why a value does not fit numeric(18, 6)', () => {
    expect(parseDecimal('1000000000000')).toEqual({ ok: false, error: 'too_many_integer_digits' });
    expect(parseDecimal('0.0000001')).toEqual({ ok: false, error: 'too_many_fraction_digits' });
  });

  it('does not treat non-canonical spellings as canonical', () => {
    expect(isCanonicalDecimal('82.50')).toBe(false);
    expect(isCanonicalDecimal('-0')).toBe(false);
    expect(isCanonicalDecimal('007')).toBe(false);
  });
});

describe('compareDecimal', () => {
  it('compares exactly where binary floating point would not', () => {
    // 0.1 + 0.2 !== 0.3 in IEEE 754; decimal comparison must not have that problem.
    expect(compareDecimal(mustParse('0.3'), mustParse('0.30'))).toBe(0);
    expect(compareDecimal(mustParse('0.1'), mustParse('0.100001'))).toBeLessThan(0);
  });

  describe('isOutsideInputBounds', () => {
    it('compares exact signed decimal bounds without changing the value', () => {
      expect(isOutsideInputBounds('-0.000001', '0', null)).toBe(true);
      expect(isOutsideInputBounds('999999999999.999999', null, '999999999999.999998')).toBe(true);
      expect(isOutsideInputBounds('0.300000', '0.3', '0.3')).toBe(false);
      expect(isOutsideInputBounds('0', null, null)).toBe(false);
    });

    it('rejects invalid values and bounds instead of silently accepting them', () => {
      expect(() => isOutsideInputBounds('NaN', null, null)).toThrow(TypeError);
      expect(() => isOutsideInputBounds('1', 'invalid', null)).toThrow(TypeError);
      expect(() => isOutsideInputBounds('1', '2', '1')).toThrow(RangeError);
    });
  });

  it('orders negative, zero and large values', () => {
    const sorted = ['10', '-1.5', '0', '999999999999.999999', '9.999999']
      .map(mustParse)
      .sort(compareDecimal);
    expect(sorted).toEqual(['-1.5', '0', '9.999999', '10', '999999999999.999999']);
  });
});
