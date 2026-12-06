'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  formatExactDecimalMean,
  getLocalDateRange,
  kilogramsMeanToPounds,
} from '@ownhealth/domain';
import { useSettings } from '../settings/settings-provider';
import { displaysPounds } from '../settings/weight-display';

import { TrackerIcon } from '../diary/tracker-icon';
import { formatDateTick } from '../format';
import { StatusChip } from '../ui/status-chip';
import { ChartCard } from './chart-card';
import { chartAxisFor } from './dashboard-data';
import {
  scalarDataFor,
  scalarTooltip,
  scalarUnit,
  scalarValueAxis,
  totalsDataFor,
  type MissingDays,
  type ScalarDatum,
  type ScalarDetail,
} from './scalar-data';
import styles from './scalar-chart.module.css';

export interface ScalarChartProps {
  readonly detail: ScalarDetail;
  readonly data?: readonly ScalarDatum[];
}

function Frame({
  detail,
  data,
  missingDays,
}: ScalarChartProps & { readonly missingDays?: MissingDays }) {
  const { settings } = useSettings();
  if (!settings) throw new Error('Chart requires loaded settings.');
  const pounds = displaysPounds(detail.tracker, settings.weightUnit);
  const points = data ?? scalarDataFor(detail, settings.weightUnit);
  const numeric = detail.tracker.kind === 'numeric';
  const plotted = numeric ? points : totalsDataFor(points, missingDays ?? 'gap');
  const unit = scalarUnit(detail, settings.weightUnit);
  const mean =
    detail.summary.kind === 'numeric' && detail.summary.mean && detail.summary.mean.sampleCount >= 2
      ? detail.summary.mean
      : null;
  const meanValue = mean
    ? pounds
      ? Number(kilogramsMeanToPounds(mean))
      : Number(mean.sum) / mean.sampleCount
    : null;
  const domain = scalarValueAxis(
    [
      ...plotted.flatMap((point) => (point.value === null ? [] : [point.value])),
      ...(meanValue === null ? [] : [meanValue]),
    ],
    !numeric,
  );
  const axis = chartAxisFor(detail);
  const tooltip = (
    <Tooltip
      isAnimationActive={false}
      filterNull={false}
      content={({ active, activeIndex }) => {
        const point = activeIndex === undefined ? undefined : plotted[Number(activeIndex)];
        return active && point ? (
          <p className={styles.tooltip}>{scalarTooltip(point, unit)}</p>
        ) : null;
      }}
    />
  );
  const yAxis = (
    <YAxis
      domain={domain}
      width={68}
      tickFormatter={(value: number) =>
        value.toLocaleString('en', {
          minimumFractionDigits: pounds ? 1 : 0,
          maximumFractionDigits: pounds ? 1 : (detail.tracker.displayPrecision ?? 1),
          notation: pounds ? 'standard' : 'compact',
          ...(pounds ? { roundingMode: 'halfEven' as const } : {}),
        })
      }
      label={{ value: unit, position: 'top', offset: 12 }}
      tickLine={false}
      axisLine={false}
    />
  );
  return (
    <ChartCard
      title={detail.tracker.name}
      status={
        <StatusChip>
          {numeric
            ? detail.chart.mode === 'raw'
              ? 'Individual observations'
              : 'Daily means'
            : 'Daily totals'}
        </StatusChip>
      }
      description={
        numeric
          ? 'Points are not connected. The axis spans the selected range.'
          : 'Bars show observed daily totals. No entries is not an observed zero.'
      }
      legend={
        <div className={styles.legend}>
          <TrackerIcon tracker={detail.tracker} />
          <ul aria-label="Chart legend">
            <li>
              {detail.tracker.name}:{' '}
              {numeric
                ? 'filled diamonds'
                : detail.tracker.kind === 'count'
                  ? 'solid bars, hollow circle at observed zero'
                  : 'outlined bars, square at observed zero'}{' '}
              ({unit}).
            </li>
            {mean ? (
              <li>
                Dashed period mean:{' '}
                {pounds
                  ? kilogramsMeanToPounds(mean)
                  : formatExactDecimalMean(mean, detail.tracker.displayPrecision ?? 1)}{' '}
                {unit}; {pounds ? 'stored kg sum' : 'sum'} {mean.sum} / {String(mean.sampleCount)}{' '}
                samples (measurement-weighted).
              </li>
            ) : null}
            {!numeric ? (
              <li>
                No entries:{' '}
                {missingDays === 'zero'
                  ? 'zero-height placeholder by explicit policy, not an observation'
                  : 'gap'}
                . Observed zero: baseline marker.
              </li>
            ) : null}
          </ul>
        </div>
      }
    >
      <div
        className={`${styles.chart} ${styles[detail.tracker.kind]}`}
        role="img"
        aria-label={`${detail.tracker.name} ${numeric ? 'points' : 'daily totals'} in ${unit}. View data table for exact values.`}
        data-testid="scalar-chart"
      >
        <ResponsiveContainer width="100%" height={280}>
          {numeric ? (
            <ScatterChart
              accessibilityLayer
              data={[...plotted]}
              margin={{ top: 28, right: 16, bottom: 16 }}
            >
              <CartesianGrid vertical={false} />
              <XAxis
                type="number"
                dataKey="x"
                domain={[...axis.domain]}
                ticks={[...axis.ticks]}
                allowDataOverflow
                tickFormatter={(value: number) =>
                  formatDateTick(value, detail.timeZone, axis.includeYear)
                }
                tickLine={false}
              />
              {yAxis}
              {tooltip}
              {meanValue === null ? null : (
                <ReferenceLine y={meanValue} className={styles.mean ?? ''} />
              )}
              <Scatter
                dataKey="value"
                name={detail.tracker.name}
                shape={(props: unknown) => {
                  if (
                    !props ||
                    typeof props !== 'object' ||
                    !('cx' in props) ||
                    !('cy' in props) ||
                    !('payload' in props)
                  )
                    return <g />;
                  const { cx, cy, payload } = props;
                  if (
                    typeof cx !== 'number' ||
                    typeof cy !== 'number' ||
                    !payload ||
                    typeof payload !== 'object' ||
                    !('key' in payload)
                  )
                    return <g />;
                  const point = plotted.find((point) => point.key === payload.key);
                  if (!point || !point.observed) return <g />;
                  return (
                    <path
                      data-exact={point.exact ?? ''}
                      data-samples={point.samples}
                      d={`M${cx} ${cy - 5}l5 5-5 5-5-5Z`}
                      fill="currentColor"
                    >
                      <title>{scalarTooltip(point, unit)}</title>
                    </path>
                  );
                }}
                fill="currentColor"
                isAnimationActive={false}
              />
            </ScatterChart>
          ) : (
            <BarChart
              accessibilityLayer
              data={[...plotted]}
              margin={{ top: 28, right: 16, bottom: 16 }}
            >
              <CartesianGrid vertical={false} />
              <XAxis
                dataKey="key"
                tickFormatter={(value: string) =>
                  formatDateTick(
                    Date.parse(getLocalDateRange(value, value, detail.timeZone).startInclusive),
                    detail.timeZone,
                    axis.includeYear,
                  )
                }
                interval="equidistantPreserveStart"
                minTickGap={32}
                tickLine={false}
              />
              {yAxis}
              {tooltip}
              <Bar
                dataKey="value"
                name={detail.tracker.name}
                fill="currentColor"
                isAnimationActive={false}
                shape={(props: unknown) => {
                  if (
                    !props ||
                    typeof props !== 'object' ||
                    !('x' in props) ||
                    !('y' in props) ||
                    !('width' in props) ||
                    !('height' in props) ||
                    !('originalDataIndex' in props)
                  )
                    return <g />;
                  const { x, y, width, height, originalDataIndex } = props;
                  if (
                    typeof x !== 'number' ||
                    typeof y !== 'number' ||
                    typeof width !== 'number' ||
                    typeof height !== 'number' ||
                    typeof originalDataIndex !== 'number'
                  )
                    return <g />;
                  const point = plotted[originalDataIndex];
                  if (!point || point.value === null) return <g />;
                  return (
                    <g
                      data-observed={point.observed}
                      data-exact={point.exact ?? ''}
                      data-samples={point.samples}
                    >
                      <title>{scalarTooltip(point, unit)}</title>
                      {point.value === 0 ? (
                        point.observed ? (
                          detail.tracker.kind === 'count' ? (
                            <circle className={styles.zero} cx={x + width / 2} cy={y - 3} r={3} />
                          ) : (
                            <rect
                              className={styles.zero}
                              x={x + width / 2 - 3}
                              y={y - 6}
                              width={6}
                              height={6}
                            />
                          )
                        ) : (
                          <path className={styles.placeholder} d={`M${x} ${y - 2}h${width}`} />
                        )
                      ) : (
                        <rect className={styles.bar} x={x} y={y} width={width} height={height} />
                      )}
                    </g>
                  );
                }}
              />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </ChartCard>
  );
}

export function NumericChart(props: ScalarChartProps) {
  return <Frame {...props} />;
}

export function CountChart(props: ScalarChartProps & { readonly missingDays?: MissingDays }) {
  return <Frame {...props} missingDays={props.missingDays ?? 'gap'} />;
}

export function DurationChart(props: ScalarChartProps & { readonly missingDays?: MissingDays }) {
  return <Frame {...props} missingDays={props.missingDays ?? 'gap'} />;
}
