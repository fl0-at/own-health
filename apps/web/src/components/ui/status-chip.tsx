import type { ReactNode } from 'react';

import styles from './status-chip.module.css';

export interface StatusChipProps {
  /** The full meaning, in words. The chip never relies on colour or the icon alone. */
  readonly children: ReactNode;
  readonly icon?: ReactNode;
}

/**
 * A neutral, non-interactive label describing the state of the data shown,
 * for example "Individual readings" or "Daily averages". It deliberately has
 * no colour variants: OwnHealth never encodes clinical meaning in colour.
 */
export function StatusChip({ children, icon }: StatusChipProps) {
  return (
    <span className={styles.chip}>
      {icon}
      <span>{children}</span>
    </span>
  );
}
