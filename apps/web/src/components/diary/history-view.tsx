'use client';

import type { BloodPressureEntry } from '@ownhealth/contracts';
import { useRef } from 'react';

import { StatePanel } from '../ui/state-panel';
import { AlertIcon, EmptyIcon, LockIcon } from '../ui/icons';
import { useDiary } from './diary-provider';
import styles from './history-view.module.css';
import { DeleteReadingButton, EditReadingButton, ReadingRow } from './reading-row';

function ReadingDetails({ entry }: { readonly entry: BloodPressureEntry }) {
  const offset = entry.originalUtcOffsetMinutes;
  return (
    <>
      <p>
        Recorded in {entry.originalTimezone} (UTC offset {offset >= 0 ? '+' : ''}
        {offset} min)
        {entry.arm ? ` · ${entry.arm} arm` : ''}
        {entry.posture ? ` · ${entry.posture}` : ''}
      </p>
      {entry.note ? <p className={styles.note}>{entry.note}</p> : null}
    </>
  );
}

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
  const {
    timeZone,
    trackerReady,
    entries,
    nextCursor,
    loadingEntries,
    historyError,
    formLocked,
    loadEntries,
    retryHistory,
    beginEdit,
    deleteEntry,
  } = useDiary();
  const headingRef = useRef<HTMLHeadingElement>(null);

  async function remove(entry: BloodPressureEntry) {
    if (await deleteEntry(entry)) {
      // The row and its button are gone; keep focus in the history instead of the page start.
      headingRef.current?.focus();
    }
  }

  let status = null;
  if (historyError) {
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
          disabled={loadingEntries || !trackerReady}
          onClick={() => void loadEntries()}
        >
          Refresh
        </button>
      </div>

      {status}
      {entries.length > 0 ? (
        <ol className={styles.list}>
          {entries.map((entry) => (
            <li className={styles.item} key={entry.id}>
              <ReadingRow
                entry={entry}
                timeZone={timeZone}
                details={<ReadingDetails entry={entry} />}
                actions={
                  <>
                    <EditReadingButton
                      entry={entry}
                      timeZone={timeZone}
                      disabled={formLocked}
                      onClick={() => void beginEdit(entry)}
                    />
                    <DeleteReadingButton
                      entry={entry}
                      timeZone={timeZone}
                      disabled={formLocked}
                      onClick={() => void remove(entry)}
                    />
                  </>
                }
              />
            </li>
          ))}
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
