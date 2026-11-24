import 'server-only';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';

import { authContextFromHeaders, getSession, type AuthenticatedSession } from './session-service';

/**
 * Session access for server-rendered pages. `cache` here is React's
 * per-request memoisation (one database lookup per render), not a
 * cross-request cache.
 */
export const getCurrentSession = cache(async (): Promise<AuthenticatedSession | null> => {
  return getSession(authContextFromHeaders(await headers()));
});

/** Authorisation boundary for pages: redirects to the login page without a valid session. */
export async function requireSession(): Promise<AuthenticatedSession> {
  const session = await getCurrentSession();
  if (!session) {
    redirect('/login');
  }
  return session;
}
