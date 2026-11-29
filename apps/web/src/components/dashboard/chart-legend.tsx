import type { SeriesStyle } from './chart-series';
import styles from './chart-legend.module.css';

export interface LegendEntry {
  readonly series: SeriesStyle;
  /** Exact mean text and sample count when a mean line is drawn. */
  readonly mean: { readonly text: string; readonly sampleCount: number } | null;
}

function MarkerSwatch({ marker }: { readonly marker: SeriesStyle['marker'] }) {
  switch (marker) {
    case 'triangle':
      return <path d="M7 2 L12.5 12 H1.5 Z" />;
    case 'circle':
      return <circle className={styles.hollow} cx="7" cy="7" r="4.5" />;
    case 'diamond':
      return <path d="M7 1.5 L12.5 7 L7 12.5 L1.5 7 Z" />;
  }
}

/**
 * The chart legend as plain HTML text. Each entry names the marker shape and
 * the mean-line style in words; the swatches only repeat what the text says.
 */
export function ChartLegend({ entries }: { readonly entries: readonly LegendEntry[] }) {
  return (
    <ul className={styles.legend} aria-label="Chart legend">
      {entries.map(({ series, mean }) => (
        <li key={series.key} className={`${styles.item} ${styles[series.key]}`}>
          <span className={styles.series}>
            <svg className={styles.swatch} viewBox="0 0 14 14" aria-hidden="true" focusable="false">
              <MarkerSwatch marker={series.marker} />
            </svg>
            <span>
              {series.label} <span className={styles.muted}>({series.markerText})</span>
            </span>
          </span>
          {mean ? (
            <span className={styles.series}>
              <svg
                className={styles.swatch}
                viewBox="0 0 20 14"
                aria-hidden="true"
                focusable="false"
              >
                <line
                  className={series.meanLine === 'dashed' ? styles.dashed : styles.dotted}
                  x1="1"
                  x2="19"
                  y1="7"
                  y2="7"
                />
              </svg>
              <span className={styles.numeric}>
                Mean {mean.text} {series.unit}{' '}
                <span className={styles.muted}>
                  (n={mean.sampleCount}, {series.meanLine} line)
                </span>
              </span>
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
