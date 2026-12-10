'use client';

import { IntlProvider } from 'use-intl';
import type { ReactNode } from 'react';

import type { SourceMessages } from '@ownhealth/i18n/source-messages';

import { localeCookie } from '@/locale-cookie';

/** Stores the UI language on this device (null forgets it) and does nothing else. */
export function writeLocaleCookie(locale: string | null): void {
  document.cookie = localeCookie(locale, window.location.protocol === 'https:');
}

/**
 * Provides the request's messages to client components. Messages arrive complete
 * (the server fills gaps from English), so a missing key is a programming error
 * that type checking prevents; at run time it renders the key instead of failing.
 */
export function I18nProvider({
  locale,
  messages,
  timeZone,
  children,
}: {
  readonly locale: string;
  readonly messages: SourceMessages;
  readonly timeZone: string | null;
  readonly children: ReactNode;
}) {
  return (
    <IntlProvider
      locale={locale}
      messages={messages}
      {...(timeZone ? { timeZone } : {})}
      onError={() => undefined}
      getMessageFallback={({ namespace, key }) => (namespace ? `${namespace}.${key}` : key)}
    >
      {children}
    </IntlProvider>
  );
}
