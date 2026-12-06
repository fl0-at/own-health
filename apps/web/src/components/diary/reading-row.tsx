import type { BloodPressureEntry } from '@ownhealth/contracts';
import type { ReactNode } from 'react';

import { formatInstant } from '../format';
import { EditIcon, TrashIcon } from '../ui/icons';
import styles from './reading-row.module.css';

export interface ReadingRowProps {
  readonly entry: BloodPressureEntry;
  /** Display time zone; null when settings could not be loaded. */
  readonly timeZone: string | null;
  /** Secondary lines (provenance, arm, posture, note). History only. */
  readonly details?: ReactNode;
  /** Row actions (history only). The compact dashboard row has none. */
  readonly actions?: ReactNode;
}

/** One blood-pressure reading: values first, then when it was measured. */
export function ReadingRow({ entry, timeZone, details, actions }: ReadingRowProps) {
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
        {details ? <div className={styles.details}>{details}</div> : null}
      </div>
      {actions ? <div className={styles.actions}>{actions}</div> : null}
    </div>
  );
}

interface ReadingActionProps {
  readonly entry: BloodPressureEntry;
  readonly timeZone: string | null;
  readonly disabled: boolean;
  readonly onClick: () => void;
}

/** "128/82 mmHg from Apr 15, 2026, 10:34 AM": identifies a row for assistive technology. */
function readingName(entry: BloodPressureEntry, timeZone: string | null): string {
  const when = timeZone ? formatInstant(entry.occurredAt, timeZone) : entry.occurredAt;
  return `${String(entry.systolicMmhg)}/${String(entry.diastolicMmhg)} mmHg from ${when}`;
}

/**
 * Row action buttons. The visible label is a short verb; the accessible name
 * starts with that verb and adds the reading's values, date and time, so every
 * button in a list is distinct for screen-reader and voice-control users.
 */
export function EditReadingButton({ entry, timeZone, disabled, onClick }: ReadingActionProps) {
  return (
    <button
      className={`button button-secondary ${styles.action ?? ''}`}
      type="button"
      disabled={disabled}
      onClick={onClick}
    >
      <EditIcon />
      Edit<span className="visually-hidden"> reading {readingName(entry, timeZone)}</span>
    </button>
  );
}

export function DeleteReadingButton({ entry, timeZone, disabled, onClick }: ReadingActionProps) {
  return (
    <button
      className={`button button-secondary ${styles.action ?? ''}`}
      type="button"
      disabled={disabled}
      onClick={onClick}
    >
      <TrashIcon />
      Delete<span className="visually-hidden"> reading {readingName(entry, timeZone)}</span>
    </button>
  );
}
