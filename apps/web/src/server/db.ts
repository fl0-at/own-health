import 'server-only';

import { createPrismaClient, type PrismaClient } from '@ownhealth/database';

import { getServerConfig } from './config/env';

const globalRef = globalThis as typeof globalThis & { __ownhealthDb?: PrismaClient };

/**
 * Process-wide Prisma Client using the least-privilege runtime role. Stored
 * on globalThis so that development hot reloads do not open new pools.
 */
export function getDb(): PrismaClient {
  globalRef.__ownhealthDb ??= createPrismaClient(getServerConfig().databaseUrl);
  return globalRef.__ownhealthDb;
}
