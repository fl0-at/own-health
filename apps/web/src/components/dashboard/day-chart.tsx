'use client';

import type { DashboardResponse } from '@ownhealth/contracts';
import { getLocalDateRange, listLocalDates } from '@ownhealth/domain';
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
import { barLeft, type BarLayout, type DaySlot } from './bar-layout';
import styles from './day-chart.module.css';

/**
 * The shared frame of every chart (docs/design-system.md): one slot per local day of the
 * range, value grid and labels, neutral mean lines, a readout row naming the latest or
 * selected mark exactly, and one tab stop with arrow keys. Each chart draws its own
 * marks. The drawing is `aria-hidden`; the readout, the legend and the data table carry
 * the values as text.
 */

/** Space kept right of the plot, above it, and below it for the date labels. */
const PLOT_END_PADDING = 8;
const PLOT_TOP = 10;
const X_LABEL_SPACE = 28;
/** Gap between a selected mark and its ring. */
export const SELECTION_OFFSET = 3;
const PAGE_DAYS = 7;

export function plotHeightFor(width: number): number {
  return width < 480 ? 196 : 240;
}

/** Width of the plot area of a chart `width` pixels wide with value labels `labelWidth` wide. */
export function plotWidthFor(width: number | null, labelWidth: number): number {
  return Math.max(0, (width ?? 0) - labelWidth - PLOT_END_PADDING);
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

/** The width of an element, followed as it resizes; null until measured. */
export function useWidth(): [RefObject<HTMLDivElement | null>, number | null] {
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

/** Holds the chart's place until its width is known, so the card does not jump. */
export function PlotPlaceholder() {
  return <div style={{ height: plotHeightFor(0) + PLOT_TOP + X_LABEL_SPACE }} />;
}

/** One drawn mark: its slot, and the value at its centre for pointer hits. */
export interface DayMark extends DaySlot {
  readonly key: string;
  readonly centreValue: number;
}

export interface MeanMark {
  readonly key: string;
  readonly value: number;
  readonly line: 'dashed' | 'dotted';
}

/** Where a mark goes: its left edge and width in pixels, and the value scale. */
export interface MarkGeometry {
  readonly left: number;
  readonly width: number;
  readonly y: (value: number) => number;
}

export interface DayChartProps<M extends DayMark> {
  /** Prefix of the test ids: `<id>-chart`, `<id>-readout`, `<id>-baseline`. */
  readonly testId: string;
  /** Accessible name of the chart group. */
  readonly label: string;
  /** How to move through the marks; read after the name. */
  readonly hint: string;
  readonly range: Pick<DashboardResponse, 'fromDate' | 'throughDate' | 'timeZone'>;
  readonly layout: BarLayout;
  readonly width: number;
  readonly labelWidth: number;
  readonly scale: { readonly domain: readonly [number, number]; readonly ticks: readonly number[] };
  readonly formatTick: (value: number) => string;
  /** The unit, shown above the value labels. */
  readonly unit: string;
  readonly means: readonly MeanMark[];
  /** Marks in reading order: by day, then by time. */
  readonly marks: readonly M[];
  /** Width a mark is drawn and hit at; defaults to the layout's bar width. */
  readonly markWidth?: number;
  readonly readout: (mark: M) => ReactNode;
  /** The readout as plain text, for the live region. */
  readonly announce: (mark: M) => string;
  readonly renderMark: (mark: M, geometry: MarkGeometry, chosen: boolean) => ReactNode;
  /** Drawn under the marks and never selected, such as placeholders for days without data. */
  readonly decorations?: (slot: (dayIndex: number) => MarkGeometry) => ReactNode;
  readonly dataShows?: string;
}

export function DayChart<M extends DayMark>({
  testId,
  label,
  hint,
  range,
  layout,
  width,
  labelWidth,
  scale,
  formatTick,
  unit,
  means,
  marks,
  markWidth = layout.barWidth,
  readout,
  announce,
  renderMark,
  decorations,
  dataShows,
}: DayChartProps<M>) {
  const t = useTranslations();
  const fmt = useFormatters();
  const hintId = useId();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  const plotWidth = plotWidthFor(width, labelWidth);
  const plotHeight = plotHeightFor(width);
  const [low, high] = scale.domain;
  const y = (value: number) => PLOT_TOP + plotHeight * (1 - (value - low) / (high - low || 1));
  const x = (offset: number) => labelWidth + offset;
  const bottom = PLOT_TOP + plotHeight;
  const leftOf = (mark: DayMark) =>
    barLeft(layout, mark.dayIndex, mark.index, mark.count) + (layout.barWidth - markWidth) / 2;

  const latest = marks.length - 1;
  const found = selectedKey === null ? -1 : marks.findIndex((mark) => mark.key === selectedKey);
  const current = found >= 0 ? found : latest;
  const isSelected = found >= 0;

  function select(index: number | null, speak: boolean): void {
    const mark = index === null ? undefined : marks[index];
    setSelectedKey(mark ? mark.key : null);
    if (speak) {
      const shown = mark ?? marks[latest];
      setAnnouncement(shown ? announce(shown) : '');
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const mark = marks[current];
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
        const target = (mark?.dayIndex ?? 0) - PAGE_DAYS;
        const index = marks.findLastIndex((candidate) => candidate.dayIndex <= target);
        next = index >= 0 ? index : 0;
        break;
      }
      case 'PageDown': {
        const target = (mark?.dayIndex ?? 0) + PAGE_DAYS;
        const index = marks.findIndex((candidate) => candidate.dayIndex >= target);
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

  /** The mark nearest the pointer across; stacked marks are told apart by height. */
  function nearest(event: PointerEvent<SVGSVGElement>): number {
    const box = event.currentTarget.getBoundingClientRect();
    const across = event.clientX - box.left - labelWidth;
    const down = event.clientY - box.top;
    let best = 0;
    let bestAcross = Number.POSITIVE_INFINITY;
    let bestDown = Number.POSITIVE_INFINITY;
    marks.forEach((mark, index) => {
      const gapAcross = Math.round(Math.abs(leftOf(mark) + markWidth / 2 - across));
      const gapDown = Math.abs(y(mark.centreValue) - down);
      if (gapAcross < bestAcross || (gapAcross === bestAcross && gapDown < bestDown)) {
        bestAcross = gapAcross;
        bestDown = gapDown;
        best = index;
      }
    });
    return best;
  }

  const dateList = listLocalDates(range.fromDate, range.throughDate);
  const includeYear = range.fromDate.slice(0, 4) !== range.throughDate.slice(0, 4);
  const dates = labelDays(dateList.length, plotWidth).map((dayIndex) => {
    const local = dateList[dayIndex] ?? range.fromDate;
    const start = getLocalDateRange(local, local, range.timeZone).startInclusive;
    return { dayIndex, text: fmt.dateTick(Date.parse(start), range.timeZone, includeYear) };
  });
  const shown = marks[current];

  return (
    <div
      className={styles.plot}
      role="group"
      aria-label={label}
      aria-describedby={hintId}
      tabIndex={0}
      onKeyDown={onKeyDown}
      data-testid={`${testId}-chart`}
      data-shows={dataShows}
    >
      <p id={hintId} className="visually-hidden">
        {hint}
      </p>
      <p className={styles.readout} data-testid={`${testId}-readout`}>
        <span className={isSelected ? styles.selectedLabel : styles.readoutLabel}>
          {isSelected ? t('chart.bars.selected') : t('chart.bars.latest')}
        </span>{' '}
        {shown ? readout(shown) : null}
      </p>
      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
      <p className={styles.unit} aria-hidden="true">
        {unit}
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
        {scale.ticks.map((tick) => (
          <g key={tick}>
            <line className={styles.grid} x1={x(0)} x2={x(plotWidth)} y1={y(tick)} y2={y(tick)} />
            <text
              className={styles.tick}
              x={labelWidth - 8}
              y={y(tick)}
              dy="0.32em"
              textAnchor="end"
            >
              {formatTick(tick)}
            </text>
          </g>
        ))}
        <line
          className={styles.baseline}
          x1={x(0)}
          x2={x(plotWidth)}
          y1={bottom}
          y2={bottom}
          data-testid={`${testId}-baseline`}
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
        {means.map(({ key, value, line }) => (
          <line
            key={key}
            className={line === 'dashed' ? styles.dashed : styles.dotted}
            x1={x(0)}
            x2={x(plotWidth)}
            y1={y(value)}
            y2={y(value)}
            data-testid={`mean-${key}`}
          />
        ))}
        {decorations?.((dayIndex) => ({
          left: x(leftOf({ key: '', centreValue: 0, dayIndex, index: 0, count: 1 })),
          width: markWidth,
          y,
        }))}
        {marks.map((mark, index) => (
          <g key={mark.key}>
            {renderMark(
              mark,
              { left: x(leftOf(mark)), width: markWidth, y },
              isSelected && index === current,
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

/** The accent ring around a selected mark, so selection never rests on colour alone. */
export function SelectionRing({
  x,
  y,
  width,
  height,
  radius,
}: {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}) {
  return (
    <rect
      className={styles.ring}
      data-testid="selection-ring"
      x={x - SELECTION_OFFSET}
      y={y - SELECTION_OFFSET}
      width={width + 2 * SELECTION_OFFSET}
      height={height + 2 * SELECTION_OFFSET}
      rx={radius + SELECTION_OFFSET}
    />
  );
}

/** Thickness of a value tick. */
const TICK_HEIGHT = 2;

/**
 * A value as a short horizontal tick (pulse, numeric, weight) in `dataInk`; selected, it
 * takes the accent and a ring. `data` lands on the mark's group for tests and tools.
 */
export function ValueTick({
  geometry,
  value,
  chosen,
  data,
}: {
  readonly geometry: MarkGeometry;
  readonly value: number;
  readonly chosen: boolean;
  readonly data?: Readonly<Record<`data-${string}`, string | number | boolean>>;
}) {
  const top = geometry.y(value) - TICK_HEIGHT / 2;
  return (
    <g {...data} data-testid={chosen ? 'selected-mark' : undefined}>
      {chosen ? (
        <SelectionRing
          x={geometry.left}
          y={top}
          width={geometry.width}
          height={TICK_HEIGHT}
          radius={0}
        />
      ) : null}
      <rect
        className={chosen ? `${styles.valueTick} ${styles.chosen}` : styles.valueTick}
        x={geometry.left}
        y={top}
        width={geometry.width}
        height={TICK_HEIGHT}
      />
    </g>
  );
}

/** One legend line: an `aria-hidden` swatch that repeats what the text says. */
export function LegendItem({
  swatch,
  wide = false,
  children,
}: {
  readonly swatch: ReactNode;
  readonly wide?: boolean;
  readonly children: ReactNode;
}) {
  return (
    <li className={styles.legendItem}>
      <svg
        className={styles.swatch}
        viewBox={wide ? '0 0 20 14' : '0 0 14 14'}
        aria-hidden="true"
        focusable="false"
      >
        {swatch}
      </svg>
      {children}
    </li>
  );
}

export function Legend({ children }: { readonly children: ReactNode }) {
  const t = useTranslations();
  return (
    <ul className={styles.legend} aria-label={t('chart.legend')}>
      {children}
    </ul>
  );
}

/** Legend swatches: a mean line, a value tick, a bar and an outlined zero square. */
export function MeanSwatch({ line }: { readonly line: 'dashed' | 'dotted' }) {
  return (
    <line
      className={line === 'dashed' ? styles.dashed : styles.dotted}
      x1="1"
      x2="19"
      y1="7"
      y2="7"
    />
  );
}

export function TickSwatch() {
  return <rect className={styles.valueTick} x="3" y="6" width="8" height="2" />;
}

/** Shared text styles for legend and readout parts. */
export const chartText = {
  muted: styles.muted,
  numeric: styles.numeric,
  value: styles.value,
  note: styles.note,
  measure: styles.measure,
} as const;
