import { isCanonicalDecimal, parseDecimal, type DecimalParseResult } from './decimal';

/**
 * Locale-aware input and display of exact decimals. The API, the database and
 * exports stay canonical (`1234.5`); only what a person types or reads is
 * localised. Values never pass through a JavaScript number.
 */

const formats = new Map<string, Intl.NumberFormat>();
const separators = new Map<string, string>();
const pluralRules = new Map<string, Intl.PluralRules>();

/** One formatter per locale and grouping: constructing `Intl` objects is expensive. */
function latnFormat(locale: string, useGrouping: boolean): Intl.NumberFormat {
  const key = `${locale}\u0000${useGrouping}`;
  let format = formats.get(key);
  if (!format) {
    format = new Intl.NumberFormat(locale, {
      numberingSystem: 'latn',
      useGrouping: useGrouping ? 'auto' : false,
      maximumFractionDigits: 1,
    });
    formats.set(key, format);
  }
  return format;
}

/** The decimal separator of `locale` with Latin digits, for example "," for `de`. */
export function decimalSeparator(locale: string): string {
  let separator = separators.get(locale);
  if (separator === undefined) {
    separator =
      latnFormat(locale, false)
        .formatToParts(1.5)
        .find((part) => part.type === 'decimal')?.value ?? '.';
    separators.set(locale, separator);
  }
  return separator;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchLocalizedDecimal(input: string, locale: string) {
  const separator = escapeRegExp(decimalSeparator(locale));
  return new RegExp(`^([-\\u2212]?)(\\d+)(?:${separator}(\\d+))?$`).exec(input.trim());
}

/**
 * Strict locale input: ASCII digits, an optional leading "-" (or U+2212) and only the
 * decimal separator of `locale`; no thousands separators, no exponent and no spaces
 * inside the number. Leading and trailing whitespace is ignored. "1.5" in German is
 * rejected rather than guessed. Returns the canonical value unchanged in magnitude,
 * with the same errors as {@link parseDecimal}.
 */
export function parseLocalizedDecimal(input: string, locale: string): DecimalParseResult {
  const match = matchLocalizedDecimal(input, locale);
  if (!match) return { ok: false, error: 'not_a_decimal' };
  const [, sign = '', whole = '', fraction] = match;
  return parseDecimal(`${sign === '' ? '' : '-'}${whole}${fraction ? `.${fraction}` : ''}`);
}

/**
 * Rewrites typed decimal text from the format of `from` to that of `to` after a language
 * change, keeping every typed digit (including trailing zeros) and the sign. Text that is
 * not a decimal in `from` is returned unchanged; it is then read in `to`, the format the
 * UI now shows.
 */
export function relocalizeDecimalInput(input: string, from: string, to: string): string {
  if (decimalSeparator(from) === decimalSeparator(to)) return input;
  const match = matchLocalizedDecimal(input, from);
  if (!match) return input;
  const [, sign = '', whole = '', fraction] = match;
  return `${sign}${whole}${fraction === undefined ? '' : `${decimalSeparator(to)}${fraction}`}`;
}

export interface ExactDecimalFormatOptions {
  /** Group thousands with the locale's separator (display only, never in inputs). */
  readonly grouping?: boolean;
  /** Pads the fraction with zeros; never rounds. */
  readonly minimumFractionDigits?: number;
}

/**
 * Formats a canonical decimal string for `locale` without rounding: `Intl` formats the
 * integer part as a BigInt and supplies the sign and decimal separator; the fraction
 * digits are copied from the input.
 */
export function formatExactDecimal(
  value: string,
  locale: string,
  options: ExactDecimalFormatOptions = {},
): string {
  if (!isCanonicalDecimal(value)) throw new TypeError('Expected a canonical decimal string.');
  return formatDigits(value, locale, options);
}

/**
 * Formats fixed-point text such as a rounded mean ("121.0") or an integer total for
 * `locale`, keeping every digit, including trailing zeros and integers beyond the
 * storage range. Nothing is rounded.
 */
export function formatFixedDecimal(
  value: string,
  locale: string,
  options: Pick<ExactDecimalFormatOptions, 'grouping'> = {},
): string {
  if (!/^-?\d+(?:\.\d+)?$/.test(value)) throw new TypeError('Expected fixed-point decimal text.');
  return formatDigits(value, locale, options);
}

function formatDigits(value: string, locale: string, options: ExactDecimalFormatOptions): string {
  const negative = value.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const format = latnFormat(locale, options.grouping ?? false);
  const digits = fraction.padEnd(options.minimumFractionDigits ?? 0, '0');
  const magnitude =
    format.format(BigInt(whole)) + (digits ? `${decimalSeparator(locale)}${digits}` : '');
  if (!negative) return magnitude;
  return format
    .formatToParts(-1n)
    .map((part) => (part.type === 'integer' ? magnitude : part.value))
    .join('');
}

export interface DurationParts {
  readonly hours: bigint;
  readonly minutes: bigint;
  readonly seconds: bigint;
}

/** Splits exact nonnegative integer seconds; labels come from the message catalogue. */
export function durationParts(seconds: string | number): DurationParts {
  const text = String(seconds);
  if (!/^\d+$/.test(text) || (typeof seconds === 'number' && !Number.isSafeInteger(seconds))) {
    throw new TypeError('Duration must be exact nonnegative integer seconds.');
  }
  const total = BigInt(text);
  return { hours: total / 3600n, minutes: (total % 3600n) / 60n, seconds: total % 60n };
}

/**
 * The CLDR plural category of an exact decimal as displayed with `fractionDigits`
 * visible fraction digits ("1.0" is not "one" in English). Large integers are reduced
 * so `Intl.PluralRules` sees exact operands: CLDR rules only inspect the last six
 * integer digits and whether the value is at least a million.
 */
export function decimalPluralCategory(
  value: string,
  locale: string,
  fractionDigits: number,
): Intl.LDMLPluralRule {
  if (!isCanonicalDecimal(value)) throw new TypeError('Expected a canonical decimal string.');
  const negative = value.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? value.slice(1) : value).split('.');
  if (fraction.length > fractionDigits) throw new RangeError('Fraction digits would round.');
  const integer = BigInt(whole);
  const reduced = integer >= 1_000_000n ? 1_000_000n + (integer % 1_000_000n) : integer;
  const operand = `${reduced}${fraction ? `.${fraction}` : ''}`;
  const key = `${locale}\u0000${fractionDigits}`;
  let rules = pluralRules.get(key);
  if (!rules) {
    rules = new Intl.PluralRules(locale, {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    });
    pluralRules.set(key, rules);
  }
  return rules.select(Number(operand));
}
