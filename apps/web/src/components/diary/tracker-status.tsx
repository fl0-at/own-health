'use client';

import { usePathname } from 'next/navigation';
import { useTranslations } from 'use-intl';

import { useMessageText } from '../i18n/formatters';
import { StatePanel } from '../ui/state-panel';
import { lockSimple, warningCircle } from '@ownhealth/icons';

import { Icon } from '../ui/icon';
import { useDiary } from './diary-provider';

/**
 * Shows tracker setup progress or failure; renders nothing once ready. The
 * page copy steps aside while the entry sheet (which shows its own) is open.
 */
export function TrackerStatus({ inPage = false }: { readonly inPage?: boolean }) {
  const t = useTranslations();
  const message = useMessageText();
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
  const expired = error?.sessionExpired === true;
  return (
    <StatePanel
      tone="error"
      testId="tracker-setup-error"
      icon={expired ? <Icon icon={lockSimple} /> : <Icon icon={warningCircle} />}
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
      <p>{error ? message(error) : t('setup.notReady')}</p>
      <p>{t('setup.blocked')}</p>
    </StatePanel>
  );
}
