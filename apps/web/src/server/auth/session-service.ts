import 'server-only';

import type { LoginRequest, SessionUser } from '@ownhealth/contracts';

import { getServerConfig } from '../config/env';
import { CLIENT_IP_HEADER, getAuth, INTERNAL_AUTH_BASE_PATH } from './auth';

/**
 * Session operations shared by every entry point (Route Handlers and
 * server-rendered pages). Nothing here depends on Next.js or React.
 *
 * Sign-in and sign-out are dispatched to the authentication library's own
 * request handler rather than its direct server API, because only the handler
 * applies the library's rate limiting and request checks.
 */

/** The parts of an incoming request that authentication is allowed to see. */
export interface AuthRequestContext {
  readonly cookie: string | null;
  readonly clientIp: string | null;
  readonly userAgent: string | null;
}

export interface AuthenticatedSession {
  readonly user: SessionUser;
  readonly expiresAt: Date;
}

export type SignInResult =
  | {
      readonly kind: 'signed_in';
      readonly user: SessionUser;
      readonly setCookies: readonly string[];
    }
  | { readonly kind: 'invalid_credentials' }
  | { readonly kind: 'rate_limited'; readonly retryAfterSeconds: number }
  | { readonly kind: 'failed'; readonly status: number };

export interface SignOutResult {
  readonly setCookies: readonly string[];
}

export function authContextFromHeaders(headers: Headers): AuthRequestContext {
  return {
    cookie: headers.get('cookie'),
    clientIp: headers.get(CLIENT_IP_HEADER),
    userAgent: headers.get('user-agent'),
  };
}

function internalHeaders(context: AuthRequestContext): Headers {
  const headers = new Headers();
  if (context.cookie) {
    headers.set('cookie', context.cookie);
  }
  if (context.clientIp) {
    headers.set(CLIENT_IP_HEADER, context.clientIp);
  }
  if (context.userAgent) {
    headers.set('user-agent', context.userAgent);
  }
  return headers;
}

function internalRequest(path: string, context: AuthRequestContext, body: unknown): Request {
  const { origin } = getServerConfig();
  const headers = internalHeaders(context);
  // The caller has already verified the browser's Origin header against the
  // configured origin; the library re-validates this value.
  headers.set('origin', origin);
  headers.set('content-type', 'application/json');
  return new Request(`${origin}${INTERNAL_AUTH_BASE_PATH}${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function toSessionUser(value: unknown): SessionUser | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const { id, email, name } = value as Record<string, unknown>;
  if (typeof id !== 'string' || typeof email !== 'string' || typeof name !== 'string') {
    return null;
  }
  return { id, email, name };
}

function retryAfterSeconds(response: Response): number {
  const header = response.headers.get('retry-after') ?? response.headers.get('x-retry-after');
  const parsed = header === null ? Number.NaN : Number.parseInt(header, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 60;
}

export async function signIn(
  credentials: LoginRequest,
  context: AuthRequestContext,
): Promise<SignInResult> {
  // A request that carries an old session cookie still starts a fresh session.
  const response = await getAuth().handler(
    internalRequest(
      '/sign-in/email',
      { ...context, cookie: null },
      {
        email: credentials.email,
        password: credentials.password,
        rememberMe: true,
      },
    ),
  );

  if (response.status === 429) {
    return { kind: 'rate_limited', retryAfterSeconds: retryAfterSeconds(response) };
  }
  if (response.status === 401) {
    return { kind: 'invalid_credentials' };
  }
  if (!response.ok) {
    return { kind: 'failed', status: response.status };
  }

  // The library's body also contains the session token. Only the user is
  // read; the token reaches the browser exclusively through Set-Cookie.
  const body: unknown = await response.json();
  const user = toSessionUser((body as { user?: unknown } | null)?.user);
  const setCookies = response.headers.getSetCookie();
  if (!user || setCookies.length === 0) {
    return { kind: 'failed', status: 500 };
  }
  return { kind: 'signed_in', user, setCookies };
}

export async function signOut(context: AuthRequestContext): Promise<SignOutResult> {
  const response = await getAuth().handler(internalRequest('/sign-out', context, {}));
  return { setCookies: response.headers.getSetCookie() };
}

/** Looks the session up in the database on every call. Returns null when there is none. */
export async function getSession(
  context: AuthRequestContext,
): Promise<AuthenticatedSession | null> {
  if (!context.cookie) {
    return null;
  }
  const result = await getAuth().api.getSession({ headers: internalHeaders(context) });
  if (!result) {
    return null;
  }
  const user = toSessionUser(result.user);
  if (!user) {
    return null;
  }
  return { user, expiresAt: result.session.expiresAt };
}
