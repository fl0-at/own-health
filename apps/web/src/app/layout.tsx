import type { Metadata, Viewport } from 'next';
import { cookies } from 'next/headers';
import { connection } from 'next/server';
import type { ReactNode } from 'react';

import { parseThemeCookie, THEME_COOKIE_NAME } from '@/theme-cookie';

import '@ownhealth/design-tokens/tokens.css';
import './globals.css';

// Cache Components is enabled, but this application has no static shell:
// every document is rendered per request. That is required for the
// nonce-based Content Security Policy. With Cache Components, an invalid
// cookie can receive a streamed redirect in a 200 response. See docs/adr/0004.
export const instant = false;

export const metadata: Metadata = {
  title: { default: 'OwnHealth', template: '%s · OwnHealth' },
  description: 'Your health. Your data.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  await connection();
  // The theme is part of the server-rendered document, so there is neither a
  // flash of the wrong theme nor an inline script under the CSP. Without the
  // cookie, CSS follows prefers-color-scheme. See docs/adr/0009.
  const theme = parseThemeCookie((await cookies()).get(THEME_COOKIE_NAME)?.value);
  return (
    <html lang="en" data-theme={theme ?? undefined}>
      <body>{children}</body>
    </html>
  );
}
