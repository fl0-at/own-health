'use client';

import { useDiary } from './diary-provider';

/**
 * Shows tracker setup progress or failure; renders nothing once ready. The
 * page copy steps aside while the entry sheet (which shows its own) is open.
 */
export function TrackerStatus({ inPage = false }: { readonly inPage?: boolean }) {
  const { initializing, trackerReady, error, initializeTracker, sheetOpen } = useDiary();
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
  return (
    <div className="callout callout-error">
      <p className="callout-title" role="alert">
        {error ?? 'Blood-pressure setup is not ready.'}
      </p>
      <button className="button" type="button" onClick={() => void initializeTracker()}>
        Retry setup
      </button>
    </div>
  );
}
