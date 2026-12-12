import styles from './sparkline.module.css';

/**
 * Small, decorative trend context for a KPI card. The SVG is hidden from
 * assistive technology; `summary` is its text equivalent and is always
 * rendered (visually hidden). Missing days stay visible as gaps or baseline
 * ticks, nothing is interpolated, and every distinction is made by shape
 * (bar height, round versus square markers, dashed versus dotted lines):
 * marks use the one data colour, mean lines the neutral mean-line colour.
 */

export interface SparkPoint {
  /** Horizontal position from 0 (range start) to 1 (range end). */
  readonly x: number;
  readonly y: number;
}

export interface SparkSeries {
  readonly tone: 'systolic' | 'diastolic' | 'pulse';
  readonly marker: 'round' | 'square';
  readonly meanLine: 'dashed' | 'dotted';
  readonly points: readonly SparkPoint[];
  /** Chart projection of the exact mean; null hides the line. */
  readonly mean: number | null;
}

export type SparklineProps =
  | {
      /** One bar per day; zero is drawn as a short baseline tick. */
      readonly kind: 'bars';
      readonly values: readonly number[];
      readonly summary: string;
    }
  | {
      /** One cell per day: a full bar when true, a baseline tick when false. */
      readonly kind: 'presence';
      readonly values: readonly boolean[];
      readonly summary: string;
    }
  | {
      readonly kind: 'points';
      readonly series: readonly SparkSeries[];
      readonly summary: string;
    };

const HEIGHT = 32;
const TICK = 2;

function Slots({ values }: { readonly values: readonly number[] }) {
  const max = Math.max(1, ...values);
  return values.map((value, index) => {
    const height = value === 0 ? TICK : Math.max(TICK * 2, (value / max) * HEIGHT);
    return (
      <rect
        key={index}
        className={value === 0 ? styles.tick : styles.bar}
        x={index + 0.15}
        y={HEIGHT - height}
        width={0.7}
        height={height}
      />
    );
  });
}

function Points({ series }: { readonly series: readonly SparkSeries[] }) {
  const values = series.flatMap((entry) => [
    ...entry.points.map((point) => point.y),
    ...(entry.mean === null ? [] : [entry.mean]),
  ]);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  // Keep markers clear of the top and bottom edges.
  const y = (value: number) => 3 + (1 - (value - min) / span) * (HEIGHT - 6);
  return series.map((entry) => (
    <g key={entry.tone} className={styles[entry.tone]}>
      {entry.mean === null ? null : (
        <line
          className={entry.meanLine === 'dashed' ? styles.dashed : styles.dotted}
          x1={0}
          x2={100}
          y1={y(entry.mean)}
          y2={y(entry.mean)}
        />
      )}
      <path
        className={entry.marker === 'round' ? styles.round : styles.square}
        d={entry.points
          .map((point) => `M${(point.x * 100).toFixed(2)} ${y(point.y).toFixed(2)}h0`)
          .join('')}
      />
    </g>
  ));
}

export function Sparkline(props: SparklineProps) {
  let width: number;
  let content;
  switch (props.kind) {
    case 'bars':
      width = props.values.length;
      content = <Slots values={props.values} />;
      break;
    case 'presence':
      width = props.values.length;
      content = <Slots values={props.values.map((logged) => (logged ? 1 : 0))} />;
      break;
    case 'points':
      width = 100;
      content = <Points series={props.series} />;
      break;
  }
  return (
    <div className={styles.root}>
      <svg
        className={styles.svg}
        viewBox={`0 0 ${String(width)} ${String(HEIGHT)}`}
        preserveAspectRatio="none"
        aria-hidden="true"
        focusable="false"
      >
        {content}
      </svg>
      <p className="visually-hidden">{props.summary}</p>
    </div>
  );
}
