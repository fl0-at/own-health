'use client';

import type { GenericEntry } from '@ownhealth/contracts';
import { useRef } from 'react';
import { useTranslations } from 'use-intl';
import { trackerDisplayName } from '../tracker-name';
import { useMessageText } from '../i18n/formatters';

import { StatePanel } from '../ui/state-panel';
import { lockSimple, tray, warningCircle } from '@ownhealth/icons';

import { Icon } from '../ui/icon';
import { SettingsUnavailable } from '../settings/settings-unavailable';
import { useDiary } from './diary-provider';
import styles from './history-view.module.css';
import { GenericEntryRow } from './generic-entry-row';

function LoadingRows() {
  const t = useTranslations();
  return (
    <div className={styles.loading}>
      <p role="status">{t('history.loading')}</p>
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
  const message = useMessageText();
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
        icon={
          historyError.sessionExpired ? <Icon icon={lockSimple} /> : <Icon icon={warningCircle} />
        }
        title={
          historyError.sessionExpired
            ? t('common.sessionExpired')
            : hasRows
              ? t('history.moreFailed')
              : t('history.unavailable')
        }
        actions={
          <>
            <button
              className="button"
              type="button"
              disabled={loadingEntries}
              onClick={() => void retryHistory()}
            >
              {loadingEntries ? t('history.retrying') : t('history.retry')}
            </button>
            {historyError.sessionExpired ? (
              <a className="button button-secondary" href="/login" target="_blank" rel="noreferrer">
                {t('common.openSignIn')}
              </a>
            ) : null}
          </>
        }
      >
        <p>{message(historyError.message)}</p>
        <p>{hasRows ? t('history.partialHint') : t('history.failedHint')}</p>
      </StatePanel>
    );
  } else if (loadingEntries && entries.length === 0) {
    status = <LoadingRows />;
  } else if (!loadingEntries && entries.length === 0 && trackerReady) {
    status = (
      <StatePanel testId="history-empty" icon={<Icon icon={tray} />} title={t('history.empty')}>
        <p>{t('history.emptyHint')}</p>
      </StatePanel>
    );
  }

  return (
    <section className="card" aria-labelledby="history-heading">
      <div className="card-header">
        <div>
          <h2 id="history-heading" className="card-title" ref={headingRef} tabIndex={-1}>
            {t('history.title')}
          </h2>
          <p className="card-subtitle">{t('history.subtitle')}</p>
        </div>
        <button
          className="button button-secondary"
          type="button"
          disabled={loadingEntries || !trackerReady || !timeZone}
          onClick={() => void loadEntries()}
        >
          {t('history.refresh')}
        </button>
      </div>

      <div className={styles.filter}>
        <label htmlFor="history-tracker">{t('history.tracker')}</label>
        <select
          id="history-tracker"
          className="select"
          value={historyTrackerId ?? ''}
          disabled={!trackerReady || !timeZone}
          onChange={(event) => void filterHistory(event.target.value || null)}
        >
          <option value="">{t('history.allTrackers')}</option>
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
                  <StatePanel tone="error" title={t('history.trackerUnavailable')}>
                    <p>{t('history.trackerUnavailableHint')}</p>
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
          {loadingEntries ? t('history.loadingMore') : t('history.loadMore')}
        </button>
      ) : null}
    </section>
  );
}
