import type { GenericEntry, GenericTracker } from '@ownhealth/contracts';
import { sameTimeZone } from '@ownhealth/domain';

import { formatInstant } from '../format';
import { EditIcon, TrashIcon } from '../ui/icons';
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
  const { settings } = useSettings();
  const archived = tracker.archivedAt !== null;
  // The time above is in the settings zone; a different original zone is named with its own time.
  const recordedElsewhere = timeZone !== null && !sameTimeZone(entry.originalTimezone, timeZone);
  const bpDetails =
    entry.data.kind === 'blood_pressure'
      ? [
          entry.data.values.arm ? `${entry.data.values.arm} arm` : null,
          entry.data.values.posture,
        ].filter(Boolean)
      : [];
  const details = (
    <>
      {recordedElsewhere ? (
        <p data-testid="original-time-zone">
          Recorded in {entry.originalTimezone}:{' '}
          {formatInstant(entry.occurredAt, entry.originalTimezone)} (UTC offset{' '}
          {entry.originalUtcOffsetMinutes >= 0 ? '+' : ''}
          {entry.originalUtcOffsetMinutes} min)
        </p>
      ) : null}
      {bpDetails.length > 0 ? <p>{bpDetails.join(' · ')}</p> : null}
      {entry.note ? <p className={styles.note}>{entry.note}</p> : null}
      {archived ? (
        <p>
          Archived tracker: entries remain visible, but cannot be edited or deleted until the
          tracker is restored.
        </p>
      ) : null}
    </>
  );
  const summary =
    !settings && tracker.builtinKey === 'weight'
      ? 'Weight display units unavailable'
      : entrySummary(entry, tracker, settings?.weightUnit);
  const when = timeZone ? formatInstant(entry.occurredAt, timeZone) : entry.occurredAt;
  const name = `${tracker.name}, ${summary} from ${when}`;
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
        <EditIcon />
        Edit<span className="visually-hidden"> reading {name}</span>
      </button>
      <button
        className="button button-secondary"
        type="button"
        disabled={disabled}
        onClick={onDelete}
      >
        <TrashIcon />
        Delete<span className="visually-hidden"> reading {name}</span>
      </button>
    </>
  );
  return (
    <div className={styles.entry}>
      <p className={styles.tracker}>
        <TrackerIcon tracker={tracker} />
        {tracker.name}
        {archived ? ' · Archived' : ''}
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
