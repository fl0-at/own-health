import type { GenericEntry, GenericTracker } from '@ownhealth/contracts';
import type { ReactNode } from 'react';
import { sameTimeZone } from '@ownhealth/domain';
import { useTranslations } from 'use-intl';

import { formatInstant } from '../format';
import { useFormatters } from '../i18n/formatters';
import { trackerDisplayName } from '../tracker-name';
import { pencilSimple, trash } from '@ownhealth/icons';

import { Icon } from '../ui/icon';
import { bloodPressureEntry } from './blood-pressure-adapter';
import { entrySummary } from './entry-summary';
import styles from './generic-entry-row.module.css';
import { ReadingRow, EditReadingButton, DeleteReadingButton } from './reading-row';
import { TrackerIcon } from './tracker-icon';
import { useSettings } from '../settings/settings-provider';

export function GenericEntryRow({
  entry,
  tracker,
  timeZone,
  disabled,
  onEdit,
  onDelete,
}: {
  readonly entry: GenericEntry;
  readonly tracker: GenericTracker;
  readonly timeZone: string | null;
  readonly disabled: boolean;
  readonly onEdit: () => void;
  readonly onDelete: () => void;
}) {
  const t = useTranslations();
  const fmt = useFormatters();
  const locale = fmt.locale;
  const { settings } = useSettings();
  const trackerName = trackerDisplayName(tracker, t);
  const archived = tracker.archivedAt !== null;
  // The time above is in the settings zone; a different original zone is named with its own time.
  const recordedElsewhere = timeZone !== null && !sameTimeZone(entry.originalTimezone, timeZone);
  const bpDetails =
    entry.data.kind === 'blood_pressure'
      ? [
          entry.data.values.arm === 'left'
            ? t('entry.row.armLeft')
            : entry.data.values.arm === 'right'
              ? t('entry.row.armRight')
              : null,
          entry.data.values.posture === 'sitting'
            ? t('entry.row.postureSitting')
            : entry.data.values.posture === 'standing'
              ? t('entry.row.postureStanding')
              : entry.data.values.posture === 'lying'
                ? t('entry.row.postureLying')
                : null,
        ].filter(Boolean)
      : [];
  const details = (
    <>
      {recordedElsewhere ? (
        <p data-testid="original-time-zone">
          {t('entry.row.recordedIn', {
            zone: entry.originalTimezone,
            time: formatInstant(entry.occurredAt, entry.originalTimezone, locale),
            offset: new Intl.NumberFormat(locale, { signDisplay: 'always' }).format(
              entry.originalUtcOffsetMinutes,
            ),
          })}
        </p>
      ) : null}
      {bpDetails.length > 0 ? <p>{bpDetails.join(' · ')}</p> : null}
      {entry.note ? <p className={styles.note}>{entry.note}</p> : null}
      {archived ? <p>{t('entry.row.archived')}</p> : null}
    </>
  );
  const summary =
    !settings && tracker.builtinKey === 'weight'
      ? t('entry.row.weightUnavailable')
      : entrySummary(entry, t, fmt, tracker, settings?.weightUnit);
  const when = timeZone ? formatInstant(entry.occurredAt, timeZone, locale) : entry.occurredAt;
  const name = t('entry.row.entryName', { tracker: trackerName, summary, when });
  const hidden = (chunks: ReactNode) => <span className="visually-hidden">{chunks}</span>;
  const actions = archived ? null : entry.data.kind === 'blood_pressure' ? (
    <>
      <EditReadingButton
        entry={bloodPressureEntry(entry)}
        timeZone={timeZone}
        disabled={disabled}
        onClick={onEdit}
      />
      <DeleteReadingButton
        entry={bloodPressureEntry(entry)}
        timeZone={timeZone}
        disabled={disabled}
        onClick={onDelete}
      />
    </>
  ) : (
    <>
      <button
        className="button button-secondary"
        type="button"
        disabled={disabled}
        onClick={onEdit}
      >
        <Icon icon={pencilSimple} />
        {t.rich('entry.row.edit', { name, hidden })}
      </button>
      <button
        className="button button-secondary"
        type="button"
        disabled={disabled}
        onClick={onDelete}
      >
        <Icon icon={trash} />
        {t.rich('entry.row.delete', { name, hidden })}
      </button>
    </>
  );
  return (
    <div className={styles.entry}>
      <p className={styles.tracker}>
        <TrackerIcon tracker={tracker} />
        {t('entry.row.tracker', { tracker: trackerName, archived: archived ? 'yes' : 'no' })}
      </p>
      {entry.data.kind === 'blood_pressure' ? (
        <ReadingRow
          entry={bloodPressureEntry(entry)}
          timeZone={timeZone}
          details={details}
          actions={actions}
        />
      ) : (
        <div className={styles.row}>
          <div className={styles.main}>
            <p className={styles.summary}>{summary}</p>
            <time dateTime={entry.occurredAt} className={styles.time}>
              {when}
            </time>
            <div className={styles.details}>{details}</div>
          </div>
          {actions ? <div className={styles.actions}>{actions}</div> : null}
        </div>
      )}
    </div>
  );
}
