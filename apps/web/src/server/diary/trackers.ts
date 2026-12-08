import 'server-only';

import {
  TrackerMutationResultSchema,
  type GenericTracker,
  type TrackerMutation,
  type TrackerMutationResult,
} from '@ownhealth/contracts';
import type { PrismaClient } from '@ownhealth/database';
import { compareDecimal, parseDecimal } from '@ownhealth/domain';

import { trackerDto } from './entries';
import { DiaryServiceError } from './errors';
import { lockMutation, mutationDigest, reserveMutation } from './mutation';

export class TrackerVersionConflict extends Error {
  constructor(readonly current: GenericTracker) {
    super('version_conflict');
  }
}

function checkConfiguration(payload: NonNullable<TrackerMutation['payload']>): void {
  if (payload.inputMin !== null && payload.inputMax !== null) {
    const min = parseDecimal(payload.inputMin);
    const max = parseDecimal(payload.inputMax);
    if (!min.ok || !max.ok || compareDecimal(min.value, max.value) > 0) {
      throw new DiaryServiceError('invalid_request', 400);
    }
  }
}

export async function mutateTracker(
  db: PrismaClient,
  ownerId: string,
  input: TrackerMutation,
): Promise<{ result: TrackerMutationResult; replayed: boolean }> {
  const digest = mutationDigest({ entityType: 'tracker', input });
  checkConfiguration(input.payload);
  try {
    return await db.$transaction(async (tx) => {
      if (await lockMutation(tx, ownerId, input.mutationId)) {
        const receipt = await tx.trackerMutationReceipt.findUnique({
          where: { ownerId_mutationId: { ownerId, mutationId: input.mutationId } },
        });
        if (
          !receipt ||
          receipt.requestDigest === '0'.repeat(64) ||
          receipt.requestDigest !== digest
        ) {
          throw new DiaryServiceError('mutation_id_conflict', 409);
        }
        return {
          result: TrackerMutationResultSchema.parse({
            trackerId: receipt.trackerId,
            resultingVersion: receipt.resultingVersion,
            outcome: receipt.outcome,
          }),
          replayed: true,
        };
      }

      let result: TrackerMutationResult;
      if (input.operation === 'create') {
        const config = input.payload;
        if (
          (config.name === null && config.builtinKey === null) ||
          (config.kind === 'numeric' && !config.unit) ||
          (config.builtinKey === 'weight' && (config.kind !== 'numeric' || config.unit !== 'kg')) ||
          ((config.builtinKey === 'coffee' || config.builtinKey === 'cigarettes') &&
            (config.kind !== 'count' || config.unit !== null))
        ) {
          throw new DiaryServiceError('invalid_request', 400);
        }
        const row = await tx.tracker.create({
          data: {
            id: input.entityId,
            ownerId,
            kind: config.kind,
            builtinKey: config.builtinKey,
            name: config.name,
            unit: config.unit,
            displayPrecision: config.displayPrecision,
            inputMin: config.inputMin,
            inputMax: config.inputMax,
            configSchemaVersion: config.configSchemaVersion,
          },
        });
        result = { trackerId: row.id, resultingVersion: row.version, outcome: 'created' };
      } else {
        const existing = await tx.tracker.findFirst({ where: { id: input.entityId, ownerId } });
        if (!existing) throw new DiaryServiceError('not_found', 404);
        if (
          (input.payload.name === null && existing.builtinKey === null) ||
          (existing.kind === 'numeric' && !input.payload.unit) ||
          (existing.builtinKey === 'weight' && input.payload.unit !== 'kg') ||
          (existing.builtinKey === 'blood_pressure' && input.payload.unit !== 'mmHg') ||
          ((existing.builtinKey === 'coffee' || existing.builtinKey === 'cigarettes') &&
            input.payload.unit !== null)
        ) {
          throw new DiaryServiceError('invalid_request', 400);
        }
        const rows = await tx.tracker.updateManyAndReturn({
          where: { id: input.entityId, ownerId, version: input.baseVersion },
          data: {
            name: input.payload.name,
            unit: input.payload.unit,
            displayPrecision: input.payload.displayPrecision,
            inputMin: input.payload.inputMin,
            inputMax: input.payload.inputMax,
            archivedAt: input.payload.archived ? (existing.archivedAt ?? new Date()) : null,
            version: { increment: 1 },
          },
        });
        const row = rows[0];
        if (!row) {
          const current = await tx.tracker.findFirst({ where: { id: input.entityId, ownerId } });
          if (!current) throw new DiaryServiceError('not_found', 404);
          throw new TrackerVersionConflict(trackerDto(current));
        }
        result = { trackerId: row.id, resultingVersion: row.version, outcome: 'updated' };
      }

      await reserveMutation(tx, ownerId, input.mutationId, 'tracker');
      await tx.trackerMutationReceipt.create({
        data: {
          ownerId,
          mutationId: input.mutationId,
          trackerId: result.trackerId,
          resultingVersion: result.resultingVersion,
          outcome: result.outcome,
          requestDigest: digest,
        },
      });
      return { result, replayed: false };
    });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      throw new DiaryServiceError('tracker_id_conflict', 409);
    }
    throw error;
  }
}

export async function getTracker(db: PrismaClient, ownerId: string, trackerId: string) {
  const row = await db.tracker.findFirst({ where: { id: trackerId, ownerId } });
  if (!row) throw new DiaryServiceError('not_found', 404);
  return trackerDto(row);
}
