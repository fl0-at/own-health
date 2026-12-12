import path from 'node:path';

import type { NextConfig } from 'next';

import { testLocalesEnabled } from './src/test-locales';

// The standalone server bundle is only produced for the container image
// (infra/docker/web.Dockerfile sets OWNHEALTH_STANDALONE=1). On Windows,
// standalone output needs symlink privileges, and `next start` cannot serve a
// standalone build, so local builds and tests use the regular output.
const standalone = process.env['OWNHEALTH_STANDALONE'] === '1';

// Test-only locales are refused in the image build; throws before anything is built.
testLocalesEnabled(process.env['OWNHEALTH_TEST_LOCALES'], { imageBuild: standalone });

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
  },
];

const nextConfig: NextConfig = {
  // Explicit caching model (docs/adr/0004): Cache Components is on, nothing is
  // cached unless a `use cache` directive opts in, and ESLint forbids that
  // directive. Every route is rendered per request.
  cacheComponents: true,
  partialPrefetching: true,

  // Inlined at build time, so the running image refuses test locales even when the
  // flag is only set at run time (server/i18n/catalogues.ts).
  env: { OWNHEALTH_IMAGE_BUILD: standalone ? '1' : '0' },

  poweredByHeader: false,
  reactStrictMode: true,

  // Page titles are localised in generateMetadata. Blocking metadata keeps <title> in
  // <head> instead of streaming it into <body>, where it can briefly go missing during
  // client navigation (axe document-title). Applies to every user agent.
  htmlLimitedBots: /.*/,

  // Workspace packages ship TypeScript sources.
  transpilePackages: [
    '@ownhealth/contracts',
    '@ownhealth/database',
    '@ownhealth/design-tokens',
    '@ownhealth/domain',
    '@ownhealth/i18n',
    '@ownhealth/icons',
  ],
  // Native addon; must be loaded from node_modules, not bundled.
  serverExternalPackages: ['@node-rs/argon2'],

  ...(standalone
    ? {
        output: 'standalone' as const,
        outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
      }
    : {}),

  headers: () =>
    Promise.resolve([
      { source: '/:path*', headers: securityHeaders },
      {
        // Backstop: Route Handlers also set this explicitly on every response.
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
      },
    ]),
};

export default nextConfig;
