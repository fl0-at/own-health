import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from './generated/prisma/client';

export interface CreatePrismaClientOptions {
  /** Maximum number of pooled connections. */
  readonly poolSize?: number;
}

/**
 * Creates a Prisma Client bound to an explicit connection string.
 *
 * The caller decides which role connects: the web application passes the
 * least-privilege runtime role (DATABASE_URL). Nothing here reads environment
 * variables or .env files.
 */
export function createPrismaClient(
  connectionString: string,
  options: CreatePrismaClientOptions = {},
): PrismaClient {
  const adapter = new PrismaPg({
    connectionString,
    max: options.poolSize ?? 10,
  });
  return new PrismaClient({ adapter });
}
