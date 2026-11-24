/**
 * Names of the browser session cookie. Constants only: this module is
 * imported by `proxy.ts`, which must not pull in server code.
 *
 * The authentication library derives the name from the cookie prefix
 * configured in server/auth/auth.ts and adds `__Secure-` when the origin is
 * HTTPS. An integration test asserts that the names match.
 */
export const SESSION_COOKIE_PREFIX = 'ownhealth';

export const SESSION_COOKIE_NAMES = [
  `__Secure-${SESSION_COOKIE_PREFIX}.session_token`,
  // Plain-HTTP development on a loopback host only.
  `${SESSION_COOKIE_PREFIX}.session_token`,
] as const;
