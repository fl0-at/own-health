import { useId, type ReactNode } from 'react';

import styles from './kpi-card.module.css';

export interface KpiCardProps {
  readonly label: string;
  /** The headline figure; measurements use tabular numerals. */
  readonly value: ReactNode;
  readonly unit?: string | undefined;
  readonly testId?: string | undefined;
  /** Supporting lines below the value (sample counts, pulse, time). */
  readonly children?: ReactNode;
  /** Optional `Sparkline`, always paired with a text equivalent. */
  readonly trend?: ReactNode;
  readonly emphasis?: boolean | undefined;
}

/** One key figure of the dashboard, with optional detail and trend context. */
export function KpiCard({ label, value, unit, testId, children, trend, emphasis }: KpiCardProps) {
  const labelId = useId();
  return (
    <section
      className={emphasis ? `${styles.card} ${styles.emphasis}` : styles.card}
      aria-labelledby={labelId}
    >
      <h3 id={labelId} className={styles.label}>
        {label}
      </h3>
      <p className={styles.value}>
        <span className={styles.figure} data-testid={testId}>
          {value}
        </span>
        {unit ? <span className={styles.unit}> {unit}</span> : null}
      </p>
      {children ? <div className={styles.detail}>{children}</div> : null}
      {trend}
    </section>
  );
}
