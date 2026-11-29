import 'server-only';

import { createHash } from 'node:crypto';

import { Prisma } from '@ownhealth/database';

export function mutationDigest(value: unknown): string {
  const canonical = JSON.stringify(value, (_key, item: unknown) => {
    if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
      return Object.fromEntries(
        Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
      );
    }
    return item;
  });
  if (canonical === undefined) throw new Error('Mutation is not JSON serializable.');
  return createHash('sha256').update(canonical).digest('hex');
}

export async function lockMutation(
  tx: Prisma.TransactionClient,
  ownerId: string,
  mutationId: string,
): Promise<boolean> {
  await tx.$queryRaw(Prisma.sql`
    SELECT 1 FROM pg_advisory_xact_lock(
      hashtextextended(${ownerId}::text || ':' || ${mutationId}::text, 0)
    )
  `);
  const identity = await tx.mutationIdentity.findUnique({
    where: { ownerId_mutationId: { ownerId, mutationId } },
  });
  return identity !== null;
}

export async function reserveMutation(
  tx: Prisma.TransactionClient,
  ownerId: string,
  mutationId: string,
  entityKind: 'entry' | 'tracker',
): Promise<void> {
  await tx.mutationIdentity.create({ data: { ownerId, mutationId, entityKind } });
}
