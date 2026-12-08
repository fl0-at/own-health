'use client';

import type { GenericEntry } from '@ownhealth/contracts';
import { useRef } from 'react';
import { useTranslations } from 'use-intl';
import { trackerDisplayName } from '../tracker-name';

import { StatePanel } from '../ui/state-panel';
import { AlertIcon, EmptyIcon, LockIcon } from '../ui/icons';
import { SettingsUnavailable } from '../settings/settings-unavailable';
import { useDiary } from './diary-provider';
import styles from './history-view.module.css';
import { GenericEntryRow } from './generic-entry-row';

function LoadingRows() {
  return (
    <div className={styles.loading}>
      <p role="status">Loading readings…</p>
      <div aria-hidden="true">
        {[0, 1, 2].map((key) => (
          <div className={styles.skeletonRow} key={key}>
            <span className={styles.skeletonValue} />
            <span className={styles.skeletonLine} />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Full reading history, newest first, with edit and delete per reading. */
export function HistoryView() {
  const t = useTranslations();
  const {
    timeZone,
    directoryReady: trackerReady,
    genericEntries: entries,
    trackers,
    historyTrackerId,
    filterHistory,
    nextCursor,
    loadingEntries,
    historyError,
    formLocked,
    loadEntries,
    retryHistory,
    beginGenericEdit: beginEdit,
    deleteGenericEntry: deleteEntry,
  } = useDiary();
  const headingRef = useRef<HTMLHeadingElement>(null);

  async function remove(entry: GenericEntry) {
    if (await deleteEntry(entry)) {
      // The row and its button are gone; keep focus in the history instead of the page start.
      headingRef.current?.focus();
    }
  }

  let status = null;
  if (!timeZone) {
    status = <SettingsUnavailable />;
  } else if (historyError) {
    const hasRows = entries.length > 0;
    status = (
      <StatePanel
        tone="error"
        testId="history-error"
        icon={historyError.sessionExpired ? <LockIcon /> : <AlertIcon />}
        title={
          historyError.sessionExpired
            ? 'Session expired'
            : hasRows
              ? 'More readings could not be loaded'
              : 'History unavailable'
        }
        actions={
          <>
            <button
              className="button"
              type="button"
              disabled={loadingEntries}
              onClick={() => void retryHistory()}
            >
              {loadingEntries ? 'Retrying…' : 'Retry history'}
            </button>
            {historyError.sessionExpired ? (
              <a className="button button-secondary" href="/login" target="_blank" rel="noreferrer">
                Open sign in in a new tab
              </a>
            ) : null}
          </>
        }
      >
        <p>{historyError.message}</p>
        <p>
          {hasRows
            ? 'The readings below loaded correctly; Retry history loads the next page.'
            : 'No readings are shown because loading failed; this does not mean your diary is empty.'}
        </p>
      </StatePanel>
    );
  } else if (loadingEntries && entries.length === 0) {
    status = <LoadingRows />;
  } else if (!loadingEntries && entries.length === 0 && trackerReady) {
    status = (
      <StatePanel testId="history-empty" icon={<EmptyIcon />} title="No readings in this range">
        <p>Choose a longer date range, or use Add reading to record one.</p>
      </StatePanel>
    );
  }

  return (
    <section className="card" aria-labelledby="history-heading">
      <div className="card-header">
        <div>
          <h2 id="history-heading" className="card-title" ref={headingRef} tabIndex={-1}>
            Reading history
          </h2>
          <p className="card-subtitle">
            Newest measurement first, within the selected date range. Each reading is kept
            individually.
          </p>
        </div>
        <button
          className="button button-secondary"
          type="button"
          disabled={loadingEntries || !trackerReady || !timeZone}
          onClick={() => void loadEntries()}
        >
          Refresh
        </button>
      </div>

      <div className={styles.filter}>
        <label htmlFor="history-tracker">Tracker</label>
        <select
          id="history-tracker"
          className="select"
          value={historyTrackerId ?? ''}
          disabled={!trackerReady || !timeZone}
          onChange={(event) => void filterHistory(event.target.value || null)}
        >
          <option value="">All trackers</option>
          {trackers.map((tracker) => (
            <option key={tracker.id} value={tracker.id}>
              {t('entry.row.tracker', {
                tracker: trackerDisplayName(tracker, t),
                archived: tracker.archivedAt ? 'yes' : 'no',
              })}
            </option>
          ))}
        </select>
      </div>
      {status}
      {entries.length > 0 ? (
        <ol className={styles.list}>
          {entries.map((entry) => {
            const tracker = trackers.find((item) => item.id === entry.trackerId);
            if (!tracker)
              return (
                <li key={entry.id}>
                  <StatePanel tone="error" title="Tracker unavailable">
                    <p>This entry cannot be displayed. Refresh tracker setup.</p>
                  </StatePanel>
                </li>
              );
            return (
              <li className={styles.item} key={entry.id}>
                <GenericEntryRow
                  entry={entry}
                  tracker={tracker}
                  timeZone={timeZone}
                  disabled={formLocked}
                  onEdit={() => void beginEdit(entry)}
                  onDelete={() => void remove(entry)}
                />
              </li>
            );
          })}
        </ol>
      ) : null}
      {nextCursor ? (
        <button
          className={`button button-secondary ${styles.more ?? ''}`}
          type="button"
          disabled={loadingEntries}
          onClick={() => void loadEntries(nextCursor, false)}
        >
          {loadingEntries ? 'Loading…' : 'Load more'}
        </button>
      ) : null}
    </section>
  );
}
