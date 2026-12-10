/**
 * Per-device UI language for signed-out pages (docs/adr/0009, ADR 0012). The cookie
 * holds only a language tag; when absent, Accept-Language applies. Like the theme
 * cookie it survives sign-out on purpose and is readable by the browser, which writes
 * it from the language pickers. The server accepts only tags with a catalogue.
 */
export const LOCALE_COOKIE_NAME = 'ownhealth-locale';

export const LOCALE_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;

const LOCALE_TAG = /^[a-z]{2,3}(?:-[A-Za-z0-9]{1,8})*$/;

/** A well-formed tag or null; whether a catalogue exists is checked by the server. */
export function parseLocaleCookie(value: string | undefined): string | null {
  return value !== undefined && value.length <= 35 && LOCALE_TAG.test(value) ? value : null;
}

export function localeCookie(locale: string | null, secure: boolean): string {
  const flags = `Path=/; SameSite=Lax${secure ? '; Secure' : ''}`;
  return locale === null
    ? `${LOCALE_COOKIE_NAME}=; ${flags}; Max-Age=0`
    : `${LOCALE_COOKIE_NAME}=${locale}; ${flags}; Max-Age=${String(LOCALE_COOKIE_MAX_AGE_SECONDS)}`;
}
