import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import type { ReactNode } from 'react';

import './globals.css';

// Cache Components is enabled, but this application has no static shell:
// every document is rendered per request. That is required for the
// nonce-based Content Security Policy. With Cache Components, an invalid
// cookie can receive a streamed redirect in a 200 response. See docs/adr/0004.
export const instant = false;

export const metadata: Metadata = {
  title: 'OwnHealth',
  description: 'Your health. Your data.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
