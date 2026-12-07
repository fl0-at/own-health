import type { TrackerDetailResponse } from '@ownhealth/contracts';
import {
  formatExactDecimalMean,
  formatDurationSeconds,
  getLocalDateRange,
  kilogramsMeanToPounds,
  type WeightUnit,
} from '@ownhealth/domain';
import { displayWeight, displaysPounds, displayUnit } from '../settings/weight-display';

import { formatInstant, formatLocalDate } from '../format';

export type ScalarDetail = Extract<TrackerDetailResponse, { summary: unknown }>;
export type MissingDays = 'gap' | 'zero';

export interface ScalarDatum {
  readonly key: string;
  readonly x: number;
  readonly date: string;
  readonly value: number | null;
  readonly text: string;
  readonly exact: string | null;
  readonly samples: number;
  readonly observed: boolean;
  readonly storedKilograms?: true;
}

// Chart coordinates are approximate by design; exact values come from text, tooltips and the table.
export function scalarDataFor(detail: ScalarDetail, weightUnit: WeightUnit = 'kg'): ScalarDatum[] {
  const { tracker, chart } = detail;
  const pounds = displaysPounds(tracker, weightUnit);
  if (chart.mode === 'raw') {
    return chart.points.map((point) => ({
      key: point.id,
      x: Date.parse(point.occurredAt),
      date: formatInstant(point.occurredAt, detail.timeZone),
      value: Number(displayWeight(point.data.values.value, tracker, weightUnit)),
      text: displayWeight(point.data.values.value, tracker, weightUnit),
      exact: point.data.values.value,
      samples: 1,
      observed: true,
      ...(pounds ? { storedKilograms: true as const } : {}),
    }));
  }
  return chart.points.map((point) => {
    const summary = point.summary;
    const mean = summary?.kind === 'numeric' ? summary.mean : null;
    const exact = mean
      ? `${mean.sum} / ${String(mean.sampleCount)}`
      : summary && 'total' in summary
        ? summary.total
        : null;
    const text = mean
      ? pounds
        ? kilogramsMeanToPounds(mean)
        : formatExactDecimalMean(mean, tracker.displayPrecision ?? 1)!
      : summary && 'total' in summary
        ? summary.kind === 'duration'
          ? formatDurationSeconds(summary.total)
          : summary.total
        : 'No entries';
    return {
      key: point.localDate,
      x: Date.parse(
        getLocalDateRange(point.localDate, point.localDate, detail.timeZone).startInclusive,
      ),
      date: formatLocalDate(point.localDate),
      value: mean
        ? pounds
          ? Number(text)
          : Number(mean.sum) / mean.sampleCount
        : exact === null
          ? null
          : Number(exact),
      text,
      exact,
      samples: point.sampleCount,
      observed: point.observed,
      ...(pounds ? { storedKilograms: true as const } : {}),
    };
  });
}

export function totalsDataFor(data: readonly ScalarDatum[], missingDays: MissingDays) {
  return data.map((point) => ({
    ...point,
    value: point.observed ? point.value : missingDays === 'zero' ? 0 : null,
  }));
}

export function scalarUnit(detail: ScalarDetail, weightUnit: WeightUnit = 'kg'): string {
  return detail.tracker.kind === 'duration'
    ? 'seconds'
    : (displayUnit(detail.tracker, weightUnit) ??
        (detail.tracker.kind === 'count' ? 'count' : 'value'));
}

export function scalarTooltip(point: ScalarDatum, unit: string): string {
  return `${point.date}: ${point.observed ? `${point.text}${unit === 'seconds' ? '' : ` ${unit}`}` : 'No entries'}; ${String(point.samples)} samples${point.observed && point.exact !== point.text ? `; ${point.storedKilograms ? 'stored kg' : 'exact'} ${point.exact}${unit === 'seconds' ? ' seconds' : ''}` : ''}`;
}

/** Coordinate projection only; text always uses the exact response values. */
export function scalarValueAxis(values: readonly number[], totals = false): [number, number] {
  const min = Math.min(...values, ...(totals || !values.length ? [0] : []));
  const max = Math.max(...values, ...(totals || !values.length ? [0] : []));
  const span = max - min || Math.max(Math.abs(min) * 0.1, 1);
  return [totals && min >= 0 ? 0 : min - span * 0.1, max + span * 0.1];
}
