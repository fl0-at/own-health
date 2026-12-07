'use client';

import { StatePanel } from '../ui/state-panel';
import { useSettings } from './settings-provider';

/** Shown instead of data that needs settings (units or the display time zone). */
export function SettingsUnavailable() {
  const settings = useSettings();
  return (
    <StatePanel
      title={settings.expired ? 'Session expired' : 'Settings unavailable'}
      tone="error"
      actions={
        <>
          <button className="button" type="button" onClick={() => void settings.retry()}>
            Retry settings
          </button>
          {settings.expired ? (
            <a href="/login" target="_blank" rel="noreferrer">
              Open sign in in a new tab
            </a>
          ) : null}
        </>
      }
    >
      <p>
        Display units and the time zone could not be loaded. No substitute values or days are shown.
      </p>
    </StatePanel>
  );
}
