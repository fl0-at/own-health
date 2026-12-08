'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'use-intl';

import { StatePanel } from '../ui/state-panel';
import { AlertIcon, LockIcon } from '../ui/icons';
import { isSessionExpiredMessage, useDiary } from './diary-provider';

/**
 * Shows tracker setup progress or failure; renders nothing once ready. The
 * page copy steps aside while the entry sheet (which shows its own) is open.
 */
export function TrackerStatus({ inPage = false }: { readonly inPage?: boolean }) {
  const t = useTranslations();
  const pathname = usePathname();
  const {
    initializing,
    trackerReady,
    directoryReady,
    trackers,
    error,
    initializeTracker,
    sheetOpen,
  } = useDiary();
  if (trackerReady || (inPage && sheetOpen)) {
    return null;
  }
  if (initializing) {
    return (
      <p className="callout" role="status">
        {t('setup.preparing')}
      </p>
    );
  }
  if (directoryReady && trackers.every((tracker) => tracker.archivedAt !== null)) {
    if (inPage && pathname === '/') return null;
    return (
      <StatePanel testId="no-active-trackers" title={t('common.noActiveTrackers')}>
        <p>{t('setup.noActiveTrackers')}</p>
      </StatePanel>
    );
  }
  const expired = error !== null && isSessionExpiredMessage(error);
  return (
    <StatePanel
      tone="error"
      testId="tracker-setup-error"
      icon={expired ? <LockIcon /> : <AlertIcon />}
      title={expired ? t('common.sessionExpired') : t('setup.notReadyTitle')}
      actions={
        <>
          <button className="button" type="button" onClick={() => void initializeTracker()}>
            {t('setup.retry')}
          </button>
          {expired ? (
            <a className="button button-secondary" href="/login" target="_blank" rel="noreferrer">
              {t('common.openSignIn')}
            </a>
          ) : null}
        </>
      }
    >
      <p>{error ?? t('setup.notReady')}</p>
      <p>{t('setup.blocked')}</p>
    </StatePanel>
  );
}
