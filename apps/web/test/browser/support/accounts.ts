import { randomBytes, randomUUID } from 'node:crypto';

import { createPrismaClient, type PrismaClient } from '@ownhealth/database';

import { createAccount } from '../../../src/server/auth/accounts';
import { parseServerConfig } from '../../../src/server/config/env';
import { TEST_PASSWORD_MARKER } from '../../support/constants';

export interface BrowserAccount {
  readonly id: string;
  readonly email: string;
  readonly name: string;
  readonly password: string;
}

let db: PrismaClient | undefined;

export function testDb(): PrismaClient {
  const databaseUrl = process.env['DATABASE_URL'];
  if (!databaseUrl) {
    throw new Error('DATABASE_URL must point to the disposable browser-test database.');
  }
  db ??= createPrismaClient(databaseUrl, { poolSize: 2 });
  return db;
}

export async function createBrowserAccount(label: string): Promise<BrowserAccount> {
  const unique = randomUUID().slice(0, 8);
  const email = `${label}-${unique}@example.test`;
  const name = `Browser ${label} ${unique}`;
  const password = `${TEST_PASSWORD_MARKER}${randomUUID()}`;
  const account = await createAccount(
    testDb(),
    parseServerConfig(process.env),
    { email, name, password },
    { allowAdditional: true },
  );
  return { id: account.id, email: account.email, name, password };
}

export async function expireBrowserSessions(userId: string): Promise<void> {
  await testDb().session.updateMany({
    where: { userId },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
}

export async function revokeBrowserSessions(userId: string): Promise<void> {
  await testDb().session.deleteMany({ where: { userId } });
}

export async function closeBrowserTestDb(): Promise<void> {
  await db?.$disconnect();
  db = undefined;
}

export function uniqueBrowserClientIp(): string {
  const [a = 0, b = 0, c = 1] = randomBytes(3);
  return `10.${a}.${b}.${c}`;
}
