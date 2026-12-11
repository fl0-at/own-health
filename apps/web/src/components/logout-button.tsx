'use client';

import { API_V1_PATHS } from '@ownhealth/contracts';
import { useState } from 'react';
import { useTranslations } from 'use-intl';

import { signOut, warningCircle } from '@ownhealth/icons';

import { Icon } from './ui/icon';

export function LogoutButton() {
  const t = useTranslations();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  async function onClick() {
    setPending(true);
    setFailed(false);
    try {
      const response = await fetch(API_V1_PATHS.authLogout, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (response.ok) {
        // Full document navigation so that no rendered page stays in memory.
        window.location.assign('/login');
        return;
      }
      setFailed(true);
    } catch {
      setFailed(true);
    }
    setPending(false);
  }

  return (
    <div>
      <button
        className="button button-secondary logout-button"
        type="button"
        onClick={() => void onClick()}
        disabled={pending}
      >
        <Icon icon={signOut} />
        <span className="logout-label">{t('shell.signOut')}</span>
      </button>
      {failed ? (
        <p className="error" role="alert">
          <Icon icon={warningCircle} size="sm" />
          <span>{t('shell.signOutFailed')}</span>
        </p>
      ) : null}
    </div>
  );
}
