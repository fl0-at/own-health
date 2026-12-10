import type { TrackerDetailResponse } from '@ownhealth/contracts';
import {
  formatExactDecimalMean,
  getLocalDateRange,
  kilogramsMeanToPounds,
  type WeightUnit,
} from '@ownhealth/domain';
import { displayWeight, displaysPounds, displayUnit } from '../settings/weight-display';

import type { Formatters, Translator } from '../i18n/formatters';
import { unitLabel } from '../i18n/unit-label';

export type ScalarDetail = Extract<TrackerDetailResponse, { summary: unknown }>;
export type MissingDays = 'gap' | 'zero';

export interface ScalarDatum {
  readonly key: string;
  readonly x: number;
  /** Localised date or time of the point. */
  readonly date: string;
  readonly value: number | null;
  /** Localised display value. */
  readonly text: string;
  /** Canonical exact value or rational ("sum / count"), as in the response. */
  readonly exact: string | null;
  /** Localised exact value, present when it differs from the display value. */
  readonly exactText: string | null;
  readonly samples: number;
  readonly observed: boolean;
  readonly storedKilograms?: true;
}

// Chart coordinates are approximate by design; exact values come from text, tooltips and the table.
export function scalarDataFor(
  detail: ScalarDetail,
  fmt: Formatters,
  t: Translator,
  weightUnit: WeightUnit = 'kg',
): ScalarDatum[] {
  const { tracker, chart } = detail;
  const pounds = displaysPounds(tracker, weightUnit);
  const exactText = (exact: string | null, shown: string | null) =>
    exact === null || exact === shown
      ? null
      : exact
          .split(' / ')
          .map((part) => fmt.decimal(part))
          .join(' / ');
  if (chart.mode === 'raw') {
    return chart.points.map((point) => {
      const shown = displayWeight(point.data.values.value, tracker, weightUnit);
      return {
        key: point.id,
        x: Date.parse(point.occurredAt),
        date: fmt.instant(point.occurredAt, detail.timeZone),
        value: Number(shown),
        text: fmt.decimal(shown),
        exact: point.data.values.value,
        exactText: exactText(point.data.values.value, shown),
        samples: 1,
        observed: true,
        ...(pounds ? { storedKilograms: true as const } : {}),
      };
    });
  }
  return chart.points.map((point) => {
    const summary = point.summary;
    const mean = summary?.kind === 'numeric' ? summary.mean : null;
    const exact = mean
      ? `${mean.sum} / ${String(mean.sampleCount)}`
      : summary && 'total' in summary
        ? summary.total
        : null;
    const shown = mean
      ? pounds
        ? kilogramsMeanToPounds(mean)
        : formatExactDecimalMean(mean, tracker.displayPrecision ?? 1)!
      : summary && 'total' in summary
        ? summary.total
        : null;
    return {
      key: point.localDate,
      x: Date.parse(
        getLocalDateRange(point.localDate, point.localDate, detail.timeZone).startInclusive,
      ),
      date: fmt.localDate(point.localDate),
      value: mean
        ? pounds
          ? Number(shown)
          : Number(mean.sum) / mean.sampleCount
        : exact === null
          ? null
          : Number(exact),
      text:
        shown === null
          ? t('chart.scalar.noEntries')
          : summary?.kind === 'duration'
            ? fmt.duration(shown)
            : summary?.kind === 'count'
              ? fmt.count(shown)
              : fmt.decimal(shown),
      exact,
      exactText: summary?.kind === 'duration' ? exactText(exact, null) : exactText(exact, shown),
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

/** The unit a scalar chart is drawn in: seconds, a display unit, or a generic word. */
export interface ScalarUnit {
  readonly kind: 'seconds' | 'unit' | 'count' | 'value';
  readonly text: string;
}

export function scalarUnit(
  detail: ScalarDetail,
  t: Translator,
  weightUnit: WeightUnit = 'kg',
): ScalarUnit {
  if (detail.tracker.kind === 'duration')
    return { kind: 'seconds', text: t('chart.scalar.unitSeconds') };
  const unit = displayUnit(detail.tracker, weightUnit);
  if (unit) return { kind: 'unit', text: unitLabel(unit, detail.tracker, t) };
  return detail.tracker.kind === 'count'
    ? { kind: 'count', text: t('chart.scalar.unitCount') }
    : { kind: 'value', text: t('chart.scalar.unitValue') };
}

export function scalarTooltip(point: ScalarDatum, unit: ScalarUnit, t: Translator): string {
  return t('chart.scalar.tooltip', {
    date: point.date,
    observed: point.observed ? 'yes' : 'no',
    withUnit: unit.kind === 'seconds' ? 'no' : 'yes',
    value: point.text,
    unit: unit.text,
    samples: point.samples,
    exact:
      !point.observed || point.exactText === null
        ? 'no'
        : point.storedKilograms
          ? 'storedKg'
          : unit.kind === 'seconds'
            ? 'seconds'
            : 'yes',
    exactValue: point.exactText ?? '',
  });
}

/** Coordinate projection only; text always uses the exact response values. */
export function scalarValueAxis(values: readonly number[], totals = false): [number, number] {
  const min = Math.min(...values, ...(totals || !values.length ? [0] : []));
  const max = Math.max(...values, ...(totals || !values.length ? [0] : []));
  const span = max - min || Math.max(Math.abs(min) * 0.1, 1);
  return [totals && min >= 0 ? 0 : min - span * 0.1, max + span * 0.1];
}
