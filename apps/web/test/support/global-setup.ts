import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import type { TestProject } from 'vitest/node';

import { TEST_PASSWORD_MARKER } from './constants';

declare module 'vitest' {
  export interface ProvidedContext {
    baseUrl: string;
  }
}

const webDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const REQUIRED_ENV = [
  'DATABASE_URL',
  'MIGRATION_DATABASE_URL',
  'OWNHEALTH_ORIGIN',
  'OWNHEALTH_AUTH_SECRET',
  'OWNHEALTH_RECEIPT_HMAC_KEY',
] as const;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function stop(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) {
    return;
  }
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

async function waitUntilReady(baseUrl: string, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`The web server exited early with code ${child.exitCode}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/v1/health/ready`);
      if (response.status === 200) {
        return;
      }
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error('The web server did not become ready within 60 seconds');
}

/**
 * Starts the production build (`next start`) of the web application against
 * the test database and stops it afterwards. On teardown the complete server
 * log is checked for secrets.
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(
      `Missing ${missing.join(', ')}. Run the integration tests with \`pnpm test:integration\` from the repository root.`,
    );
  }

  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const logDir = mkdtempSync(path.join(tmpdir(), 'ownhealth-it-'));
  const logFile = path.join(logDir, 'server.log');
  writeFileSync(logFile, '');

  const child = spawn(
    process.execPath,
    [
      path.join(webDir, 'node_modules', 'next', 'dist', 'bin', 'next'),
      'start',
      '--port',
      String(port),
      '--hostname',
      '127.0.0.1',
    ],
    {
      cwd: webDir,
      env: { ...process.env, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  const chunks: Buffer[] = [];
  child.stdout?.on('data', (chunk: Buffer) => chunks.push(chunk));
  child.stderr?.on('data', (chunk: Buffer) => chunks.push(chunk));

  try {
    await waitUntilReady(baseUrl, child);
  } catch (error) {
    stop(child);
    process.stderr.write(Buffer.concat(chunks).toString('utf8'));
    throw error;
  }
  project.provide('baseUrl', baseUrl);

  return async () => {
    stop(child);
    await new Promise((resolve) => setTimeout(resolve, 200));
    const serverLog = Buffer.concat(chunks).toString('utf8');
    writeFileSync(logFile, serverLog);
    try {
      const forbidden: [string, string][] = [
        ['a test password', TEST_PASSWORD_MARKER],
        ['the auth secret', process.env['OWNHEALTH_AUTH_SECRET'] ?? ''],
        ['the receipt HMAC key', process.env['OWNHEALTH_RECEIPT_HMAC_KEY'] ?? ''],
        ['a session cookie', 'session_token='],
        ['a database URL', 'postgresql://'],
        ['a test e-mail address', '@example.test'],
        ['a synthetic profile height', '171.45'],
        ['a synthetic profile sex', 'prefer_not_to_say'],
        ['a synthetic Accept-Language marker', 'ohlogmk'],
        ['a synthetic database error message', 'Synthetic inference fault'],
      ];
      for (const [label, needle] of forbidden) {
        if (needle !== '' && serverLog.includes(needle)) {
          throw new Error(`The server log contains ${label}. Log file: ${logFile}`);
        }
      }
      // Sanity check that logging was captured at all.
      if (project.name === 'integration' && !readFileSync(logFile, 'utf8').includes('"event"')) {
        throw new Error('No structured server log lines were captured');
      }
      rmSync(logDir, { recursive: true, force: true });
    } catch (error) {
      process.exitCode = 1;
      throw error;
    }
  };
}
