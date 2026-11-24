import path from 'node:path';

import { defineConfig } from '@playwright/test';

const port = Number(process.env['OWNHEALTH_BROWSER_PORT'] ?? 3100);
const baseURL = `http://127.0.0.1:${port}`;
const nextBin = path.join(process.cwd(), 'node_modules', 'next', 'dist', 'bin', 'next');

process.env['OWNHEALTH_ORIGIN'] = baseURL;
process.env['NODE_OPTIONS'] = [
  ...new Set([
    ...(process.env['NODE_OPTIONS']?.split(' ').filter(Boolean) ?? []),
    '--conditions=react-server',
  ]),
].join(' ');

export default defineConfig({
  testDir: './test/browser',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `"${process.execPath}" "${nextBin}" dev --hostname 127.0.0.1 --port ${port}`,
    url: `${baseURL}/api/v1/health/ready`,
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: 'development',
      NEXT_TELEMETRY_DISABLED: '1',
      OWNHEALTH_ORIGIN: baseURL,
    },
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
