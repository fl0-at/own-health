import 'server-only';

import { resolveLocale, type LocaleOrigin } from '@ownhealth/i18n';
import type { SourceMessages } from '@ownhealth/i18n/source-messages';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { createTranslator } from 'use-intl/core';

import { LOCALE_COOKIE_NAME, parseLocaleCookie } from '@/locale-cookie';

import { getCurrentSession } from '../auth/current-session';
import { loadSettings } from '../settings/load';
import { getCatalogueRegistry } from './catalogues';

export interface RequestLocale {
  readonly locale: string;
  readonly origin: LocaleOrigin;
  readonly messages: SourceMessages;
  /** The settings time zone when signed in; formatting without it uses the server zone. */
  readonly timeZone: string | null;
}

/**
 * The UI language of this request (React per-request memoisation, not a cache):
 * an explicit account choice, the locale cookie, a language inferred at sign-in,
 * Accept-Language, then English. A failed session or settings read falls back to
 * the signed-out chain rather than failing the page.
 */
export const getRequestLocale = cache(async (): Promise<RequestLocale> => {
  const registry = getCatalogueRegistry();
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  let account: { locale: string; source: 'default' | 'inferred' | 'user' } | null = null;
  let timeZone: string | null = null;
  try {
    const session = await getCurrentSession();
    if (session) {
      const settings = (await loadSettings(session.user.id)).value;
      if (settings) {
        account = { locale: settings.locale, source: settings.localeSource };
        timeZone = settings.timeZone;
      }
    }
  } catch {
    // The page's own session check reports the failure; the language falls back.
  }
  const { locale, origin } = resolveLocale(
    {
      account,
      cookie: parseLocaleCookie(cookieStore.get(LOCALE_COOKIE_NAME)?.value),
      acceptLanguage: headerStore.get('accept-language'),
    },
    registry.tags,
    registry.sourceLocale,
  );
  return {
    locale,
    origin,
    messages: registry.messages(locale) as unknown as SourceMessages,
    timeZone,
  };
});

/** A translator for server components, typed against the English source catalogue. */
export async function getTranslator() {
  const { locale, messages, timeZone } = await getRequestLocale();
  return createTranslator({
    locale,
    messages,
    ...(timeZone ? { timeZone } : {}),
    onError: () => undefined,
  });
}

/** Offered languages by autonym, and this device's stored choice if it is still offered. */
export async function getLanguageChoices(): Promise<{
  languages: { tag: string; name: string }[];
  stored: string | null;
}> {
  const registry = getCatalogueRegistry();
  const cookie = parseLocaleCookie((await cookies()).get(LOCALE_COOKIE_NAME)?.value);
  return {
    languages: registry.locales.map(({ tag, name }) => ({ tag, name })),
    stored: cookie !== null && registry.info(cookie) !== undefined ? cookie : null,
  };
}
