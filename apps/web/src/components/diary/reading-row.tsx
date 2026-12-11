import type { BloodPressureEntry } from '@ownhealth/contracts';
import type { ReactNode } from 'react';
import { useLocale, useTranslations } from 'use-intl';

import { formatInstant } from '../format';
import type { Translator } from '../i18n/formatters';
import { pencilSimple, trash } from '@ownhealth/icons';

import { Icon } from '../ui/icon';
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
  const t = useTranslations();
  const locale = useLocale();
  return (
    <div className={styles.row}>
      <div className={styles.main}>
        <p className={styles.values}>
          <span className={styles.pressure}>
            {entry.systolicMmhg}/{entry.diastolicMmhg}
          </span>{' '}
          <span className={styles.unit}>{t('units.mmHg.short')}</span>
          <span className={styles.pulse}>
            {entry.pulseBpm === null
              ? t('dashboard.kpi.pulseNotRecorded')
              : t('entry.row.pulse', { value: String(entry.pulseBpm) })}
          </span>
        </p>
        <time className={styles.time} dateTime={entry.occurredAt}>
          {timeZone ? formatInstant(entry.occurredAt, timeZone, locale) : entry.occurredAt}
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
function readingName(
  entry: BloodPressureEntry,
  timeZone: string | null,
  locale: string,
  t: Translator,
): string {
  return t('entry.row.readingName', {
    systolic: String(entry.systolicMmhg),
    diastolic: String(entry.diastolicMmhg),
    when: timeZone ? formatInstant(entry.occurredAt, timeZone, locale) : entry.occurredAt,
  });
}

const hidden = (chunks: ReactNode) => <span className="visually-hidden">{chunks}</span>;

/**
 * Row action buttons. The visible label is a short verb; the accessible name
 * starts with that verb and adds the reading's values, date and time, so every
 * button in a list is distinct for screen-reader and voice-control users.
 */
export function EditReadingButton({ entry, timeZone, disabled, onClick }: ReadingActionProps) {
  const t = useTranslations();
  const locale = useLocale();
  return (
    <button
      className={`button button-secondary ${styles.action ?? ''}`}
      type="button"
      disabled={disabled}
      onClick={onClick}
    >
      <Icon icon={pencilSimple} />
      {t.rich('entry.row.edit', { name: readingName(entry, timeZone, locale, t), hidden })}
    </button>
  );
}

export function DeleteReadingButton({ entry, timeZone, disabled, onClick }: ReadingActionProps) {
  const t = useTranslations();
  const locale = useLocale();
  return (
    <button
      className={`button button-secondary ${styles.action ?? ''}`}
      type="button"
      disabled={disabled}
      onClick={onClick}
    >
      <Icon icon={trash} />
      {t.rich('entry.row.delete', { name: readingName(entry, timeZone, locale, t), hidden })}
    </button>
  );
}
