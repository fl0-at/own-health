'use client';

import { entryDateTime, useDiary } from './diary-provider';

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
    beginEdit,
    deleteEntry,
  } = useDiary();

  return (
    <section className="card" aria-labelledby="history-heading">
      <div className="card-header">
        <div>
          <h2 id="history-heading" className="card-title">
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

      {loadingEntries && entries.length === 0 ? <p role="status">Loading readings…</p> : null}
      {historyError ? (
        <p className="callout callout-error" role="alert">
          {historyError}
        </p>
      ) : null}
      {!historyError && !loadingEntries && entries.length === 0 && trackerReady ? (
        <p>
          No readings in this range. Choose a longer date range, or use Add reading to record one.
        </p>
      ) : null}
      {entries.length > 0 ? (
        <ol className="reading-list">
          {entries.map((entry) => (
            <li className="reading-item" key={entry.id}>
              <div className="reading-main">
                <p className="reading-values">
                  <strong className="numeric">
                    {entry.systolicMmhg}/{entry.diastolicMmhg} mmHg
                  </strong>
                  {entry.pulseBpm === null ? null : (
                    <span className="numeric"> · {entry.pulseBpm} bpm</span>
                  )}
                </p>
                <time dateTime={entry.occurredAt}>
                  {timeZone ? entryDateTime(entry, timeZone) : entry.occurredAt}
                </time>
                <p className="reading-meta">
                  Recorded in {entry.originalTimezone} (UTC offset{' '}
                  {entry.originalUtcOffsetMinutes >= 0 ? '+' : ''}
                  {entry.originalUtcOffsetMinutes} min)
                  {entry.arm ? ` · ${entry.arm} arm` : ''}
                  {entry.posture ? ` · ${entry.posture}` : ''}
                </p>
                {entry.note ? <p className="reading-note">{entry.note}</p> : null}
              </div>
              <div className="reading-actions">
                <button
                  className="button button-secondary button-small"
                  type="button"
                  disabled={formLocked}
                  onClick={() => beginEdit(entry)}
                >
                  Edit
                </button>
                <button
                  className="button button-secondary button-small"
                  type="button"
                  disabled={formLocked}
                  onClick={() => void deleteEntry(entry)}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ol>
      ) : null}
      {nextCursor ? (
        <button
          className="button button-secondary"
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
