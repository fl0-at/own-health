'use client';

import { API_V1_PATHS } from '@ownhealth/contracts';
import { useState } from 'react';

import { SignOutIcon } from './ui/icons';

export function LogoutButton() {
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
        <SignOutIcon />
        <span className="logout-label">Sign out</span>
      </button>
      {failed ? (
        <p className="error" role="alert">
          Sign-out failed. You are still signed in.
        </p>
      ) : null}
    </div>
  );
}
