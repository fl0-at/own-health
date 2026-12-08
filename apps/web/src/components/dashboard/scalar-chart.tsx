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
import { useTranslations } from 'use-intl';
import { useSettings } from '../settings/settings-provider';
import { displaysPounds } from '../settings/weight-display';

import { TrackerIcon } from '../diary/tracker-icon';
import { useFormatters } from '../i18n/formatters';
import { trackerDisplayName } from '../tracker-name';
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
  const t = useTranslations();
  const fmt = useFormatters();
  const { settings } = useSettings();
  if (!settings) throw new Error('Chart requires loaded settings.');
  const pounds = displaysPounds(detail.tracker, settings.weightUnit);
  const points = data ?? scalarDataFor(detail, fmt, t, settings.weightUnit);
  const name = trackerDisplayName(detail.tracker, t);
  const numeric = detail.tracker.kind === 'numeric';
  const plotted = numeric ? points : totalsDataFor(points, missingDays ?? 'gap');
  const unit = scalarUnit(detail, t, settings.weightUnit);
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
          <p className={styles.tooltip}>{scalarTooltip(point, unit, t)}</p>
        ) : null;
      }}
    />
  );
  const yAxis = (
    <YAxis
      domain={domain}
      width={68}
      tickFormatter={(value: number) =>
        value.toLocaleString(fmt.locale, {
          minimumFractionDigits: pounds ? 1 : 0,
          maximumFractionDigits: pounds ? 1 : (detail.tracker.displayPrecision ?? 1),
          notation: pounds ? 'standard' : 'compact',
          ...(pounds ? { roundingMode: 'halfEven' as const } : {}),
        })
      }
      label={{ value: unit.text, position: 'top', offset: 12 }}
      tickLine={false}
      axisLine={false}
    />
  );
  return (
    <ChartCard
      title={name}
      status={
        <StatusChip>
          {!numeric
            ? t('chart.scalar.statusTotals')
            : detail.chart.mode === 'raw'
              ? t('chart.scalar.statusRaw')
              : t('chart.scalar.statusDaily')}
        </StatusChip>
      }
      description={
        numeric ? t('chart.scalar.descriptionPoints') : t('chart.scalar.descriptionTotals')
      }
      legend={
        <div className={styles.legend}>
          <TrackerIcon tracker={detail.tracker} />
          <ul aria-label={t('chart.legend')}>
            <li>
              {t('chart.scalar.legendSeries', {
                name,
                marker: detail.tracker.kind,
                unit: unit.text,
              })}
            </li>
            {mean ? (
              <li>
                {t('chart.scalar.legendMean', {
                  value: fmt.decimal(
                    pounds
                      ? kilogramsMeanToPounds(mean)
                      : (formatExactDecimalMean(mean, detail.tracker.displayPrecision ?? 1) ?? ''),
                  ),
                  unit: unit.text,
                  pounds: pounds ? 'yes' : 'no',
                  sum: fmt.decimal(mean.sum),
                  count: mean.sampleCount,
                })}
              </li>
            ) : null}
            {!numeric ? (
              <li>
                {missingDays === 'zero'
                  ? t('chart.scalar.legendMissingZero')
                  : t('chart.scalar.legendMissingGap')}
              </li>
            ) : null}
          </ul>
        </div>
      }
    >
      <div
        className={`${styles.chart} ${styles[detail.tracker.kind]}`}
        role="img"
        aria-label={t('chart.scalar.label', {
          name,
          numeric: numeric ? 'yes' : 'no',
          unit: unit.text,
        })}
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
                  fmt.dateTick(value, detail.timeZone, axis.includeYear)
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
                name={name}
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
                      <title>{scalarTooltip(point, unit, t)}</title>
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
                  fmt.dateTick(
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
                name={name}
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
                      <title>{scalarTooltip(point, unit, t)}</title>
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
