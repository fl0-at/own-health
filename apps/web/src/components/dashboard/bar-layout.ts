import type { DashboardResponse } from '@ownhealth/contracts';
import {
  formatExactMean,
  listLocalDates,
  toChartNumberProjection,
  toLocalDate,
  type ExactMean,
} from '@ownhealth/domain';

/**
 * Pure geometry and grouping for the bar charts (docs/design-system.md, "Chart
 * conventions"). The x-axis is one slot per local calendar day of the range. A day's
 * readings stand side by side when they fit; otherwise each day becomes one bar of its
 * exact daily average. The Android app mirrors these functions.
 */
export const BAR_GEOMETRY = {
  /** Narrowest bar while the slot leaves room for it. */
  minWidth: 3,
  maxSingleWidth: 12,
  maxGroupedWidth: 8,
  /** Gap between the bars of one day, and the least space kept on each side of a day. */
  gap: 2,
  slotPadding: 2,
  singleRatio: 0.4,
  groupedRatio: 0.72,
} as const;

export type BarMode = 'individual' | 'daily';

export interface BarLayout {
  readonly mode: BarMode;
  /** Width of one day, in pixels. */
  readonly slot: number;
  readonly barWidth: number;
  readonly gap: number;
}

/** Whether `perDay` bars of the minimum width, their gaps and the day padding fit a slot. */
export function fitsIndividually(slot: number, perDay: number): boolean {
  const { minWidth, gap, slotPadding } = BAR_GEOMETRY;
  return perDay <= 1 || slot >= perDay * minWidth + (perDay - 1) * gap + 2 * slotPadding;
}

/** A bar never fills its whole slot: at least 1 px stays between neighbouring days. */
function withinSlot(width: number, slot: number): number {
  return Math.max(1, Math.min(width, Math.floor(slot) - 1));
}

/**
 * Chooses individual or daily bars and their width for a plot `plotWidth` pixels wide
 * over `dayCount` days, where the busiest day has `maxPerDay` readings.
 */
export function barLayout(plotWidth: number, dayCount: number, maxPerDay: number): BarLayout {
  if (!Number.isInteger(dayCount) || dayCount < 1) {
    throw new RangeError('dayCount must be a positive integer');
  }
  const { minWidth, maxSingleWidth, maxGroupedWidth, gap, singleRatio, groupedRatio } =
    BAR_GEOMETRY;
  const slot = Math.max(0, plotWidth) / dayCount;
  const clamp = (value: number, max: number) => Math.min(max, Math.max(minWidth, value));
  if (maxPerDay > 1 && fitsIndividually(slot, maxPerDay)) {
    const width = Math.floor((slot * groupedRatio - (maxPerDay - 1) * gap) / maxPerDay);
    return { mode: 'individual', slot, barWidth: clamp(width, maxGroupedWidth), gap };
  }
  return {
    mode: maxPerDay > 1 ? 'daily' : 'individual',
    slot,
    barWidth: withinSlot(clamp(Math.round(slot * singleRatio), maxSingleWidth), slot),
    gap,
  };
}

/** Left edge of bar `index` of `count` in day `dayIndex`; a day's bars are centred in its slot. */
export function barLeft(layout: BarLayout, dayIndex: number, index: number, count: number): number {
  const group = count * layout.barWidth + (count - 1) * layout.gap;
  return (
    dayIndex * layout.slot + (layout.slot - group) / 2 + index * (layout.barWidth + layout.gap)
  );
}

/** A lone or stacked value tick spans this much of its day slot, within these bounds. */
export const TICK_WIDTH = { min: 4, max: 12, slotRatio: 0.7 } as const;

/** Where one mark sits: its day, and its position among the marks of that day. */
export interface DaySlot {
  readonly dayIndex: number;
  readonly index: number;
  readonly count: number;
}

/** Day index of each local date of a range, for placing values on the day slots. */
export function dayIndexer(
  range: Pick<DashboardResponse, 'fromDate' | 'throughDate'>,
): (localDate: string) => number | undefined {
  const indexOf = new Map(
    listLocalDates(range.fromDate, range.throughDate).map((date, index) => [date, index]),
  );
  return (localDate) => indexOf.get(localDate);
}

