/**
 * Exact decimal handling for measurements.
 *
 * Measurements are never converted to JavaScript floating-point numbers. On the
 * wire, in exports and in mobile SQLite they are canonical decimal strings; in
 * PostgreSQL they are `numeric(18, 6)`. All arithmetic here uses scaled BigInt.
 *
 * Canonical form: optional leading "-", integer part without leading zeros,
 * optional fraction without trailing zeros, no exponent, no "+", and no "-0".
 */

/** Total digits and fractional digits of the PostgreSQL column `numeric(18, 6)`. */
export const DECIMAL_PRECISION = 18;
export const DECIMAL_SCALE = 6;
export const DECIMAL_MAX_INTEGER_DIGITS = DECIMAL_PRECISION - DECIMAL_SCALE;

declare const decimalBrand: unique symbol;
export type DecimalString = string & { readonly [decimalBrand]: true };

export type DecimalParseError =
  'not_a_decimal' | 'too_many_integer_digits' | 'too_many_fraction_digits';

export type DecimalParseResult =
  | { readonly ok: true; readonly value: DecimalString }
  | { readonly ok: false; readonly error: DecimalParseError };

const PLAIN_DECIMAL = /^(-?)(\d+)(?:\.(\d+))?$/;
const CANONICAL_DECIMAL = /^-?(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/;

/**
 * Parses plain decimal notation into canonical form without changing the value.
 * Rejects exponents, whitespace, thousands separators, NaN and Infinity, and
 * values that do not fit `numeric(18, 6)`. Never rounds or clamps.
 */
export function parseDecimal(input: string): DecimalParseResult {
  const match = PLAIN_DECIMAL.exec(input);
  if (!match) {
    return { ok: false, error: 'not_a_decimal' };
  }
  const sign = match[1] ?? '';
  const integerDigits = (match[2] ?? '').replace(/^0+(?=\d)/, '');
  const fractionDigits = (match[3] ?? '').replace(/0+$/, '');

  if (integerDigits.length > DECIMAL_MAX_INTEGER_DIGITS) {
    return { ok: false, error: 'too_many_integer_digits' };
  }
  if (fractionDigits.length > DECIMAL_SCALE) {
    return { ok: false, error: 'too_many_fraction_digits' };
  }

  const isZero = integerDigits === '0' && fractionDigits === '';
  const canonical =
    (isZero ? '' : sign) + integerDigits + (fractionDigits === '' ? '' : `.${fractionDigits}`);
  return { ok: true, value: canonical as DecimalString };
}

export function isCanonicalDecimal(input: string): input is DecimalString {
  if (!CANONICAL_DECIMAL.test(input) || input === '-0') {
    return false;
  }
  const result = parseDecimal(input);
  return result.ok && result.value === input;
}

function toScaledBigInt(value: DecimalString): bigint {
  const negative = value.startsWith('-');
  const [integerPart = '0', fractionPart = ''] = (negative ? value.slice(1) : value).split('.');
  const scaled = BigInt(integerPart + fractionPart.padEnd(DECIMAL_SCALE, '0'));
  return negative ? -scaled : scaled;
}

/** Returns a negative number, zero or a positive number, like `Array.prototype.sort` comparators. */
export function compareDecimal(a: DecimalString, b: DecimalString): number {
  const left = toScaledBigInt(a);
  const right = toScaledBigInt(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Whether a validated measurement lies outside its configured, non-clinical bounds. */
export function isOutsideInputBounds(
  input: string,
  minimum: string | null,
  maximum: string | null,
): boolean {
  const value = parseDecimal(input);
  if (!value.ok) throw new TypeError('Invalid measurement value.');
  const min = minimum === null ? null : parseDecimal(minimum);
  const max = maximum === null ? null : parseDecimal(maximum);
  if ((min !== null && !min.ok) || (max !== null && !max.ok)) {
    throw new TypeError('Invalid tracker bound.');
  }
  if (
    min !== null &&
    min.ok &&
    max !== null &&
    max.ok &&
    compareDecimal(min.value, max.value) > 0
  ) {
    throw new RangeError('Tracker minimum exceeds maximum.');
  }
  return (
    (min !== null && min.ok && compareDecimal(value.value, min.value) < 0) ||
    (max !== null && max.ok && compareDecimal(value.value, max.value) > 0)
  );
}
