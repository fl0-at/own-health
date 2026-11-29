import { useId, type ReactNode } from 'react';

import styles from './chart-card.module.css';

export interface ChartCardProps {
  readonly title: string;
  /** A `StatusChip` naming what the points are (individual readings or daily averages). */
  readonly status?: ReactNode | undefined;
  /** One sentence on how to read the chart; shown only while a chart is drawn. */
  readonly description?: string | undefined;
  readonly legend?: ReactNode | undefined;
  /** The chart, or the designed empty text when there is nothing to draw. */
  readonly children: ReactNode;
  readonly className?: string | undefined;
}

/** A titled card holding one chart with its status, reading guide and legend. */
export function ChartCard({
  title,
  status,
  description,
  legend,
  children,
  className,
}: ChartCardProps) {
  const titleId = useId();
  return (
    <section
      className={className ? `${styles.card} ${className}` : styles.card}
      aria-labelledby={titleId}
    >
      <div className={styles.header}>
        <h3 id={titleId} className={styles.title}>
          {title}
        </h3>
        {status}
      </div>
      {description ? <p className={styles.description}>{description}</p> : null}
      {legend ? <div className={styles.legend}>{legend}</div> : null}
      <div className={styles.body}>{children}</div>
    </section>
  );
}