/**
 * Places value ticks (pulse, numeric) on the day slots: a day's values stand side by side,
 * in the given order, when they fit, otherwise one above the other at the day's centre.
 * Ticks never hide each other the way bars would, so nothing is averaged. Items whose
 * day is outside the range are left out.
 */
export function placeTicks<T>(
  items: readonly T[],
  dayIndexOf: (item: T) => number | undefined,
  plotWidth: number,
  dayCount: number,
): {
  readonly layout: BarLayout;
  readonly stacked: boolean;
  /** Ticks beside each other are bar-wide; a lone or stacked tick may fill more of its slot. */
  readonly tickWidth: number;
  readonly marks: (T & DaySlot)[];
} {
  const days = items.flatMap((item) => {
    const dayIndex = dayIndexOf(item);
    return dayIndex === undefined ? [] : [{ item, dayIndex }];
  });
  const perDay = new Map<number, number>();
  for (const { dayIndex } of days) perDay.set(dayIndex, (perDay.get(dayIndex) ?? 0) + 1);
  const busiest = Math.max(0, ...perDay.values());
  const layout = barLayout(plotWidth, dayCount, busiest);
  const stacked = layout.mode === 'daily';
  const seen = new Map<number, number>();
  const marks = days.map(({ item, dayIndex }) => {
    const index = seen.get(dayIndex) ?? 0;
    seen.set(dayIndex, index + 1);
    return stacked
      ? { ...item, dayIndex, index: 0, count: 1 }
      : { ...item, dayIndex, index, count: perDay.get(dayIndex) ?? 1 };
  });
  const sideBySide = layout.mode === 'individual' && busiest > 1;
  const tickWidth = sideBySide
    ? layout.barWidth
    : Math.min(
        TICK_WIDTH.max,
        Math.max(TICK_WIDTH.min, Math.round(layout.slot * TICK_WIDTH.slotRatio)),
      );
  return { layout, stacked, tickWidth, marks };
}

type RawPoint = Extract<DashboardResponse['chart']['points'][number], { kind: 'reading' }>;

export interface ReadingDay {
  readonly localDate: string;
  readonly dayIndex: number;
  /** The day's readings, oldest first. */
  readonly readings: readonly RawPoint[];
}

/** Every day of the range in order, with its readings; days without readings stay empty. */
export function readingsByDay(
  points: readonly RawPoint[],
  range: Pick<DashboardResponse, 'fromDate' | 'throughDate' | 'timeZone'>,
): ReadingDay[] {
  const dates = listLocalDates(range.fromDate, range.throughDate);
  const byDate = new Map<string, RawPoint[]>(dates.map((date) => [date, []]));
  for (const point of points) {
    byDate.get(toLocalDate(point.occurredAt, range.timeZone))?.push(point);
  }
  return dates.map((localDate, dayIndex) => ({
    localDate,
    dayIndex,
    readings: [...(byDate.get(localDate) ?? [])].sort(
      (a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt),
    ),
  }));
}

export interface ExactDailyMeans {
  readonly systolicMean: ExactMean;
  readonly diastolicMean: ExactMean;
  readonly pulseMean: ExactMean | null;
  readonly readingCount: number;
}

/**
 * The exact daily means of a day's readings, as integer sums and counts like the
 * server's daily mode: pulse averages only the readings that have one.
 */
export function exactDailyMeans(readings: readonly RawPoint[]): ExactDailyMeans | null {
  if (readings.length === 0) {
    return null;
  }
  const sum = (values: readonly number[]) =>
    values.reduce((total, value) => total + BigInt(value), 0n).toString();
  const pulses = readings.flatMap((reading) =>
    reading.pulseBpm === null ? [] : [reading.pulseBpm],
  );
  return {
    systolicMean: { sum: sum(readings.map((r) => r.systolicMmhg)), sampleCount: readings.length },
    diastolicMean: {
      sum: sum(readings.map((r) => r.diastolicMmhg)),
      sampleCount: readings.length,
    },
    pulseMean: pulses.length === 0 ? null : { sum: sum(pulses), sampleCount: pulses.length },
    readingCount: readings.length,
  };
}

