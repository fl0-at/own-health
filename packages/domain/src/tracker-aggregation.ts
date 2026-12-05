import { assertTrackerValues, type TrackerValues } from './tracker-values';
import type { TrackerKind } from './trackers';
import { isSupportedTimeZone, LocalTimeError, toLocalDate } from './time';

type ValueFor<K extends TrackerKind> = Extract<TrackerValues, { kind: K }>;

export type TrackerSummary =
  | {
      readonly kind: 'blood_pressure';
      readonly count: number;
      readonly latest: ValueFor<'blood_pressure'> | null;
      readonly systolicMean: ExactDecimalMean | null;
      readonly diastolicMean: ExactDecimalMean | null;
      readonly pulseMean: ExactDecimalMean | null;
    }
  | {
      readonly kind: 'numeric';
      readonly count: number;
      readonly latest: ValueFor<'numeric'> | null;
      readonly mean: ExactDecimalMean | null;
      readonly minimum: string | null;
      readonly maximum: string | null;
    }
  | {
      readonly kind: 'count' | 'duration';
      readonly count: number;
      readonly total: string;
    };

export interface ExactDecimalMean {
  readonly sum: string;
  readonly sampleCount: number;
}

function scaled(value: string): bigint {
  const negative = value.startsWith('-');
  const [whole = '0', fraction = ''] = (negative ? value.slice(1) : value).split('.');
  const result = BigInt(`${whole}${fraction.padEnd(6, '0')}`);
  return negative ? -result : result;
}

function unscaled(value: bigint): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value).toString().padStart(7, '0');
  const fraction = digits.slice(-6).replace(/0+$/, '');
  return `${negative ? '-' : ''}${digits.slice(0, -6)}${fraction ? `.${fraction}` : ''}`;
}

function mean(sum: bigint, sampleCount: number): ExactDecimalMean | null {
  return sampleCount === 0 ? null : { sum: sum.toString(), sampleCount };
}

/**
 * Aggregate observations ordered oldest first; the last observation is latest.
 * The caller supplies only observations in the chosen range or local day.
 */
export function aggregateTrackerValues(
  kind: TrackerKind,
  observations: readonly TrackerValues[],
): TrackerSummary {
  for (const observation of observations) assertTrackerValues(kind, observation);

  if (kind === 'blood_pressure') {
    let systolic = 0n;
    let diastolic = 0n;
    let pulse = 0n;
    let pulseCount = 0;
    let latest: ValueFor<'blood_pressure'> | null = null;
    for (const observation of observations) {
      if (observation.kind !== kind) throw new TypeError('Mismatched tracker values.');
      latest = observation;
      systolic += BigInt(observation.values.systolicMmhg);
      diastolic += BigInt(observation.values.diastolicMmhg);
      if (observation.values.pulseBpm !== null) {
        pulse += BigInt(observation.values.pulseBpm);
        pulseCount += 1;
      }
    }
    return {
      kind,
      count: observations.length,
      latest,
      systolicMean: mean(systolic, observations.length),
      diastolicMean: mean(diastolic, observations.length),
      pulseMean: mean(pulse, pulseCount),
    };
  }

  if (kind === 'numeric') {
    let sum = 0n;
    let minimum: bigint | null = null;
    let maximum: bigint | null = null;
    let latest: ValueFor<'numeric'> | null = null;
    for (const observation of observations) {
      if (observation.kind !== kind) throw new TypeError('Mismatched tracker values.');
      latest = observation;
      const value = scaled(observation.values.value);
      sum += value;
      minimum = minimum === null || value < minimum ? value : minimum;
      maximum = maximum === null || value > maximum ? value : maximum;
    }
    return {
      kind,
      count: observations.length,
      latest,
      mean: observations.length ? { sum: unscaled(sum), sampleCount: observations.length } : null,
      minimum: minimum === null ? null : unscaled(minimum),
      maximum: maximum === null ? null : unscaled(maximum),
    };
  }

  let total = 0n;
  for (const observation of observations) {
    if (observation.kind !== kind) throw new TypeError('Mismatched tracker values.');
    total += BigInt(
      observation.kind === 'count' ? observation.values.count : observation.values.seconds,
    );
  }
  return { kind, count: observations.length, total: total.toString() };
}

/** Group oldest-first observations into observed local days; missing days are not filled. */
export function aggregateTrackerDays(
  kind: TrackerKind,
  observations: readonly { readonly occurredAt: string; readonly data: TrackerValues }[],
  timeZone: string,
): readonly { readonly localDate: string; readonly summary: TrackerSummary }[] {
  if (!isSupportedTimeZone(timeZone)) throw new LocalTimeError('invalid_time_zone');
  const days = new Map<string, TrackerValues[]>();
  for (const observation of observations) {
    assertTrackerValues(kind, observation.data);
    const date = toLocalDate(observation.occurredAt, timeZone);
    const values = days.get(date);
    if (values) values.push(observation.data);
    else days.set(date, [observation.data]);
  }
  return [...days.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([localDate, values]) => ({
      localDate,
      summary: aggregateTrackerValues(kind, values),
    }));
}
