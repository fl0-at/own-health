'use client';

import { formatExactDecimalMean, kilogramsMeanToPounds } from '@ownhealth/domain';
import { useTranslations } from 'use-intl';

import { TrackerIcon } from '../diary/tracker-icon';
import { useFormatters } from '../i18n/formatters';
import { useSettings } from '../settings/settings-provider';
import { displaysPounds } from '../settings/weight-display';
import { trackerDisplayName } from '../tracker-name';
import { StatusChip } from '../ui/status-chip';
import { dayIndexer, placeTicks } from './bar-layout';
import { ChartCard } from './chart-card';
import {
  chartText,
  DayChart,
  Legend,
  LegendItem,
  MeanSwatch,
  plotWidthFor,
  PlotPlaceholder,
  SelectionRing,
  TickSwatch,
  useWidth,
  ValueTick,
} from './day-chart';
import {
  scalarAxis,
  scalarDataFor,
  scalarTooltip,
  scalarUnit,
  totalsDataFor,
  type MissingDays,
  type ScalarDatum,
  type ScalarDetail,
} from './scalar-data';
import styles from './scalar-chart.module.css';

/** Edge of the outlined square that marks an observed zero. */
const ZERO_MARK = 4;
/** Value labels get about this many pixels per character, within these bounds. */
const LABEL_CHAR_WIDTH = 7;
const LABEL_WIDTH = { min: 40, max: 72 } as const;

export interface ScalarChartProps {
  readonly detail: ScalarDetail;
  readonly data?: readonly ScalarDatum[];
}

/**
 * A tracker chart over the day slots of the range (docs/design-system.md): numeric and weight
 * values as ticks, count and duration daily totals as zero-based bars with an outlined
 * square at an observed zero. A day without entries draws nothing (or, by explicit
 * policy, a placeholder that is never a data mark).
 */
function Frame({
  detail,
  data,
  missingDays,
}: ScalarChartProps & { readonly missingDays?: MissingDays }) {
  const t = useTranslations();
  const fmt = useFormatters();
  const { settings } = useSettings();
  const [measureRef, width] = useWidth();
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
  const axis = scalarAxis(
    [
      ...plotted.flatMap((point) => (point.value === null ? [] : [point.value])),
      ...(meanValue === null ? [] : [meanValue]),
    ],
    !numeric,
  );
  const compact = Math.max(...axis.domain.map(Math.abs)) >= 10_000;
  const formatTick = (value: number) =>
    value.toLocaleString(fmt.locale, {
      notation: compact ? 'compact' : 'standard',
      ...(compact
        ? {}
        : { minimumFractionDigits: axis.decimals, maximumFractionDigits: axis.decimals }),
    });
  const labelWidth = Math.min(
    LABEL_WIDTH.max,
    Math.max(
      LABEL_WIDTH.min,
      8 + LABEL_CHAR_WIDTH * Math.max(...axis.ticks.map((tick) => formatTick(tick).length)),
    ),
  );

  const indexOf = dayIndexer(detail);
  type Plotted = ScalarDatum & { readonly value: number };
  const observed = plotted.filter(
    (point): point is Plotted => point.observed && point.value !== null,
  );
  const placeholders = plotted.filter((point) => !point.observed && point.value !== null);
  const { layout, stacked, tickWidth, marks } = placeTicks(
    observed,
    (point) => indexOf(point.localDate),
    plotWidthFor(width, labelWidth),
    (indexOf(detail.throughDate) ?? 0) + 1,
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
          <Legend>
            <LegendItem
              swatch={
                numeric ? (
                  <TickSwatch />
                ) : (
                  <rect className={styles.bar} x="5" y="1" width="4" height="12" rx="1" />
                )
              }
            >
              <span>
                {t('chart.scalar.legendSeries', {
                  name,
                  marker: detail.tracker.kind,
                  unit: unit.text,
                })}
              </span>
            </LegendItem>
            {mean ? (
              <LegendItem wide swatch={<MeanSwatch line="dashed" />}>
                <span className={chartText.numeric}>
                  {t('chart.scalar.legendMean', {
                    value: fmt.decimal(
                      pounds
                        ? kilogramsMeanToPounds(mean)
                        : (formatExactDecimalMean(mean, detail.tracker.displayPrecision ?? 1) ??
                            ''),
                    ),
                    unit: unit.text,
                    pounds: pounds ? 'yes' : 'no',
                    sum: fmt.decimal(mean.sum),
                    count: mean.sampleCount,
                  })}
                </span>
              </LegendItem>
            ) : null}
            {!numeric ? (
              <LegendItem
                swatch={<rect className={styles.zero} x="5" y="5" width="4" height="4" />}
              >
                <span>
                  {missingDays === 'zero'
                    ? t('chart.scalar.legendMissingZero')
                    : t('chart.scalar.legendMissingGap')}
                </span>
              </LegendItem>
            ) : null}
          </Legend>
        </div>
      }
    >
      <div ref={measureRef} className={chartText.measure}>
        {stacked ? <p className={chartText.note}>{t('chart.ticks.stacked')}</p> : null}
        {width === null ? (
          <PlotPlaceholder />
        ) : (
          <DayChart
            testId="scalar"
            label={t('chart.scalar.label', {
              name,
              numeric: numeric ? 'yes' : 'no',
              unit: unit.text,
            })}
            hint={numeric ? t('chart.ticks.hint') : t('chart.bars.hint')}
            range={detail}
            layout={layout}
            width={width}
            labelWidth={labelWidth}
            scale={axis}
            formatTick={formatTick}
            unit={unit.text}
            means={meanValue === null ? [] : [{ key: 'value', value: meanValue, line: 'dashed' }]}
            marks={marks.map((mark) => ({
              ...mark,
              centreValue: numeric ? mark.value : mark.value / 2,
            }))}
            markWidth={numeric ? tickWidth : layout.barWidth}
            readout={(point) => scalarTooltip(point, unit, t)}
            announce={(point) => scalarTooltip(point, unit, t)}
            renderMark={(point, geometry, chosen) => {
              const data = {
                'data-observed': true,
                'data-exact': point.exact ?? '',
                'data-samples': point.samples,
              } as const;
              if (numeric) {
                return (
                  <ValueTick geometry={geometry} value={point.value} chosen={chosen} data={data} />
                );
              }
              const { left, width: barWidth, y } = geometry;
              const zero = point.value === 0;
              const shape = zero
                ? {
                    x: left + barWidth / 2 - ZERO_MARK / 2,
                    y: y(0) - ZERO_MARK,
                    width: ZERO_MARK,
                    height: ZERO_MARK,
                  }
                : {
                    x: left,
                    y: y(point.value),
                    width: barWidth,
                    height: Math.max(1, y(0) - y(point.value)),
                  };
              return (
                <g {...data} data-testid={chosen ? 'selected-mark' : undefined}>
                  {chosen ? <SelectionRing {...shape} radius={0} /> : null}
                  <rect
                    className={[zero ? styles.zero : styles.bar, chosen ? styles.chosen : ''].join(
                      ' ',
                    )}
                    {...shape}
                    rx={zero || barWidth <= 4 ? 0 : 2}
                  />
                </g>
              );
            }}
            decorations={(slot) =>
              placeholders.map((point) => {
                const dayIndex = indexOf(point.localDate);
                if (dayIndex === undefined) return null;
                const { left, width: barWidth, y } = slot(dayIndex);
                return (
                  <path
                    key={point.key}
                    className={styles.placeholder}
                    d={`M${left} ${y(0) - 1}h${barWidth}`}
                  />
                );
              })
            }
          />
        )}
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
