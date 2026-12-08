'use client';

import { useTranslations } from 'use-intl';

import { StatePanel } from '../ui/state-panel';
import { useSettings } from './settings-provider';

/** Shown instead of data that needs settings (units or the display time zone). */
export function SettingsUnavailable() {
  const t = useTranslations();
  const settings = useSettings();
  return (
    <StatePanel
      title={settings.expired ? t('common.sessionExpired') : t('settingsUnavailable.title')}
      tone="error"
      actions={
        <>
          <button className="button" type="button" onClick={() => void settings.retry()}>
            {t('settingsUnavailable.retry')}
          </button>
          {settings.expired ? (
            <a href="/login" target="_blank" rel="noreferrer">
              {t('common.openSignIn')}
            </a>
          ) : null}
        </>
      }
    >
      <p>{t('settingsUnavailable.body')}</p>
    </StatePanel>
  );
}
