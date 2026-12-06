import type { DashboardResponse } from '@ownhealth/contracts';
import {
  formatExactMean,
  getLocalDateRange,
  getLocalDateTickInstants,
  listLocalDates,
  toChartNumberProjection,
  toLocalDate,
  type ExactMean,
} from '@ownhealth/domain';

/**
 * Pure derivations of a dashboard response for the KPI cards, sparklines and
 * charts. Nothing here averages readings: means come from the server as exact
 * sums and counts. `toChartNumberProjection` is used for chart coordinates
 * only; every number shown as text goes through `formatExactMean` or is an
 * integer reading.
 */

export interface ChartDatum {
  /** Measurement instant (raw) or local-day start (daily), in epoch milliseconds. */
  readonly x: number;
  readonly systolic: number;
  readonly diastolic: number;
  readonly pulse: number | null;
  /** Exact text of each value, for tooltips; coordinates above are projections. */
  readonly text: {
    readonly systolic: string;
    readonly diastolic: string;
    readonly pulse: string | null;
  };
}

export interface ChartAxis {
  readonly domain: readonly [number, number];
  readonly ticks: readonly number[];
  readonly includeYear: boolean;
}

export interface DayCount {
  readonly localDate: string;
  readonly count: number;
}

export function chartDataFor(dashboard: DashboardResponse): ChartDatum[] {
  return dashboard.chart.points.map((point) => {
    if (point.kind === 'reading') {
      return {
        x: Date.parse(point.occurredAt),
        systolic: point.systolicMmhg,
        diastolic: point.diastolicMmhg,
        pulse: point.pulseBpm,
        text: {
          systolic: String(point.systolicMmhg),
          diastolic: String(point.diastolicMmhg),
          pulse: point.pulseBpm === null ? null : String(point.pulseBpm),
        },
      };
    }
    const dayStart = getLocalDateRange(
      point.localDate,
      point.localDate,
      dashboard.timeZone,
    ).startInclusive;
    return {
      x: Date.parse(dayStart),
      systolic: toChartNumberProjection(point.systolicMean),
      diastolic: toChartNumberProjection(point.diastolicMean),
      pulse: point.pulseMean === null ? null : toChartNumberProjection(point.pulseMean),
      text: {
        systolic: formatExactMean(point.systolicMean) ?? '',
        diastolic: formatExactMean(point.diastolicMean) ?? '',
        pulse: formatExactMean(point.pulseMean),
      },
    };
  });
}

/** The horizontal axis always spans the whole selected range, whatever the data. */
export function chartAxisFor(
  dashboard: Pick<DashboardResponse, 'fromDate' | 'throughDate' | 'timeZone'>,
): ChartAxis {
  const range = getLocalDateRange(dashboard.fromDate, dashboard.throughDate, dashboard.timeZone);
  return {
    domain: [Date.parse(range.startInclusive), Date.parse(range.endExclusive)],
    ticks: getLocalDateTickInstants(
      dashboard.fromDate,
      dashboard.throughDate,
      dashboard.timeZone,
    ).map(Date.parse),
    includeYear: dashboard.fromDate.slice(0, 4) !== dashboard.throughDate.slice(0, 4),
  };
}

/** Readings per local calendar date of the range, oldest first; days without readings count 0. */
export function readingsPerDay(dashboard: DashboardResponse): DayCount[] {
  const counts = new Map<string, number>();
  for (const point of dashboard.chart.points) {
    if (point.kind === 'reading') {
      const day = toLocalDate(point.occurredAt, dashboard.timeZone);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    } else {
      counts.set(point.localDate, point.systolicMean.sampleCount);
    }
  }
  return listLocalDates(dashboard.fromDate, dashboard.throughDate).map((localDate) => ({
    localDate,
    count: counts.get(localDate) ?? 0,
  }));
}

export interface ValueAxis {
  readonly domain: [number, number];
  readonly ticks: readonly number[];
}

const VALUE_STEPS = [5, 10, 20, 25, 50, 100] as const;
const MAX_VALUE_INTERVALS = 6;

/**
 * A padded vertical axis on round steps (5, 10, 20, 25, 50 or 100) with at
 * most six intervals. A single value (or identical values) still gets a
 * readable band around it instead of a zero-height axis.
 */
export function valueAxis(values: readonly number[]): ValueAxis {
  const min = values.length === 0 ? 0 : Math.min(...values);
  const max = values.length === 0 ? 10 : Math.max(...values);
  const padding = values.length === 0 ? 0 : Math.max(5, (max - min) * 0.1);
  let low = 0;
  let high = 0;
  let step = 100;
  for (const candidate of VALUE_STEPS) {
    step = candidate;
    low = Math.max(0, Math.floor((min - padding) / step) * step);
    high = Math.ceil((max + padding) / step) * step;
    if ((high - low) / step <= MAX_VALUE_INTERVALS) {
      break;
    }
  }
  const ticks: number[] = [];
  for (let tick = low; tick <= high; tick += step) {
    ticks.push(tick);
  }
  return { domain: [low, high], ticks };
}

/** Mean reference lines only make sense for two or more samples. */
export function meanLineValue(mean: ExactMean | null): number | null {
  return mean !== null && mean.sampleCount >= 2 ? toChartNumberProjection(mean) : null;
}

export type SeriesKey = 'systolic' | 'diastolic' | 'pulse';

/**
 * The lowest and highest plotted value of a series, formatted exactly: raw
 * readings are integers, daily values are exact means.
 */
export function seriesExtremes(
  dashboard: DashboardResponse,
  key: SeriesKey,
): { readonly lowest: string; readonly highest: string } | null {
  let lowest: { value: number; text: string } | null = null;
  let highest: { value: number; text: string } | null = null;
  for (const point of dashboard.chart.points) {
    let value: number | null;
    let text: string | null;
    if (point.kind === 'reading') {
      value =
        key === 'systolic'
          ? point.systolicMmhg
          : key === 'diastolic'
            ? point.diastolicMmhg
            : point.pulseBpm;
      text = value === null ? null : String(value);
    } else {
      const mean =
        key === 'systolic'
          ? point.systolicMean
          : key === 'diastolic'
            ? point.diastolicMean
            : point.pulseMean;
      value = mean === null ? null : toChartNumberProjection(mean);
      text = formatExactMean(mean);
    }
    if (value === null || text === null) {
      continue;
    }
    if (lowest === null || value < lowest.value) {
      lowest = { value, text };
    }
    if (highest === null || value > highest.value) {
      highest = { value, text };
    }
  }
  return lowest && highest ? { lowest: lowest.text, highest: highest.text } : null;
}
