import { assertTrackerValues, type TrackerValues } from './tracker-values';
import type { TrackerKind } from './trackers';
import {
  getLocalDateRange,
  listLocalDates,
  isSupportedTimeZone,
  LocalTimeError,
  toLocalDate,
} from './time';
import { formatExactMean } from './aggregation';

export const TRACKER_RAW_POINT_LIMIT = 1000;

export function formatDurationSeconds(seconds: string | number): string {
  const text = String(seconds);
  if (!/^\d+$/.test(text) || (typeof seconds === 'number' && !Number.isSafeInteger(seconds))) {
    throw new TypeError('Duration must be exact nonnegative integer seconds.');
  }
  const total = BigInt(text);
  return `${total / 3600n} h ${(total % 3600n) / 60n} min${total % 60n ? ` ${total % 60n} s` : ''}`;
}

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

export interface TrackerStatistics {
  readonly count: number;
  readonly latest: TrackerValues | null;
  readonly total: string;
  readonly minimum: string | null;
  readonly maximum: string | null;
  readonly systolicSum: string;
  readonly diastolicSum: string;
  readonly pulseSum: string;
  readonly pulseCount: number;
}

/** Adapts exact database statistics using the same rules as in-memory observations. */
export function summarizeTrackerStatistics(
  kind: TrackerKind,
  stats: TrackerStatistics,
): TrackerSummary {
  if (
    !Number.isSafeInteger(stats.count) ||
    stats.count < 0 ||
    !Number.isSafeInteger(stats.pulseCount) ||
    stats.pulseCount < 0 ||
    stats.pulseCount > stats.count
  ) {
    throw new RangeError('Invalid aggregate sample count.');
  }
  if (stats.latest !== null) assertTrackerValues(kind, stats.latest);
  if (
    (kind === 'numeric' || kind === 'blood_pressure') &&
    (stats.latest === null) !== (stats.count === 0)
  ) {
    throw new TypeError('Latest observation does not match the sample count.');
  }
  if (kind === 'numeric') {
    if (stats.latest !== null && stats.latest.kind !== kind)
      throw new TypeError('Mismatched tracker values.');
    return {
      kind,
      count: stats.count,
      latest: stats.latest,
      mean: stats.count ? { sum: stats.total, sampleCount: stats.count } : null,
      minimum: stats.minimum,
      maximum: stats.maximum,
    };
  }
  if (kind === 'blood_pressure') {
    if (stats.latest !== null && stats.latest.kind !== kind)
      throw new TypeError('Mismatched tracker values.');
    return {
      kind,
      count: stats.count,
      latest: stats.latest,
      systolicMean: stats.count ? { sum: stats.systolicSum, sampleCount: stats.count } : null,
      diastolicMean: stats.count ? { sum: stats.diastolicSum, sampleCount: stats.count } : null,
      pulseMean: stats.pulseCount ? { sum: stats.pulseSum, sampleCount: stats.pulseCount } : null,
    };
  }
  return { kind, count: stats.count, total: stats.total };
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

export function formatExactDecimalMean(
  value: ExactDecimalMean | null,
  precision = 1,
): string | null {
  return value === null
    ? null
    : formatExactMean(
        {
          sum: scaled(value.sum).toString(),
          sampleCount: value.sampleCount,
        },
        precision,
        6,
      );
}

export interface TrackerObservation {
  readonly id: string;
  readonly occurredAt: string;
  readonly data: TrackerValues;
}

export type TrackerDailyPoint = {
  readonly localDate: string;
  readonly observed: boolean;
  readonly sampleCount: number;
  readonly summary: TrackerSummary | null;
};

export function fillTrackerDays(
  fromDate: string,
  throughDate: string,
  days: readonly { readonly localDate: string; readonly summary: TrackerSummary }[],
): TrackerDailyPoint[] {
  const observed = new Map(days.map((day) => [day.localDate, day.summary]));
  return listLocalDates(fromDate, throughDate).map((localDate) => {
    const summary = observed.get(localDate) ?? null;
    return { localDate, observed: summary !== null, sampleCount: summary?.count ?? 0, summary };
  });
}

export function aggregateTrackerRange(
  kind: TrackerKind,
  observations: readonly TrackerObservation[],
  query: { readonly fromDate: string; readonly throughDate: string; readonly timeZone: string },
) {
  const range = getLocalDateRange(query.fromDate, query.throughDate, query.timeZone);
  for (const observation of observations) {
    assertTrackerValues(kind, observation.data);
    if (!Number.isFinite(Date.parse(observation.occurredAt)))
      throw new TypeError('Invalid observation instant.');
  }
  const selected = observations
    .filter(
      (row) =>
        Date.parse(row.occurredAt) >= Date.parse(range.startInclusive) &&
        Date.parse(row.occurredAt) < Date.parse(range.endExclusive),
    )
    .sort(
      (a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt) || a.id.localeCompare(b.id),
    );
  const summary = aggregateTrackerValues(
    kind,
    selected.map((row) => row.data),
  );
  const chart =
    kind === 'numeric' && selected.length <= TRACKER_RAW_POINT_LIMIT
      ? { mode: 'raw' as const, points: selected }
      : {
          mode: 'daily' as const,
          points: fillTrackerDays(
            query.fromDate,
            query.throughDate,
            aggregateTrackerDays(kind, selected, query.timeZone),
          ),
        };
  return { summary, chart };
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
    return summarizeTrackerStatistics(kind, {
      count: observations.length,
      latest,
      systolicSum: systolic.toString(),
      diastolicSum: diastolic.toString(),
      pulseSum: pulse.toString(),
      pulseCount,
      total: '0',
      minimum: null,
      maximum: null,
    });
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
    return summarizeTrackerStatistics(kind, {
      count: observations.length,
      latest,
      total: unscaled(sum),
      minimum: minimum === null ? null : unscaled(minimum),
      maximum: maximum === null ? null : unscaled(maximum),
      systolicSum: '0',
      diastolicSum: '0',
      pulseSum: '0',
      pulseCount: 0,
    });
  }

  let total = 0n;
  for (const observation of observations) {
    if (observation.kind !== kind) throw new TypeError('Mismatched tracker values.');
    total += BigInt(
      observation.kind === 'count' ? observation.values.count : observation.values.seconds,
    );
  }
  return summarizeTrackerStatistics(kind, {
    count: observations.length,
    total: total.toString(),
    latest: null,
    minimum: null,
    maximum: null,
    systolicSum: '0',
    diastolicSum: '0',
    pulseSum: '0',
    pulseCount: 0,
  });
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
