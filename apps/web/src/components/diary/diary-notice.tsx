'use client';

import { useTranslations } from 'use-intl';

import { useMessageText } from '../i18n/formatters';
import { checkCircle, warningCircle, x } from '@ownhealth/icons';

import { Icon } from '../ui/icon';
import { useDiary } from './diary-provider';

/**
 * Page-level outcome of the last save or deletion. The live region is always
 * rendered so that screen readers announce a message when it appears.
 */
export function DiaryNotice() {
  const t = useTranslations();
  const message = useMessageText();
  const { notice, conflictCurrent, dismissNotice, loadCurrentVersion } = useDiary();
  const isError = notice?.tone === 'error';
  return (
    <div className="notice-region" role="status" aria-live="polite" aria-atomic="true">
      {notice ? (
        <div
          className={isError ? 'notice callout callout-error' : 'notice callout callout-success'}
        >
          <div className="notice-content">
            <p className="callout-title">
              <Icon icon={isError ? warningCircle : checkCircle} size="sm" />
              <span>{message(notice.message)}</span>
            </p>
            {isError && notice.message.sessionExpired ? (
              <a href="/login" target="_blank" rel="noreferrer">
                {t('common.openSignIn')}
              </a>
            ) : null}
            {notice.offerCurrentVersion && conflictCurrent ? (
              <div className="callout-body">
                <p>
                  {t.rich('notice.currentValue', {
                    systolic: String(conflictCurrent.systolicMmhg),
                    diastolic: String(conflictCurrent.diastolicMmhg),
                    version: String(conflictCurrent.version),
                    value: (chunks) => <span className="numeric">{chunks}</span>,
                  })}
                </p>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => void loadCurrentVersion()}
                >
                  {t('notice.loadSaved')}
                </button>
              </div>
            ) : null}
          </div>
          <button
            className="icon-button"
            type="button"
            aria-label={t('common.dismiss')}
            onClick={dismissNotice}
          >
            <Icon icon={x} />
          </button>
        </div>
      ) : null}
    </div>
  );
}
