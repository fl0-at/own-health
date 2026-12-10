'use client';

import type { DashboardResponse } from '@ownhealth/contracts';
import {
  formatExactMean,
  getLocalDateRange,
  listLocalDates,
  type ExactMean,
} from '@ownhealth/domain';
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { useTranslations } from 'use-intl';

import { useFormatters } from '../i18n/formatters';
import { unitLabel } from '../i18n/unit-label';
import { StatusChip } from '../ui/status-chip';
import { barLeft, pressureBars, type PressureBar } from './bar-layout';
import { ChartCard } from './chart-card';
import { meanLineValue, valueAxis } from './dashboard-data';
import styles from './pressure-bar-chart.module.css';

/** Width of the value labels left of the plot, and space kept right of it. */
const Y_LABEL_WIDTH = 40;
const PLOT_END_PADDING = 8;
const PLOT_TOP = 10;
const X_LABEL_SPACE = 28;
/** Bars shorter than this are drawn this tall, centred on their values. */
const MIN_BAR_HEIGHT = 4;
const SELECTION_OFFSET = 3;
const PAGE_DAYS = 7;

function plotHeightFor(width: number): number {
  return width < 480 ? 196 : 240;
}

/** Evenly spaced day indices for the date labels: 3 on narrow plots, 5 otherwise. */
function labelDays(dayCount: number, plotWidth: number): number[] {
  const wanted = Math.min(dayCount, plotWidth < 260 ? 3 : 5);
  if (wanted <= 1) return [0];
  const days = new Set<number>();
  for (let index = 0; index < wanted; index += 1) {
    days.add(Math.round((index * (dayCount - 1)) / (wanted - 1)));
  }
  return [...days];
}

function useWidth(): [RefObject<HTMLDivElement | null>, number | null] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.getBoundingClientRect().width));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

interface MeanLine {
  readonly key: 'systolic' | 'diastolic';
  readonly mean: ExactMean;
  readonly value: number;
}

