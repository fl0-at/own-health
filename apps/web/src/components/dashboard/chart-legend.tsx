'use client';

import type { ReactNode } from 'react';
import { useTranslations } from 'use-intl';

import { useFormatters } from '../i18n/formatters';
import { unitLabel } from '../i18n/unit-label';
import { seriesText, type SeriesStyle } from './chart-series';
import styles from './chart-legend.module.css';

export interface LegendEntry {
  readonly series: SeriesStyle;
  /** Exact canonical mean text and sample count when a mean line is drawn. */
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
  const t = useTranslations();
  const fmt = useFormatters();
  const muted = (chunks: ReactNode) => <span className={styles.muted}>{chunks}</span>;
  return (
    <ul className={styles.legend} aria-label={t('chart.legend')}>
      {entries.map(({ series, mean }) => (
        <li key={series.key} className={`${styles.item} ${styles[series.key]}`}>
          <span className={styles.series}>
            <svg className={styles.swatch} viewBox="0 0 14 14" aria-hidden="true" focusable="false">
              <MarkerSwatch marker={series.marker} />
            </svg>
            <span>
              {t.rich('chart.legendSeries', {
                series: seriesText(series.key, t).label,
                marker: seriesText(series.key, t).marker,
                muted,
              })}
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
                {t.rich('chart.legendMean', {
                  value: fmt.decimal(mean.text),
                  unit: unitLabel(series.unit, 'application', t),
                  count: fmt.count(mean.sampleCount),
                  line: series.meanLine,
                  muted,
                })}
              </span>
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