/** One drawn blood-pressure bar: a reading, or one day's exact average. */
export interface PressureBar {
  /** Reading id, or the local date of a day's average. */
  readonly key: string;
  readonly localDate: string;
  readonly dayIndex: number;
  /** Position among the bars of its day, and how many bars the day has. */
  readonly index: number;
  readonly count: number;
  /** The reading's instant; null for a day's average. */
  readonly occurredAt: string | null;
  /** Chart coordinates only; text is in `text`. */
  readonly systolic: number;
  readonly diastolic: number;
  /** Exact display text: stored integers, or canonical means with one decimal. */
  readonly text: {
    readonly systolic: string;
    readonly diastolic: string;
    readonly pulse: string | null;
  };
  readonly readingCount: number;
}

export interface PressureBars {
  /** What each bar is: one reading, or one day's average. */
  readonly shows: 'readings' | 'days';
  readonly layout: BarLayout;
  readonly bars: readonly PressureBar[];
}

function dayBar(
  localDate: string,
  dayIndex: number,
  means: Pick<ExactDailyMeans, 'systolicMean' | 'diastolicMean' | 'pulseMean'>,
): PressureBar {
  return {
    key: localDate,
    localDate,
    dayIndex,
    index: 0,
    count: 1,
    occurredAt: null,
    systolic: toChartNumberProjection(means.systolicMean),
    diastolic: toChartNumberProjection(means.diastolicMean),
    text: {
      systolic: formatExactMean(means.systolicMean) ?? '',
      diastolic: formatExactMean(means.diastolicMean) ?? '',
      pulse: formatExactMean(means.pulseMean),
    },
    readingCount: means.systolicMean.sampleCount,
  };
}

/**
 * The bars for a dashboard at a plot width: individual readings when the busiest day's
 * readings fit side by side, otherwise one bar per day of its exact average. A response
 * that is already daily (over 1,000 readings) always draws days. Days without readings
 * get no bar.
 */
export function pressureBars(dashboard: DashboardResponse, plotWidth: number): PressureBars {
  const dates = listLocalDates(dashboard.fromDate, dashboard.throughDate);
  const raw = dashboard.chart.points.flatMap((point) => (point.kind === 'reading' ? [point] : []));
  if (dashboard.chart.mode === 'daily_average') {
    const indexOf = new Map(dates.map((date, index) => [date, index]));
    const bars = dashboard.chart.points.flatMap((point) => {
      const dayIndex = point.kind === 'daily_average' ? indexOf.get(point.localDate) : undefined;
      return point.kind === 'daily_average' && dayIndex !== undefined
        ? [dayBar(point.localDate, dayIndex, point)]
        : [];
    });
    return { shows: 'days', layout: barLayout(plotWidth, dates.length, 1), bars };
  }
  const days = readingsByDay(raw, dashboard);
  const busiest = Math.max(0, ...days.map((day) => day.readings.length));
  const layout = barLayout(plotWidth, days.length, busiest);
  if (layout.mode === 'daily') {
    return {
      shows: 'days',
      layout,
      bars: days.flatMap((day) => {
        const means = exactDailyMeans(day.readings);
        return means ? [dayBar(day.localDate, day.dayIndex, means)] : [];
      }),
    };
  }
  return {
    shows: 'readings',
    layout,
    bars: days.flatMap((day) =>
      day.readings.map((reading, index) => ({
        key: reading.id,
        localDate: day.localDate,
        dayIndex: day.dayIndex,
        index,
        count: day.readings.length,
        occurredAt: reading.occurredAt,
        systolic: reading.systolicMmhg,
        diastolic: reading.diastolicMmhg,
        text: {
          systolic: String(reading.systolicMmhg),
          diastolic: String(reading.diastolicMmhg),
          pulse: reading.pulseBpm === null ? null : String(reading.pulseBpm),
        },
        readingCount: 1,
      })),
    ),
  };
}
