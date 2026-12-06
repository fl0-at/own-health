import { parseDecimal } from './decimal';
import type { ExactDecimalMean } from './tracker-aggregation';

export type WeightUnit = 'kg' | 'lb';
export type HeightUnit = 'cm' | 'ft_in';

export interface DisplayUnits {
  weightUnit: WeightUnit;
  heightUnit: HeightUnit;
}

const METRIC_UNITS: DisplayUnits = { weightUnit: 'kg', heightUnit: 'cm' };

/** Metric unless {@link inferRegionalUnits} finds an explicit US, LR or MM region. */
export function inferDefaultUnits(languages: readonly string[]): DisplayUnits {
  return inferRegionalUnits(languages) ?? { ...METRIC_UNITS };
}

/**
 * Units for the first valid language tag with an explicit region subtag, or null
 * when no tag has one. Bare languages are never maximized to a likely region.
 */
export function inferRegionalUnits(languages: readonly string[]): DisplayUnits | null {
  for (const language of languages) {
    let region: string | undefined;
    try {
      region = new Intl.Locale(language).region;
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      continue;
    }
    if (region) {
      return ['US', 'LR', 'MM'].includes(region)
        ? { weightUnit: 'lb', heightUnit: 'ft_in' }
        : { ...METRIC_UNITS };
    }
  }
  return null;
}

function scaled(value: string): bigint {
  const parsed = parseDecimal(value);
  if (!parsed.ok) throw new TypeError('Invalid decimal.');
  const negative = parsed.value.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? parsed.value.slice(1) : parsed.value).split('.');
  const result = BigInt(whole + fraction.padEnd(6, '0'));
  return negative ? -result : result;
}

function roundHalfEven(numerator: bigint, denominator: bigint): bigint {
  const sign = numerator < 0n ? -1n : 1n;
  const absolute = numerator * sign;
  const quotient = absolute / denominator;
  const remainder = absolute % denominator;
  const rounded =
    remainder * 2n > denominator || (remainder * 2n === denominator && quotient % 2n === 1n)
      ? quotient + 1n
      : quotient;
  return rounded * sign;
}

function oneDecimal(tenths: bigint): string {
  const sign = tenths < 0n ? '-' : '';
  const magnitude = tenths < 0n ? -tenths : tenths;
  return `${sign}${magnitude / 10n}.${magnitude % 10n}`;
}

/** Converts kilograms to pounds for display; stored kilograms are unchanged. */
export function kilogramsToPounds(value: string): string {
  return oneDecimal(roundHalfEven(scaled(value) * 1000n, 45359237n));
}

/** Converts the rational kg mean before rounding, never a rounded kg intermediate. */
export function kilogramsMeanToPounds(mean: ExactDecimalMean): string {
  if (
    !Number.isSafeInteger(mean.sampleCount) ||
    mean.sampleCount < 1 ||
    !/^-?(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(mean.sum)
  ) {
    throw new TypeError('Invalid exact weight mean.');
  }
  const negative = mean.sum.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? mean.sum.slice(1) : mean.sum).split('.');
  const sum = BigInt(whole + fraction.padEnd(6, '0')) * (negative ? -1n : 1n);
  return oneDecimal(roundHalfEven(sum * 1000n, 45359237n * BigInt(mean.sampleCount)));
}

/** Converts centimetres to feet and one-decimal inches for display. */
export function centimetresToFeetInches(value: string): { feet: string; inches: string } {
  const cm = scaled(value);
  if (cm < 0n) throw new RangeError('Height cannot be negative.');
  const tenths = roundHalfEven(cm, 254000n);
  return { feet: String(tenths / 120n), inches: oneDecimal(tenths % 120n) };
}

/** Converts whole feet and one-decimal inches to exact centimetres. */
export function feetInchesToCentimetres(feet: string, inches: string): string {
  if (!/^(?:0|[1-9]\d*)$/.test(feet) || !/^(?:[0-9]|1[01])(?:\.\d)?$/.test(inches)) {
    throw new TypeError('Invalid feet or inches.');
  }
  const tenths = BigInt(feet) * 120n + scaled(inches) / 100000n;
  const thousandths = tenths * 254n;
  const whole = thousandths / 1000n;
  const fraction = String(thousandths % 1000n)
    .padStart(3, '0')
    .replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
}
