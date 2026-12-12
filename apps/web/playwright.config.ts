import path from 'node:path';

import { defineConfig } from '@playwright/test';

// scripts/run-integration.mjs is the entry point: it provides the database, the
// production build and a TLS forwarder from OWNHEALTH_ORIGIN (https://localhost:…)
// to the application port, like the reverse proxy in the deployment.
const port = Number(process.env['OWNHEALTH_BROWSER_PORT'] ?? 3100);
const upstream = `http://127.0.0.1:${port}`;
const baseURL = process.env['OWNHEALTH_ORIGIN'];
if (!baseURL?.startsWith('https://')) {
  throw new Error('Run the browser tests through `pnpm test:integration` (needs an https origin).');
}
const shard = process.env['OWNHEALTH_BROWSER_SHARD'];
const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');

// The test process imports server modules (`server-only`) to create accounts.
const serverNodeOptions = (process.env['NODE_OPTIONS'] ?? '')
  .split(' ')
  .filter((option) => option && option !== '--conditions=react-server');
process.env['NODE_OPTIONS'] = [...serverNodeOptions, '--conditions=react-server'].join(' ');

export default defineConfig({
  testDir: './test/browser',
  fullyParallel: false,
  workers: 1,
  ...(process.env['OWNHEALTH_BROWSER_GREP']
    ? { grep: new RegExp(process.env['OWNHEALTH_BROWSER_GREP']) }
    : {}),
  reporter: [
    ['list'],
    ...(process.env['CI'] ? [['github'] as const] : []),
    // One shard of the CI matrix (scripts/run-integration.mjs validates the value); the CI
    // result job merges the blob reports and checks that every test ran exactly once.
    ...(shard ? [['blob', { fileName: `report-${shard.replace('/', '-of-')}.zip` }] as const] : []),
  ],
  use: {
    baseURL,
    browserName: 'chromium',
    headless: true,
    // Existing tests assert English copy; German flows opt in per context.
    locale: 'en-US',
    // Accepted risk, scoped to this harness: the only HTTPS origin the tests reach is the
    // forwarder in scripts/run-integration.mjs, bound to 127.0.0.1, presenting a
    // self-signed `localhost` certificate minted in memory for this run (valid one day,
    // key never written to disk). Chromium's SPKI pin would not cover `route.fetch()`,
    // which verifies TLS in the Node test process, and trusting the certificate there
    // would mean writing it to disk for NODE_EXTRA_CA_CERTS. The CSP allows only the
    // page's own origin, and test/integration/pages.test.ts asserts that the HTML
    // references no third-party origin.
    ignoreHTTPSErrors: true,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `"${process.execPath}" "${nextBin}" start --hostname 127.0.0.1 --port ${port}`,
    url: `${upstream}/api/v1/health/ready`,
    cwd: process.cwd(),
    env: {
      ...process.env,
      // The production server runs without the react-server condition, like the HTTP
      // integration suite and the container image.
      NODE_OPTIONS: serverNodeOptions.join(' '),
      NODE_ENV: 'production',
      NEXT_TELEMETRY_DISABLED: '1',
      OWNHEALTH_ORIGIN: baseURL,
      // The pseudo-locale en-XA for the reflow walk. This is the regular (non-image) build;
      // the container image refuses the flag (src/test-locales.ts).
      OWNHEALTH_TEST_LOCALES: '1',
    },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
