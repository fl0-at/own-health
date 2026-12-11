'use client';

import { API_V1_PATHS } from '@ownhealth/contracts';
import { warningCircle } from '@ownhealth/icons';
import { useTranslations } from 'use-intl';

import { Icon } from './ui/icon';
import { useEffect, useState, type FormEvent } from 'react';

type Status = 'idle' | 'submitting';
type LoginError =
  | 'errors.invalid_credentials'
  | 'auth.error.rateLimited'
  | 'auth.error.failed'
  | 'auth.error.unreachable';

function errorForStatus(status: number): LoginError {
  if (status === 401) {
    return 'errors.invalid_credentials';
  }
  if (status === 429) {
    return 'auth.error.rateLimited';
  }
  return 'auth.error.failed';
}

export function LoginForm() {
  const t = useTranslations();
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<LoginError | null>(null);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setHydrated(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setStatus('submitting');
    setError(null);

    try {
      const response = await fetch(API_V1_PATHS.authLogin, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ email: form.get('email'), password: form.get('password') }),
      });
      if (response.ok) {
        // Full document navigation: discards all client-side state and
        // renders the authenticated area from the server.
        window.location.assign('/');
        return;
      }
      setError(errorForStatus(response.status));
    } catch {
      setError('auth.error.unreachable');
    }
    setStatus('idle');
  }

  return (
    <form
      onSubmit={(event) => void onSubmit(event)}
      aria-busy={!hydrated || status === 'submitting'}
      noValidate
    >
      <div className="field">
        <label htmlFor="email">{t('auth.email')}</label>
        <input id="email" name="email" type="email" autoComplete="username" required />
      </div>
      <div className="field">
        <label htmlFor="password">{t('auth.password')}</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <p className="error" role="alert" aria-live="assertive">
        {error ? (
          <>
            <Icon icon={warningCircle} size="sm" />
            <span>{t(error)}</span>
          </>
        ) : null}
      </p>
      <button className="button" type="submit" disabled={!hydrated || status === 'submitting'}>
        {status === 'submitting' ? t('auth.submitting') : t('auth.submit')}
      </button>
    </form>
  );
}
