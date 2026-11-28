import path from 'node:path';

import type { NextConfig } from 'next';

// The standalone server bundle is only produced for the container image
// (infra/docker/web.Dockerfile sets OWNHEALTH_STANDALONE=1). On Windows,
// standalone output needs symlink privileges, and `next start` cannot serve a
// standalone build, so local builds and tests use the regular output.
const standalone = process.env['OWNHEALTH_STANDALONE'] === '1';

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

  poweredByHeader: false,
  reactStrictMode: true,

  // Workspace packages ship TypeScript sources.
  transpilePackages: [
    '@ownhealth/contracts',
    '@ownhealth/database',
    '@ownhealth/design-tokens',
    '@ownhealth/domain',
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
