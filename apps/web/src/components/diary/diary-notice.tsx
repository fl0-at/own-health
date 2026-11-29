'use client';

import { CloseIcon } from '../ui/icons';
import { isSessionExpiredMessage, useDiary } from './diary-provider';

/**
 * Page-level outcome of the last save or deletion. The live region is always
 * rendered so that screen readers announce a message when it appears.
 */
export function DiaryNotice() {
  const { notice, conflictCurrent, dismissNotice, loadCurrentVersion } = useDiary();
  const isError = notice?.tone === 'error';
  return (
    <div className="notice-region" role="status" aria-live="polite" aria-atomic="true">
      {notice ? (
        <div
          className={isError ? 'notice callout callout-error' : 'notice callout callout-success'}
        >
          <div className="notice-content">
            <p className="callout-title">{notice.message}</p>
            {isError && isSessionExpiredMessage(notice.message) ? (
              <a href="/login" target="_blank" rel="noreferrer">
                Open sign in in a new tab
              </a>
            ) : null}
            {notice.offerCurrentVersion && conflictCurrent ? (
              <div className="callout-body">
                <p>
                  Current saved value:{' '}
                  <span className="numeric">
                    {conflictCurrent.systolicMmhg}/{conflictCurrent.diastolicMmhg}
                  </span>{' '}
                  mmHg, version {conflictCurrent.version}.
                </p>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => void loadCurrentVersion()}
                >
                  Load saved version
                </button>
              </div>
            ) : null}
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label="Dismiss"
            onClick={dismissNotice}
          >
            <CloseIcon />
          </button>
        </div>
      ) : null}
    </div>
  );
}
