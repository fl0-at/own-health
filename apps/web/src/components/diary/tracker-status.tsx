'use client';

import { usePathname } from 'next/navigation';
import { StatePanel } from '../ui/state-panel';
import { AlertIcon, LockIcon } from '../ui/icons';
import { isSessionExpiredMessage, useDiary } from './diary-provider';

/**
 * Shows tracker setup progress or failure; renders nothing once ready. The
 * page copy steps aside while the entry sheet (which shows its own) is open.
 */
export function TrackerStatus({ inPage = false }: { readonly inPage?: boolean }) {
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
        Preparing your blood-pressure tracker…
      </p>
    );
  }
  if (directoryReady && trackers.every((tracker) => tracker.archivedAt !== null)) {
    if (inPage && pathname === '/') return null;
    return (
      <StatePanel testId="no-active-trackers" title="No active trackers">
        <p>
          Archived entries remain available in History. Restore a tracker through the API before
          adding readings.
        </p>
      </StatePanel>
    );
  }
  const expired = error !== null && isSessionExpiredMessage(error);
  return (
    <StatePanel
      tone="error"
      testId="tracker-setup-error"
      icon={expired ? <LockIcon /> : <AlertIcon />}
      title={expired ? 'Session expired' : 'Blood-pressure setup is not ready'}
      actions={
        <>
          <button className="button" type="button" onClick={() => void initializeTracker()}>
            Retry setup
          </button>
          {expired ? (
            <a className="button button-secondary" href="/login" target="_blank" rel="noreferrer">
              Open sign in in a new tab
            </a>
          ) : null}
        </>
      }
    >
      <p>{error ?? 'Blood-pressure setup is not ready.'}</p>
      <p>Readings cannot be loaded or saved until setup succeeds.</p>
    </StatePanel>
  );
}
