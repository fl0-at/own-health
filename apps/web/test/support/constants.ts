/**
 * Every password used by tests starts with this marker, so that the global
 * teardown can prove that no password ever reached the server log.
 */
export const TEST_PASSWORD_MARKER = 'OH-TEST-PW-';

export const SESSION_COOKIE_NAME = '__Secure-ownhealth.session_token';

/**
 * With Cache Components, a redirect decided while rendering a page is sent
 * inside a `200` response as this instruction for the client router (the
 * response has already started, see docs/adr/0004). The format is internal to
 * Next.js 16.4; re-verify it when upgrading.
 */
export const streamedRedirectMarker = (target: string): string =>
  `NEXT_REDIRECT;replace;${target};307`;

/** Header the reverse proxy uses to pass the client address. Tests play the proxy. */
export const CLIENT_IP_HEADER = 'x-ownhealth-client-ip';
