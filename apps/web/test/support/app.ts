import { randomBytes, randomUUID } from 'node:crypto';

import { API_V1_PATHS } from '@ownhealth/contracts';
import { createPrismaClient, type PrismaClient } from '@ownhealth/database';
import { inject } from 'vitest';

import { createAccount } from '@/server/auth/accounts';
import { parseServerConfig, type ServerConfig } from '@/server/config/env';

import { CLIENT_IP_HEADER, SESSION_COOKIE_NAME, TEST_PASSWORD_MARKER } from './constants';

export const baseUrl = (): string => inject('baseUrl');

export function testConfig(): ServerConfig {
  return parseServerConfig(process.env);
}

/** The public origin; equals the `Origin` header a browser would send. */
export const origin = (): string => testConfig().origin;

let db: PrismaClient | undefined;

/** Prisma Client connected as the least-privilege runtime role. */
export function testDb(): PrismaClient {
  db ??= createPrismaClient(testConfig().databaseUrl, { poolSize: 3 });
  return db;
}

export async function closeTestDb(): Promise<void> {
  await db?.$disconnect();
  db = undefined;
}

/**
 * A distinct client address per call. Login attempts are rate limited per
 * address, so unrelated tests (and test files) must not share one.
 */
export function uniqueClientIp(): string {
  const [a = 0, b = 0, c = 0] = randomBytes(3);
  return `10.${a}.${b}.${(c % 254) + 1}`;
}

export interface TestAccount {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly password: string;
}

/** Creates an additional, synthetic account through the same service the CLI uses. */
export async function createTestAccount(label: string): Promise<TestAccount> {
  const unique = randomUUID().slice(0, 8);
  const email = `${label}-${unique}@example.test`;
  const name = `Test ${label} ${unique}`;
  const password = `${TEST_PASSWORD_MARKER}${randomUUID()}`;
  const account = await createAccount(
    testDb(),
    testConfig(),
    { email, name, password },
    { allowAdditional: true },
  );
  return { id: account.id, email, name, password };
}

export interface ParsedSetCookie {
  readonly name: string;
  readonly value: string;
  readonly attributes: ReadonlyMap<string, string>;
  readonly raw: string;
}

export function parseSetCookies(response: Response): ParsedSetCookie[] {
  return response.headers.getSetCookie().map((raw) => {
    const [pair = '', ...attributeParts] = raw.split(';');
    const separator = pair.indexOf('=');
    const attributes = new Map<string, string>();
    for (const part of attributeParts) {
      const [key = '', ...rest] = part.trim().split('=');
      attributes.set(key.toLowerCase(), rest.join('='));
    }
    return {
      name: pair.slice(0, separator).trim(),
      value: pair.slice(separator + 1).trim(),
      attributes,
      raw,
    };
  });
}

export interface RequestOptions {
  readonly method?: string;
  /** Value of the Cookie header, e.g. from `sessionCookieHeader`. */
  readonly cookie?: string;
  /** `Origin` header. Defaults to none; pass `origin()` to act like the browser. */
  readonly origin?: string;
  readonly clientIp?: string;
  readonly headers?: Record<string, string>;
  readonly json?: unknown;
  readonly body?: string;
}

/** One HTTP request to the application, never following redirects. */
export async function request(path: string, options: RequestOptions = {}): Promise<Response> {
  const headers = new Headers(options.headers);
  if (options.cookie !== undefined) {
    headers.set('cookie', options.cookie);
  }
  if (options.origin !== undefined) {
    headers.set('origin', options.origin);
  }
  headers.set(CLIENT_IP_HEADER, options.clientIp ?? uniqueClientIp());
  let body = options.body;
  if (options.json !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(options.json);
  }
  return fetch(`${baseUrl()}${path}`, {
    method: options.method ?? 'GET',
    headers,
    redirect: 'manual',
    ...(body !== undefined ? { body } : {}),
  });
}

export function login(
  credentials: { email: string; password: string },
  options: Omit<RequestOptions, 'method' | 'json'> = {},
): Promise<Response> {
  return request(API_V1_PATHS.authLogin, {
    origin: origin(),
    ...options,
    method: 'POST',
    json: credentials,
  });
}

export interface SignedIn {
  readonly cookie: string;
  readonly token: ParsedSetCookie;
}

/** Signs in and returns the Cookie header value for subsequent requests. */
export async function signInAs(account: TestAccount): Promise<SignedIn> {
  const response = await login({ email: account.email, password: account.password });
  if (response.status !== 200) {
    throw new Error(`Test sign-in failed with status ${response.status}`);
  }
  const token = parseSetCookies(response).find((cookie) => cookie.name === SESSION_COOKIE_NAME);
  if (!token) {
    throw new Error('Test sign-in did not set the session cookie');
  }
  return { cookie: `${token.name}=${token.value}`, token };
}
