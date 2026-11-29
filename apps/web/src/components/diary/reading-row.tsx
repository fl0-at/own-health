import type { BloodPressureEntry } from '@ownhealth/contracts';
import type { ReactNode } from 'react';

import { formatInstant } from '../format';
import styles from './reading-row.module.css';

export interface ReadingRowProps {
  readonly entry: BloodPressureEntry;
  /** Display time zone; null while it is still being detected. */
  readonly timeZone: string | null;
  /** Row actions (history only). The compact dashboard row has none. */
  readonly actions?: ReactNode;
}

/** One blood-pressure reading: values first, then when it was measured. */
export function ReadingRow({ entry, timeZone, actions }: ReadingRowProps) {
  return (
    <div className={styles.row}>
      <div className={styles.main}>
        <p className={styles.values}>
          <span className={styles.pressure}>
            {entry.systolicMmhg}/{entry.diastolicMmhg}
          </span>{' '}
          <span className={styles.unit}>mmHg</span>
          <span className={styles.pulse}>
            {entry.pulseBpm === null ? 'Pulse not recorded' : `${String(entry.pulseBpm)} bpm`}
          </span>
        </p>
        <time className={styles.time} dateTime={entry.occurredAt}>
          {timeZone ? formatInstant(entry.occurredAt, timeZone) : entry.occurredAt}
        </time>
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </div>
  );
}
