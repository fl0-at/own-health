'use client';

import type { DashboardResponse } from '@ownhealth/contracts';
import { formatExactMean, toChartNumberProjection, toLocalDate } from '@ownhealth/domain';
import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import { useFormatters } from '../i18n/formatters';
import { unitLabel } from '../i18n/unit-label';
import { StatusChip } from '../ui/status-chip';
import { dayIndexer, placeTicks } from './bar-layout';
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
  TickSwatch,
  useWidth,
  ValueTick,
} from './day-chart';

const Y_LABEL_WIDTH = 40;

interface PulseValue {
  readonly key: string;
  readonly localDate: string;
  /** The reading's instant; null for a day's average. */
  readonly occurredAt: string | null;
  /** Chart coordinate only; text is in `text`. */
  readonly value: number;
  readonly text: string;
  readonly readingCount: number;
}

/** Pulse values of a dashboard response: readings with a pulse, or daily exact means. */
function pulseValues(dashboard: DashboardResponse): PulseValue[] {
  return dashboard.chart.points.flatMap((point): PulseValue[] => {
    if (point.kind === 'reading') {
      return point.pulseBpm === null
        ? []
        : [
            {
              key: point.id,
              localDate: toLocalDate(point.occurredAt, dashboard.timeZone),
              occurredAt: point.occurredAt,
              value: point.pulseBpm,
              text: String(point.pulseBpm),
              readingCount: 1,
            },
          ];
    }
    return point.pulseMean === null
      ? []
      : [
          {
            key: point.localDate,
            localDate: point.localDate,
            occurredAt: null,
            value: toChartNumberProjection(point.pulseMean),
            text: formatExactMean(point.pulseMean) ?? '',
            readingCount: point.pulseMean.sampleCount,
          },
        ];
  });
}

/**
 * Pulse as value ticks in the day slots (docs/design-system.md): a day's readings side by
 * side, or one above the other when they do not fit; daily averages when the response
 * is daily. The mean is a neutral dashed line; the readout names the latest or selected
 * value exactly.
 */
export function PulseChartCard({
  dashboard,
  className,
}: {
  readonly dashboard: DashboardResponse;
  readonly className?: string | undefined;
}) {
  const t = useTranslations();
  const fmt = useFormatters();
  const [measureRef, width] = useWidth();
  const bpm = unitLabel('bpm', 'application', t);
  const values = pulseValues(dashboard);
  const indexOf = dayIndexer(dashboard);
  const { layout, stacked, tickWidth, marks } = placeTicks(
    values,
    (value) => indexOf(value.localDate),
    plotWidthFor(width, Y_LABEL_WIDTH),
    (indexOf(dashboard.throughDate) ?? 0) + 1,
  );
  const raw = dashboard.chart.mode === 'raw';
  const mean = dashboard.summary.pulseMean;
  const meanValue = meanLineValue(mean);

  const strong = (chunks: ReactNode) => <strong className={chartText.value}>{chunks}</strong>;
  const plain = (chunks: string) => chunks;
  const readingValues = (value: PulseValue, time: string) => ({
    time: fmt.instant(time, dashboard.timeZone, true),
    pulse: fmt.decimal(value.text),
    unit: bpm,
  });
  const dayValues = (value: PulseValue) => ({
    date: fmt.localDate(value.localDate),
    pulse: fmt.decimal(value.text),
    unit: bpm,
    count: value.readingCount,
  });

  const chart = values.length > 0;
  return (
    <ChartCard
      className={className}
      title={t('dashboard.chart.pulseTitle')}
      status={
        <StatusChip>
          {raw ? t('dashboard.chart.statusRaw') : t('dashboard.chart.statusDaily')}
        </StatusChip>
      }
      description={
        chart
          ? raw
            ? t('dashboard.chart.descriptionRaw')
            : t('dashboard.chart.descriptionDaily')
          : undefined
      }
      legend={
        chart ? (
          <Legend>
            <LegendItem swatch={<TickSwatch />}>
              <span>{raw ? t('chart.ticks.keyPulseReadings') : t('chart.ticks.keyPulseDays')}</span>
            </LegendItem>
            {mean && meanValue !== null ? (
              <LegendItem wide swatch={<MeanSwatch line="dashed" />}>
                <span className={chartText.numeric}>
                  {t.rich('chart.ticks.meanPulse', {
                    value: fmt.decimal(formatExactMean(mean) ?? ''),
                    unit: bpm,
                    count: fmt.count(mean.sampleCount),
                    muted: (chunks: ReactNode) => <span className={chartText.muted}>{chunks}</span>,
                  })}
                </span>
              </LegendItem>
            ) : null}
          </Legend>
        ) : undefined
      }
    >
      {chart ? (
        <div ref={measureRef} className={chartText.measure}>
          {stacked ? <p className={chartText.note}>{t('chart.ticks.stacked')}</p> : null}
          {width === null ? (
            <PlotPlaceholder />
          ) : (
            <DayChart
              testId="pulse"
              label={t('dashboard.chart.pulseLabel', {
                mode: dashboard.chart.mode,
                from: fmt.localDate(dashboard.fromDate),
                through: fmt.localDate(dashboard.throughDate),
              })}
              hint={t('chart.ticks.hint')}
              range={dashboard}
              layout={layout}
              width={width}
              labelWidth={Y_LABEL_WIDTH}
              scale={valueAxis([
                ...values.map((value) => value.value),
                ...(meanValue === null ? [] : [meanValue]),
              ])}
              formatTick={(tick) => fmt.count(tick)}
              unit={bpm}
              means={meanValue === null ? [] : [{ key: 'pulse', value: meanValue, line: 'dashed' }]}
              marks={marks.map((mark) => ({ ...mark, centreValue: mark.value }))}
              markWidth={tickWidth}
              readout={(value) =>
                value.occurredAt
                  ? t.rich('chart.ticks.readoutPulseReading', {
                      ...readingValues(value, value.occurredAt),
                      value: strong,
                    })
                  : t.rich('chart.ticks.readoutPulseDay', { ...dayValues(value), value: strong })
              }
              announce={(value) =>
                value.occurredAt
                  ? t.markup('chart.ticks.readoutPulseReading', {
                      ...readingValues(value, value.occurredAt),
                      value: plain,
                    })
                  : t.markup('chart.ticks.readoutPulseDay', { ...dayValues(value), value: plain })
              }
              renderMark={(value, geometry, chosen) => (
                <ValueTick
                  geometry={geometry}
                  value={value.value}
                  chosen={chosen}
                  data={{ 'data-value': value.text }}
                />
              )}
            />
          )}
        </div>
      ) : (
        <p>
          {dashboard.chart.points.length === 0
            ? t('dashboard.chart.noPulse')
            : t('dashboard.chart.noPulseOptional')}
        </p>
      )}
    </ChartCard>
  );
}
