export interface ExactMean {
  readonly sum: string;
  readonly sampleCount: number;
}

/**
 * Formats an integer sum/count mean with explicit half-up display rounding.
 * The stored inputs and arithmetic remain exact; only the returned display
 * string is rounded.
 */
export function formatExactMean(
  mean: ExactMean | null,
  decimalPlaces = 1,
  sourceDecimalPlaces = 0,
): string | null {
  if (!mean || mean.sampleCount < 1 || !Number.isInteger(mean.sampleCount)) {
    return null;
  }
  if (!Number.isInteger(decimalPlaces) || decimalPlaces < 0 || decimalPlaces > 6) {
    throw new RangeError('decimalPlaces must be an integer from 0 to 6');
  }
  if (
    !Number.isInteger(sourceDecimalPlaces) ||
    sourceDecimalPlaces < 0 ||
    sourceDecimalPlaces > 6
  ) {
    throw new RangeError('sourceDecimalPlaces must be an integer from 0 to 6');
  }
  if (!/^-?\d+$/.test(mean.sum)) {
    throw new TypeError('sum must be an integer string');
  }

  const sum = BigInt(mean.sum);
  const count = BigInt(mean.sampleCount) * 10n ** BigInt(sourceDecimalPlaces);
  const scale = 10n ** BigInt(decimalPlaces);
  const absolute = sum < 0n ? -sum : sum;
  let rounded = (absolute * scale) / count;
  const remainder = (absolute * scale) % count;
  if (remainder * 2n >= count) {
    rounded += 1n;
  }
  if (sum < 0n) {
    rounded = -rounded;
  }

  const sign = rounded < 0n ? '-' : '';
  const digits = (rounded < 0n ? -rounded : rounded).toString().padStart(decimalPlaces + 1, '0');
  if (decimalPlaces === 0) {
    return `${sign}${digits}`;
  }
  return `${sign}${digits.slice(0, -decimalPlaces)}.${digits.slice(-decimalPlaces)}`;
}

/** Number conversion reserved for chart coordinates, never summaries or persistence. */
export function toChartNumberProjection(mean: ExactMean): number {
  return Number(mean.sum) / mean.sampleCount;
}
