import type { TrackerDetailResponse } from '@ownhealth/contracts';
import {
  formatExactDecimalMean,
  getLocalDateRange,
  kilogramsMeanToPounds,
  toLocalDate,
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
  /** Local calendar date of the point in the display zone: its day slot on the chart. */
  readonly localDate: string;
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
        localDate: toLocalDate(point.occurredAt, detail.timeZone),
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
      localDate: point.localDate,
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

export interface ScalarAxis {
  readonly domain: readonly [number, number];
  readonly ticks: readonly number[];
  /** Fraction digits a tick label needs to tell the ticks apart. */
  readonly decimals: number;
}

const NICE_STEPS = [1, 2, 2.5, 5, 10] as const;
/** About this many intervals; rounding the ends outward can add one or two. */
const TARGET_INTERVALS = 5;

/**
 * A vertical axis on round steps (1, 2, 2.5 or 5 times a power of ten) for any scalar
 * values: negative, tiny, large or identical, never clamped. Totals always include zero.
 * Coordinate projection only; text always uses the exact response values.
 */
export function scalarAxis(values: readonly number[], totals = false): ScalarAxis {
  let min = Math.min(...values, ...(totals || !values.length ? [0] : []));
  let max = Math.max(...values, ...(totals || !values.length ? [0] : []));
  if (min === max) {
    const pad = Math.max(Math.abs(min) * 0.1, 1);
    if (!(totals && min === 0)) min -= pad;
    max += pad;
  } else if (!totals) {
    const pad = (max - min) * 0.1;
    min -= pad;
    max += pad;
  }
  if (totals) min = Math.min(0, min);
  const rough = (max - min) / TARGET_INTERVALS;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = NICE_STEPS.map((factor) => factor * magnitude).find((s) => s >= rough) ?? rough;
  // 2.5 × 10^k needs one digit more than its power of ten.
  const decimals = Math.max(
    0,
    -Math.floor(Math.log10(step) + 1e-9) + (step / magnitude === 2.5 ? 1 : 0),
  );
  const round = (value: number) => Number(value.toFixed(Math.min(20, decimals + 2)));
  const low = round(Math.floor(min / step) * step);
  const high = round(Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let index = 0; round(low + index * step) <= high; index += 1) {
    ticks.push(round(low + index * step));
  }
  return { domain: [low, high], ticks, decimals };
}

/** From this magnitude on, axis labels use compact notation (10K, 1.2M). */
const COMPACT_FROM = 10_000;

/**
 * The label of each tick of `axis`, exact and so distinct. Compact notation gets as many
 * significant digits as its largest tick needs down to the axis step, which holds for any
 * locale's compact unit (K, Mio., 万) or none.
 */
export function axisTickFormatter(axis: ScalarAxis, locale: string): (value: number) => string {
  const largest = Math.max(...axis.domain.map(Math.abs));
  if (largest < COMPACT_FROM) {
    const format = new Intl.NumberFormat(locale, {
      minimumFractionDigits: axis.decimals,
      maximumFractionDigits: axis.decimals,
    });
    return (value) => format.format(value);
  }
  const digits = Math.floor(Math.log10(largest) + 1e-9) + 1 + axis.decimals;
  const format = new Intl.NumberFormat(locale, {
    notation: 'compact',
    maximumSignificantDigits: Math.min(21, digits),
  });
  return (value) => format.format(value);
}
