'use client';

import { API_V1_PATHS } from '@ownhealth/contracts';
import { useEffect, useState, type FormEvent } from 'react';

type Status = 'idle' | 'submitting';

function messageForStatus(status: number): string {
  if (status === 401) {
    return 'E-mail or password is incorrect.';
  }
  if (status === 429) {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  return 'Sign-in failed. Please try again.';
}

export function LoginForm() {
  const [hydrated, setHydrated] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState<string | null>(null);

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
      setError(messageForStatus(response.status));
    } catch {
      setError('The server could not be reached. Nothing was sent or saved.');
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
        <label htmlFor="email">E-mail</label>
        <input id="email" name="email" type="email" autoComplete="username" required />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
      </div>
      <p className="error" role="alert" aria-live="assertive">
        {error}
      </p>
      <button className="button" type="submit" disabled={!hydrated || status === 'submitting'}>
        {status === 'submitting' ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