/**
 * Blood pressure as bars (docs/ui-rework.md): one bar per reading from diastolic at the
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
  const plotWidth = Math.max(0, (width ?? 0) - Y_LABEL_WIDTH - PLOT_END_PADDING);
  const { shows, layout, bars } = pressureBars(dashboard, plotWidth);
  const empty = dashboard.chart.points.length === 0;
  const mmHg = unitLabel('mmHg', 'application', t);
  const from = fmt.localDate(dashboard.fromDate);
  const through = fmt.localDate(dashboard.throughDate);
  const outlined = bars.some((bar) => bar.diastolic >= bar.systolic);
  const fellBack = dashboard.chart.mode === 'raw' && shows === 'days';

  const means: MeanLine[] = (['systolic', 'diastolic'] as const).flatMap((key) => {
    const mean =
      key === 'systolic' ? dashboard.summary.systolicMean : dashboard.summary.diastolicMean;
    const value = meanLineValue(mean);
    return mean && value !== null ? [{ key, mean, value }] : [];
  });

  const legend = empty ? undefined : (
    <ul className={styles.legend} aria-label={t('chart.legend')}>
      <li className={styles.legendItem}>
        <svg className={styles.swatch} viewBox="0 0 14 14" aria-hidden="true" focusable="false">
          <rect className={styles.keyBar} x="5" y="1" width="4" height="12" rx="1" />
        </svg>
        <span>{shows === 'days' ? t('chart.bars.keyDays') : t('chart.bars.keyReadings')}</span>
      </li>
      {means.map(({ key, mean }) => (
        <li key={key} className={styles.legendItem}>
          <svg className={styles.swatch} viewBox="0 0 20 14" aria-hidden="true" focusable="false">
            <line
              className={key === 'systolic' ? styles.dashed : styles.dotted}
              x1="1"
              x2="19"
              y1="7"
              y2="7"
            />
          </svg>
          <span className={styles.numeric}>
            {t.rich(key === 'systolic' ? 'chart.bars.meanSystolic' : 'chart.bars.meanDiastolic', {
              value: fmt.decimal(formatExactMean(mean) ?? ''),
              unit: mmHg,
              count: fmt.count(mean.sampleCount),
              muted: (chunks: ReactNode) => <span className={styles.muted}>{chunks}</span>,
            })}
          </span>
        </li>
      ))}
      {outlined ? (
        <li className={styles.legendItem}>
          <svg className={styles.swatch} viewBox="0 0 14 14" aria-hidden="true" focusable="false">
            <rect
              className={styles.keyOutlined}
              x="4.75"
              y="3.75"
              width="4.5"
              height="6.5"
              rx="1"
            />
          </svg>
          <span>
            {shows === 'days' ? t('chart.bars.outlinedDay') : t('chart.bars.outlinedReading')}
          </span>
        </li>
      ) : null}
    </ul>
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
            ? t('dashboard.chart.pressureDescriptionDaily')
            : t('dashboard.chart.pressureDescriptionRaw')
      }
      legend={legend}
    >
      {empty ? (
        <p>{t('dashboard.chart.noPressure')}</p>
      ) : (
        <div ref={measureRef} className={styles.measure}>
          {fellBack ? <p className={styles.note}>{t('chart.bars.dailyFallback')}</p> : null}
          {width === null ? (
            <div style={{ height: plotHeightFor(0) + PLOT_TOP + X_LABEL_SPACE }} />
          ) : (
            <BarPlot
              dashboard={dashboard}
              bars={bars}
              layout={layout}
              shows={shows}
              means={means}
              width={width}
              plotWidth={plotWidth}
              label={t('dashboard.chart.pressureLabel', {
                mode: shows === 'days' ? 'daily_average' : 'raw',
                from,
                through,
              })}
            />
          )}
        </div>
      )}
    </ChartCard>
  );
}

function BarPlot({
  dashboard,
  bars,
  layout,
  shows,
  means,
  width,
  plotWidth,
  label,
}: {
  readonly dashboard: DashboardResponse;
  readonly bars: readonly PressureBar[];
  readonly layout: ReturnType<typeof pressureBars>['layout'];
  readonly shows: 'readings' | 'days';
  readonly means: readonly MeanLine[];
  readonly width: number;
  readonly plotWidth: number;
  readonly label: string;
}) {
  const t = useTranslations();
  const fmt = useFormatters();
  const hintId = useId();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const mmHg = unitLabel('mmHg', 'application', t);
  const bpm = unitLabel('bpm', 'application', t);

  const plotHeight = plotHeightFor(width);
  const axis = valueAxis([
    ...bars.flatMap((bar) => [bar.systolic, bar.diastolic]),
    ...means.map((mean) => mean.value),
  ]);
  const [low, high] = axis.domain;
  const y = (value: number) => PLOT_TOP + plotHeight * (1 - (value - low) / (high - low || 1));
  const x = (offset: number) => Y_LABEL_WIDTH + offset;
  const bottom = PLOT_TOP + plotHeight;

  const latest = bars.length - 1;
  const found = selectedKey === null ? -1 : bars.findIndex((bar) => bar.key === selectedKey);
  const current = found >= 0 ? found : latest;
  const isSelected = found >= 0;

  function readout(bar: PressureBar): ReactNode {
    const value = (chunks: ReactNode) => <strong className={styles.value}>{chunks}</strong>;
    return bar.occurredAt
      ? t.rich('chart.bars.readoutReading', {
          time: fmt.instant(bar.occurredAt, dashboard.timeZone, true),
          systolic: fmt.decimal(bar.text.systolic),
          diastolic: fmt.decimal(bar.text.diastolic),
          unit: mmHg,
          hasPulse: bar.text.pulse === null ? 'no' : 'yes',
          pulse: bar.text.pulse === null ? '' : fmt.decimal(bar.text.pulse),
          pulseUnit: bpm,
          value,
        })
      : t.rich('chart.bars.readoutDay', {
          date: fmt.localDate(bar.localDate),
          systolic: fmt.decimal(bar.text.systolic),
          diastolic: fmt.decimal(bar.text.diastolic),
          unit: mmHg,
          count: bar.readingCount,
          value,
        });
  }

  function plainReadout(bar: PressureBar): string {
    return bar.occurredAt
      ? t.markup('chart.bars.readoutReading', {
          time: fmt.instant(bar.occurredAt, dashboard.timeZone, true),
          systolic: fmt.decimal(bar.text.systolic),
          diastolic: fmt.decimal(bar.text.diastolic),
          unit: mmHg,
          hasPulse: bar.text.pulse === null ? 'no' : 'yes',
          pulse: bar.text.pulse === null ? '' : fmt.decimal(bar.text.pulse),
          pulseUnit: bpm,
          value: (chunks) => chunks,
        })
      : t.markup('chart.bars.readoutDay', {
          date: fmt.localDate(bar.localDate),
          systolic: fmt.decimal(bar.text.systolic),
          diastolic: fmt.decimal(bar.text.diastolic),
          unit: mmHg,
          count: bar.readingCount,
          value: (chunks) => chunks,
        });
  }

  function select(index: number | null, announce: boolean): void {
    const bar = index === null ? undefined : bars[index];
    setSelectedKey(bar ? bar.key : null);
    if (announce) {
      const shown = bar ?? bars[latest];
      setAnnouncement(shown ? plainReadout(shown) : '');
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const bar = bars[current];
    let next: number | null | undefined;
    switch (event.key) {
      case 'ArrowLeft':
        next = Math.max(0, current - 1);
        break;
      case 'ArrowRight':
        next = Math.min(latest, current + 1);
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = latest;
        break;
      case 'PageUp': {
        const target = (bar?.dayIndex ?? 0) - PAGE_DAYS;
        const index = bars.findLastIndex((candidate) => candidate.dayIndex <= target);
        next = index >= 0 ? index : 0;
        break;
      }
      case 'PageDown': {
        const target = (bar?.dayIndex ?? 0) + PAGE_DAYS;
        const index = bars.findIndex((candidate) => candidate.dayIndex >= target);
        next = index >= 0 ? index : latest;
        break;
      }
      case 'Escape':
        if (!isSelected) return;
        next = null;
        break;
      default:
        return;
    }
    event.preventDefault();
    select(next, true);
  }

  function nearest(event: PointerEvent<SVGSVGElement>): number {
    const box = event.currentTarget.getBoundingClientRect();
    const offset = event.clientX - box.left - Y_LABEL_WIDTH;
    let best = 0;
    let distance = Number.POSITIVE_INFINITY;
    bars.forEach((bar, index) => {
      const centre = barLeft(layout, bar.dayIndex, bar.index, bar.count) + layout.barWidth / 2;
      const gap = Math.abs(centre - offset);
      if (gap < distance) {
        distance = gap;
        best = index;
      }
    });
    return best;
  }

  const dateList = listLocalDates(dashboard.fromDate, dashboard.throughDate);
  const days = labelDays(dateList.length, plotWidth);
  const includeYear = dashboard.fromDate.slice(0, 4) !== dashboard.throughDate.slice(0, 4);
  const dates = days.map((dayIndex) => {
    const local = dateList[dayIndex] ?? dashboard.fromDate;
    const start = getLocalDateRange(local, local, dashboard.timeZone).startInclusive;
    return { dayIndex, text: fmt.dateTick(Date.parse(start), dashboard.timeZone, includeYear) };
  });
  const shown = bars[current];

  return (
    <div
      className={styles.plot}
      role="group"
      aria-label={label}
      aria-describedby={hintId}
      tabIndex={0}
      onKeyDown={onKeyDown}
      data-testid="pressure-chart"
      data-shows={shows}
    >
      <p id={hintId} className="visually-hidden">
        {t('chart.bars.hint')}
      </p>
      <p className={styles.readout} data-testid="pressure-readout">
        <span className={isSelected ? styles.selectedLabel : styles.readoutLabel}>
          {isSelected ? t('chart.bars.selected') : t('chart.bars.latest')}
        </span>{' '}
        {shown ? readout(shown) : null}
      </p>
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
      <p className={styles.unit} aria-hidden="true">
        {mmHg}
      </p>
      <svg
        className={styles.svg}
        width={width}
        height={bottom + X_LABEL_SPACE}
        aria-hidden="true"
        focusable="false"
        onPointerMove={(event) => select(nearest(event), false)}
        onPointerDown={(event) => select(nearest(event), false)}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') select(null, false);
        }}
      >
        {axis.ticks.map((tick) => (
          <g key={tick}>
            <line className={styles.grid} x1={x(0)} x2={x(plotWidth)} y1={y(tick)} y2={y(tick)} />
            <text
              className={styles.tick}
              x={Y_LABEL_WIDTH - 8}
              y={y(tick)}
              dy="0.32em"
              textAnchor="end"
            >
              {fmt.count(tick)}
            </text>
          </g>
        ))}
        <line
          className={styles.baseline}
          x1={x(0)}
          x2={x(plotWidth)}
          y1={bottom}
          y2={bottom}
          data-testid="pressure-baseline"
        />
        {dates.map(({ dayIndex, text }, position) => {
          const first = position === 0;
          const last = position === dates.length - 1 && dates.length > 1;
          const centre = x((dayIndex + 0.5) * layout.slot);
          return (
            <text
              key={dayIndex}
              className={styles.tick}
              x={first ? x(0) : last ? x(plotWidth) : centre}
              y={bottom + 18}
              textAnchor={first ? 'start' : last ? 'end' : 'middle'}
            >
              {text}
            </text>
          );
        })}
        {means.map(({ key, value }) => (
          <line
            key={key}
            className={key === 'systolic' ? styles.dashed : styles.dotted}
            x1={x(0)}
            x2={x(plotWidth)}
            y1={y(value)}
            y2={y(value)}
            data-testid={`mean-${key}`}
          />
        ))}
        {bars.map((bar, index) => {
          const left = x(barLeft(layout, bar.dayIndex, bar.index, bar.count));
          const top = y(Math.max(bar.systolic, bar.diastolic));
          const end = y(Math.min(bar.systolic, bar.diastolic));
          const tall = Math.max(end - top, MIN_BAR_HEIGHT);
          const start = end - top < MIN_BAR_HEIGHT ? (top + end - MIN_BAR_HEIGHT) / 2 : top;
          const reversed = bar.diastolic >= bar.systolic;
          const chosen = isSelected && index === current;
          const radius = layout.barWidth <= 4 ? 1 : 2;
          return (
            <g key={bar.key}>
              {chosen ? (
                <rect
                  className={styles.ring}
                  data-testid="selection-ring"
                  x={left - SELECTION_OFFSET}
                  y={start - SELECTION_OFFSET}
                  width={layout.barWidth + 2 * SELECTION_OFFSET}
                  height={tall + 2 * SELECTION_OFFSET}
                  rx={radius + SELECTION_OFFSET}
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
                width={layout.barWidth}
                height={tall}
                rx={radius}
                data-testid="pressure-bar"
                data-selected={chosen ? 'true' : undefined}
                data-systolic={bar.text.systolic}
                data-diastolic={bar.text.diastolic}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
