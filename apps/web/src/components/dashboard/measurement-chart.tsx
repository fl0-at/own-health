'use client';

import type { DashboardResponse } from '@ownhealth/contracts';
import type { ReactElement } from 'react';
import {
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Symbols,
  Tooltip,
  XAxis,
  YAxis,
  useXAxisScale,
  useYAxisScale,
  type TooltipProps,
} from 'recharts';
import { useTranslations } from 'use-intl';

import { useFormatters, type Formatters, type Translator } from '../i18n/formatters';
import { unitLabel } from '../i18n/unit-label';
import { SERIES, seriesText, type SeriesStyle } from './chart-series';
import { valueAxis, type ChartAxis, type ChartDatum, type SeriesKey } from './dashboard-data';
import styles from './measurement-chart.module.css';

/** Recharts props do not accept undefined class names. */
function cls(...names: string[]): string {
  return names.map((name) => styles[name] ?? '').join(' ');
}

export interface MeasurementChartProps {
  readonly data: readonly ChartDatum[];
  readonly axis: ChartAxis;
  readonly series: readonly SeriesKey[];
  /** Chart projections of the exact means; null hides the reference line. */
  readonly means: Partial<Record<SeriesKey, number | null>>;
  readonly mode: DashboardResponse['chart']['mode'];
  readonly timeZone: string;
  readonly unit: 'mmHg' | 'bpm';
  readonly height: number;
  /** Accessible name of the drawing; the data table is the full text equivalent. */
  readonly label: string;
}

interface ShapeProps {
  readonly cx?: number | null | undefined;
  readonly cy?: number | null | undefined;
}

/** Diastolic marker: an outlined circle, distinct in shape from the filled triangle. */
function HollowCircle({ cx, cy }: ShapeProps): ReactElement {
  if (typeof cx !== 'number' || typeof cy !== 'number') {
    return <g />;
  }
  return <circle className={styles.hollow} cx={cx} cy={cy} r={4.5} />;
}

/** Distance from the marker centre to the selection ring. */
const RING_RADIUS = 11;

/**
 * The active point (hover, touch or keyboard, through the Recharts tooltip): the same
 * marker in full accent plus a ring, so the selection never rests on colour alone.
 */
function activeMarker(marker: SeriesStyle['marker']) {
  return function ActiveMarker({ cx, cy }: ShapeProps): ReactElement {
    if (typeof cx !== 'number' || typeof cy !== 'number') {
      return <g />;
    }
    return (
      <g data-testid="selected-mark">
        <circle
          className={styles.ring}
          cx={cx}
          cy={cy}
          r={RING_RADIUS}
          data-testid="selection-ring"
        />
        {marker === 'circle' ? (
          <circle className={cls('hollow', 'chosen')} cx={cx} cy={cy} r={4.5} />
        ) : (
          <Symbols className={cls('chosen')} type={marker} cx={cx} cy={cy} size={64} />
        )}
      </g>
    );
  };
}

function PressureRanges({ data }: { readonly data: readonly ChartDatum[] }) {
  const xScale = useXAxisScale();
  const yScale = useYAxisScale();
  if (!xScale || !yScale) return null;

  return (
    <g className={styles.range} aria-hidden="true">
      {data.map((datum, index) => {
        const x = xScale(datum.x);
        const systolic = yScale(datum.systolic);
        const diastolic = yScale(datum.diastolic);
        return x === undefined || systolic === undefined || diastolic === undefined ? null : (
          <line
            key={index}
            x1={x}
            x2={x}
            y1={systolic}
            y2={diastolic}
            data-testid="pressure-range"
          />
        );
      })}
    </g>
  );
}

function tooltipFormatter(
  timeZone: string,
  mode: DashboardResponse['chart']['mode'],
  unit: string,
  t: Translator,
  fmt: Formatters,
): NonNullable<TooltipProps['formatter']> {
  return (value, name, item) => {
    if (item.dataKey === 'x' && typeof value === 'number') {
      return [
        fmt.instant(new Date(value).toISOString(), timeZone, mode === 'raw'),
        mode === 'raw' ? t('chart.measurementTime') : t('dashboard.table.date', { zone: timeZone }),
      ];
    }
    const datum = item.payload as ChartDatum | undefined;
    const key = item.dataKey as SeriesKey;
    const text = datum?.text[key];
    return [text ? t('chart.valueWithUnit', { value: fmt.decimal(text), unit }) : value, name];
  };
}

/**
 * A scatter chart over the whole selected range. BP pairs are connected
 * vertically, never between observations; mean lines differ by dash pattern.
 */
export function MeasurementChart({
  data,
  axis,
  series,
  means,
  mode,
  timeZone,
  unit,
  height,
  label,
}: MeasurementChartProps) {
  const t = useTranslations();
  const fmt = useFormatters();
  const unitText = unitLabel(unit, 'application', t);
  const values = series.flatMap((key) => {
    const mean = means[key];
    return [
      ...data.flatMap((datum) => (datum[key] === null ? [] : [datum[key]])),
      ...(typeof mean === 'number' ? [mean] : []),
    ];
  });
  const yAxis = valueAxis(values);

  return (
    <div className={styles.container} role="img" aria-label={label}>
      <ResponsiveContainer width="100%" height={height}>
        <ScatterChart accessibilityLayer data={[...data]} margin={{ top: 24, left: 0, right: 16 }}>
          <CartesianGrid className={cls('grid')} vertical={false} />
          <XAxis
            type="number"
            dataKey="x"
            domain={[...axis.domain]}
            allowDataOverflow
            ticks={[...axis.ticks]}
            tickFormatter={(value: number) => fmt.dateTick(value, timeZone, axis.includeYear)}
            className={cls('axis')}
            tickLine={false}
            tickMargin={10}
          />
          <YAxis
            type="number"
            domain={yAxis.domain}
            ticks={[...yAxis.ticks]}
            allowDecimals={false}
            width={44}
            className={cls('axis')}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            label={{ value: unitText, position: 'top', offset: 12, className: cls('unit') }}
          />
          <Tooltip
            formatter={tooltipFormatter(timeZone, mode, unitText, t, fmt)}
            cursor={{ className: cls('cursor') }}
            contentStyle={{
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border-strong)',
              borderRadius: 'var(--radius-md)',
              color: 'var(--color-text)',
              fontVariantNumeric: 'tabular-nums',
            }}
            itemStyle={{ color: 'var(--color-text)' }}
            labelStyle={{ color: 'var(--color-text-muted)' }}
            isAnimationActive={false}
          />
          {series.map((key) => {
            const mean = means[key];
            return typeof mean === 'number' ? (
              <ReferenceLine
                key={`mean-${key}`}
                y={mean}
                className={cls(key, SERIES[key].meanLine)}
                ifOverflow="extendDomain"
              />
            ) : null;
          })}
          {unit === 'mmHg' ? <PressureRanges data={data} /> : null}
          {series.map((key) => (
            <Scatter
              key={key}
              dataKey={key}
              name={seriesText(key, t).label}
              className={cls(key)}
              fill="currentColor"
              isAnimationActive={false}
              shape={SERIES[key].marker === 'circle' ? HollowCircle : SERIES[key].marker}
              activeShape={activeMarker(SERIES[key].marker)}
            />
          ))}
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
