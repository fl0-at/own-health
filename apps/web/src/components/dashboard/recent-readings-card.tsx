'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { API_V1_PATHS, type BloodPressureEntry } from '@ownhealth/contracts';
import { useTranslations } from 'use-intl';

import { useDiary, type HistoryError } from '../diary/diary-provider';
import { bloodPressureEntry } from '../diary/blood-pressure-adapter';
import { HistoryLoadError, readEntryPage } from '../diary/read-entry-page';
import { useMessageText } from '../i18n/formatters';
import { uiMessage } from '../i18n/ui-message';
import { useDisplay } from '../shell/display-provider';
import { ReadingRow } from '../diary/reading-row';
import { arrowRight, lockSimple, warningCircle } from '@ownhealth/icons';

import { Icon } from '../ui/icon';
import { StatePanel } from '../ui/state-panel';
import styles from './recent-readings-card.module.css';

const RECENT_LIMIT = 5;

/**
 * The newest readings of the active range, read-only. Editing and deleting
 * live on the history page this card links to.
 */
export function RecentReadingsCard({ className }: { readonly className?: string | undefined }) {
  const t = useTranslations();
  const message = useMessageText();
  const pathname = usePathname();
  const diary = useDiary();
  const { range } = useDisplay();
  const { timeZone, directoryReady, dashboardRefreshVersion, trackers } = diary;
  const bpId = trackers.find((tracker) => tracker.builtinKey === 'blood_pressure')?.id;
  const visible = pathname === `/trackers/${bpId ?? ''}`;
  // Keep the BP dashboard independent of the cross-tracker history filter and pagination.
  const separate = trackers.length > 1;
  const [page, setPage] = useState<{
    readonly entries: readonly BloodPressureEntry[];
    readonly loading: boolean;
    readonly error: HistoryError | null;
  }>({ entries: [], loading: true, error: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!visible || !separate || !bpId || !timeZone || !range || !directoryReady) return;
    const controller = new AbortController();
    const frame = window.requestAnimationFrame(() => {
      setPage({ entries: [], loading: true, error: null });
      void (async () => {
        try {
          const query = new URLSearchParams({
            trackerId: bpId,
            timeZone,
            fromDate: range.fromDate,
            throughDate: range.throughDate,
            limit: String(RECENT_LIMIT),
          });
          const response = await fetch(`${API_V1_PATHS.entries}?${query.toString()}`, {
            credentials: 'same-origin',
            cache: 'no-store',
            signal: controller.signal,
          });
          const result = await readEntryPage(response);
          if (!controller.signal.aborted)
            setPage({
              entries: result.entries.map(bloodPressureEntry),
              loading: false,
              error: null,
            });
        } catch (error) {
          if (!controller.signal.aborted)
            setPage({
              entries: [],
              loading: false,
              error: {
                message:
                  error instanceof HistoryLoadError
                    ? error.uiMessage
                    : uiMessage('diary.history.unreachable'),
                sessionExpired: error instanceof HistoryLoadError && error.sessionExpired,
              },
            });
        }
      })();
    });
    return () => {
      window.cancelAnimationFrame(frame);
      controller.abort();
    };
  }, [attempt, bpId, dashboardRefreshVersion, range, separate, timeZone, directoryReady, visible]);
  const entries = separate ? page.entries : diary.entries;
  const loadingEntries = separate ? page.loading : diary.loadingEntries;
  const historyError = separate ? page.error : diary.historyError;
  const retryHistory = separate ? () => setAttempt((value) => value + 1) : diary.retryHistory;
  const titleId = useId();
  const recent = entries.slice(0, RECENT_LIMIT);

  let body;
  // A failure loading a later page leaves the newest readings intact; only an
  // empty list together with an error means nothing could be loaded.
  if (historyError && recent.length === 0) {
    body = (
      <StatePanel
        tone="error"
        testId="recent-readings-error"
        icon={
          historyError.sessionExpired ? <Icon icon={lockSimple} /> : <Icon icon={warningCircle} />
        }
        title={historyError.sessionExpired ? t('common.sessionExpired') : t('recent.unavailable')}
        actions={
          <>
            <button
              className="button"
              type="button"
              disabled={loadingEntries}
              onClick={() => void retryHistory()}
            >
              {loadingEntries ? t('recent.retrying') : t('recent.retry')}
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
        <p>{t('recent.notLoaded')}</p>
      </StatePanel>
    );
  } else if (!directoryReady || (loadingEntries && entries.length === 0)) {
    body = (
      <p className={styles.placeholder} role="status">
        {t('recent.loading')}
      </p>
    );
  } else if (recent.length === 0) {
    body = <p className={styles.placeholder}>{t('recent.empty')}</p>;
  } else {
    body = (
      <ol className={styles.list}>
        {recent.map((entry) => (
          <li key={entry.id}>
            <ReadingRow entry={entry} timeZone={timeZone} />
          </li>
        ))}
      </ol>
    );
  }

  return (
    <section
      className={className ? `${styles.card} ${className}` : styles.card}
      aria-labelledby={titleId}
    >
      <h3 id={titleId} className={styles.title}>
        {t('recent.title')}
      </h3>
      <p className={styles.subtitle}>{t('recent.subtitle')}</p>
      <div className={styles.body}>{body}</div>
      <Link className={styles.link} href="/history">
        {t('recent.viewAll')}
        <Icon icon={arrowRight} />
      </Link>
    </section>
  );
}
