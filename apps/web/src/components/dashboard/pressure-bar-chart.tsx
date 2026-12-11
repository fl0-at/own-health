'use client';

import type { DashboardResponse } from '@ownhealth/contracts';
import { formatExactMean, type ExactMean } from '@ownhealth/domain';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import { useFormatters } from '../i18n/formatters';
import { unitLabel } from '../i18n/unit-label';
import { StatusChip } from '../ui/status-chip';
import { pressureBars, type PressureBar } from './bar-layout';
import { ChartCard } from './chart-card';
import { meanLineValue, valueAxis } from './dashboard-data';
import {
  chartText,
  DayChart,
  Legend,
  LegendItem,
  MeanSwatch,
  plotWidthFor,
  PlotPlaceholder,
  SelectionRing,
  useWidth,
  type DayMark,
} from './day-chart';
import styles from './pressure-bar-chart.module.css';

/** Width of the value labels left of the plot. */
const Y_LABEL_WIDTH = 40;
/** Bars shorter than this are drawn this tall, centred on their values. */
const MIN_BAR_HEIGHT = 4;

interface MeanLine {
  readonly key: 'systolic' | 'diastolic';
  readonly mean: ExactMean;
  readonly value: number;
}

type PressureMark = PressureBar & DayMark;

/**
 * Blood pressure as bars (docs/design-system.md): one bar per reading from diastolic at the
 * bottom to systolic at the top, or one bar per day's exact average when a day's
 * readings do not fit side by side. Mean lines differ by dash pattern; the readout row
 * names the latest or selected bar exactly; the data table is the full text equivalent.
 */
