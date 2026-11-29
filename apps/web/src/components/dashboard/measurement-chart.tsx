'use client';

import type { DashboardResponse } from '@ownhealth/contracts';
import type { ReactElement } from 'react';
import {
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';

import { formatDateTick, formatInstant } from '../format';
import { SERIES } from './chart-series';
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

function tooltipFormatter(
  timeZone: string,
  mode: DashboardResponse['chart']['mode'],
  unit: string,
): NonNullable<TooltipProps['formatter']> {
  return (value, name, item) => {
    if (item.dataKey === 'x' && typeof value === 'number') {
      return [
        formatInstant(new Date(value).toISOString(), timeZone, mode === 'raw'),
        mode === 'raw' ? 'Measurement time' : `Local date (${timeZone})`,
      ];
    }
    const datum = item.payload as ChartDatum | undefined;
    const key = item.dataKey as SeriesKey;
    const text = datum?.text[key];
    return [text ? `${text} ${unit}` : value, name];
  };
}

/**
 * A scatter chart over the whole selected range. Points are never connected,
 * so gaps between days stay visible and nothing is interpolated. Series are
 * distinguished by marker shape; mean reference lines by dash pattern.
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
            tickFormatter={(value: number) => formatDateTick(value, timeZone, axis.includeYear)}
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
            label={{ value: unit, position: 'top', offset: 12, className: cls('unit') }}
          />
          <Tooltip
            formatter={tooltipFormatter(timeZone, mode, unit)}
            cursor={{ className: cls('cursor') }}
            contentStyle={{
              background: 'var(--color-surface-raised)',
              border: '1px solid var(--color-border-strong)',
              borderRadius: 'var(--radius-md)',
              boxShadow: 'var(--shadow-2)',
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
          {series.map((key) => (
            <Scatter
              key={key}
              dataKey={key}
              name={SERIES[key].label}
              className={cls(key)}
              fill="currentColor"
              isAnimationActive={false}
              shape={SERIES[key].marker === 'circle' ? HollowCircle : SERIES[key].marker}
            />
          ))}
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