export function PressureChartCard({
  dashboard,
  className,
}: {
  readonly dashboard: DashboardResponse;
  readonly className?: string | undefined;
}) {
  const t = useTranslations();
  const fmt = useFormatters();
  const [measureRef, width] = useWidth();
  const { shows, layout, bars } = pressureBars(dashboard, plotWidthFor(width, Y_LABEL_WIDTH));
  const empty = dashboard.chart.points.length === 0;
  const mmHg = unitLabel('mmHg', 'application', t);
  const bpm = unitLabel('bpm', 'application', t);
  const outlined = bars.some((bar) => bar.diastolic >= bar.systolic);
  const fellBack = dashboard.chart.mode === 'raw' && shows === 'days';

  const means: MeanLine[] = (['systolic', 'diastolic'] as const).flatMap((key) => {
    const mean =
      key === 'systolic' ? dashboard.summary.systolicMean : dashboard.summary.diastolicMean;
    const value = meanLineValue(mean);
    return mean && value !== null ? [{ key, mean, value }] : [];
  });
  const marks: PressureMark[] = bars.map((bar) => ({
    ...bar,
    centreValue: (bar.systolic + bar.diastolic) / 2,
  }));

  const readingValues = (bar: PressureBar, time: string) => ({
    time: fmt.instant(time, dashboard.timeZone, true),
    systolic: fmt.decimal(bar.text.systolic),
    diastolic: fmt.decimal(bar.text.diastolic),
    unit: mmHg,
    hasPulse: bar.text.pulse === null ? 'no' : 'yes',
    pulse: bar.text.pulse === null ? '' : fmt.decimal(bar.text.pulse),
    pulseUnit: bpm,
  });
  const dayValues = (bar: PressureBar) => ({
    date: fmt.localDate(bar.localDate),
    systolic: fmt.decimal(bar.text.systolic),
    diastolic: fmt.decimal(bar.text.diastolic),
    unit: mmHg,
    count: bar.readingCount,
  });
  const strong = (chunks: ReactNode) => <strong className={chartText.value}>{chunks}</strong>;
  const plain = (chunks: string) => chunks;

  const legend = empty ? undefined : (
    <Legend>
      <LegendItem
        swatch={<rect className={styles.keyBar} x="5" y="1" width="4" height="12" rx="1" />}
      >
        <span>{shows === 'days' ? t('chart.bars.keyDays') : t('chart.bars.keyReadings')}</span>
      </LegendItem>
      {means.map(({ key, mean }) => (
        <LegendItem
          key={key}
          wide
          swatch={<MeanSwatch line={key === 'systolic' ? 'dashed' : 'dotted'} />}
        >
          <span className={chartText.numeric}>
            {t.rich(key === 'systolic' ? 'chart.bars.meanSystolic' : 'chart.bars.meanDiastolic', {
              value: fmt.decimal(formatExactMean(mean) ?? ''),
              unit: mmHg,
              count: fmt.count(mean.sampleCount),
              muted: (chunks: ReactNode) => <span className={chartText.muted}>{chunks}</span>,
            })}
          </span>
        </LegendItem>
      ))}
      {outlined ? (
        <LegendItem
          swatch={
            <rect
              className={styles.keyOutlined}
              x="4.75"
              y="3.75"
              width="4.5"
              height="6.5"
              rx="1"
            />
          }
        >
          <span>
            {shows === 'days' ? t('chart.bars.outlinedDay') : t('chart.bars.outlinedReading')}
          </span>
        </LegendItem>
      ) : null}
    </Legend>
  );

  return (
    <ChartCard
      className={className}
      title={t('dashboard.chart.pressureTitle')}
      status={
        <StatusChip>
          {shows === 'days' ? t('dashboard.chart.statusDaily') : t('dashboard.chart.statusRaw')}
        </StatusChip>
      }
      description={
        empty
          ? undefined
          : shows === 'days'
            ? t('dashboard.chart.descriptionDaily')
            : t('dashboard.chart.descriptionRaw')
      }
      legend={legend}
    >
      {empty ? (
        <p>{t('dashboard.chart.noPressure')}</p>
      ) : (
        <div ref={measureRef} className={chartText.measure}>
          {fellBack ? <p className={chartText.note}>{t('chart.bars.dailyFallback')}</p> : null}
          {width === null ? (
            <PlotPlaceholder />
          ) : (
            <DayChart
              testId="pressure"
              label={t('dashboard.chart.pressureLabel', {
                mode: shows === 'days' ? 'daily_average' : 'raw',
                from: fmt.localDate(dashboard.fromDate),
                through: fmt.localDate(dashboard.throughDate),
              })}
              hint={t('chart.bars.hint')}
              range={dashboard}
              layout={layout}
              width={width}
              labelWidth={Y_LABEL_WIDTH}
              scale={valueAxis([
                ...bars.flatMap((bar) => [bar.systolic, bar.diastolic]),
                ...means.map((mean) => mean.value),
              ])}
              formatTick={(tick) => fmt.count(tick)}
              unit={mmHg}
              means={means.map(({ key, value }) => ({
                key,
                value,
                line: key === 'systolic' ? 'dashed' : 'dotted',
              }))}
              marks={marks}
              dataShows={shows}
              readout={(bar) =>
                bar.occurredAt
                  ? t.rich('chart.bars.readoutReading', {
                      ...readingValues(bar, bar.occurredAt),
                      value: strong,
                    })
                  : t.rich('chart.bars.readoutDay', { ...dayValues(bar), value: strong })
              }
              announce={(bar) =>
                bar.occurredAt
                  ? t.markup('chart.bars.readoutReading', {
                      ...readingValues(bar, bar.occurredAt),
                      value: plain,
                    })
                  : t.markup('chart.bars.readoutDay', { ...dayValues(bar), value: plain })
              }
              renderMark={(bar, { left, width: barWidth, y }, chosen) => {
                const top = y(Math.max(bar.systolic, bar.diastolic));
                const end = y(Math.min(bar.systolic, bar.diastolic));
                const tall = Math.max(end - top, MIN_BAR_HEIGHT);
                const start = end - top < MIN_BAR_HEIGHT ? (top + end - MIN_BAR_HEIGHT) / 2 : top;
                const reversed = bar.diastolic >= bar.systolic;
                const radius = barWidth <= 4 ? 1 : 2;
                return (
                  <>
                    {chosen ? (
                      <SelectionRing
                        x={left}
                        y={start}
                        width={barWidth}
                        height={tall}
                        radius={radius}
                      />
                    ) : null}
                    <rect
                      className={[
                        styles.bar,
                        reversed ? styles.outlined : '',
                        chosen ? styles.chosen : '',
                      ].join(' ')}
                      x={left}
                      y={start}
                      width={barWidth}
                      height={tall}
                      rx={radius}
                      data-testid="pressure-bar"
                      data-selected={chosen ? 'true' : undefined}
                      data-systolic={bar.text.systolic}
                      data-diastolic={bar.text.diastolic}
                    />
                  </>
                );
              }}
            />
          )}
        </div>
      )}
    </ChartCard>
  );
}
