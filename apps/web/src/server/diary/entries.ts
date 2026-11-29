import 'server-only';

import {
  MutationResultSchema,
  type EntryMutation,
  type GenericEntry,
  type GenericEntryListQuery,
  type GenericTracker,
  type MutationResult,
} from '@ownhealth/contracts';
import { Prisma, type PrismaClient } from '@ownhealth/database';
import {
  compareDecimal,
  getLocalDateRange,
  isSupportedTimeZone,
  LocalTimeError,
  parseDecimal,
  resolveLocalDateTime,
} from '@ownhealth/domain';
import * as z from 'zod';

import { DiaryServiceError } from './errors';
import { lockMutation, mutationDigest, reserveMutation } from './mutation';

type EntryRow = Prisma.EntryGetPayload<Record<string, never>>;
type TrackerRow = Prisma.TrackerGetPayload<Record<string, never>>;

export class EntryVersionConflict extends Error {
  constructor(
    readonly current: GenericEntry | null,
    readonly currentVersion: number,
  ) {
    super('version_conflict');
  }
}

export function genericEntryDto(row: EntryRow): GenericEntry {
  if (
    row.deletedAt !== null ||
    row.occurredAt === null ||
    row.originalTimezone === null ||
    row.originalUtcOffsetMinutes === null ||
    row.valueSchemaVersion !== 1
  ) {
    throw new Error('Stored entry has an invalid or unsupported shape.');
  }
  let data: GenericEntry['data'];
  switch (row.kind) {
    case 'blood_pressure':
      if (row.systolicMmhg === null || row.diastolicMmhg === null) {
        throw new Error('Stored blood-pressure values are missing.');
      }
      data = {
        kind: row.kind,
        schemaVersion: 1,
        values: {
          systolicMmhg: row.systolicMmhg,
          diastolicMmhg: row.diastolicMmhg,
          pulseBpm: row.pulseBpm,
          arm: row.arm,
          posture: row.posture,
        },
      };
      break;
    case 'numeric':
      if (row.numericValue === null) throw new Error('Stored numeric value is missing.');
      data = { kind: row.kind, schemaVersion: 1, values: { value: row.numericValue.toString() } };
      break;
    case 'count':
      if (row.countValue === null) throw new Error('Stored count is missing.');
      data = { kind: row.kind, schemaVersion: 1, values: { count: row.countValue } };
      break;
    case 'duration':
      if (row.durationSeconds === null) throw new Error('Stored duration is missing.');
      data = { kind: row.kind, schemaVersion: 1, values: { seconds: row.durationSeconds } };
      break;
  }
  return {
    id: row.id,
    trackerId: row.trackerId,
    data,
    occurredAt: row.occurredAt.toISOString(),
    originalTimezone: row.originalTimezone,
    originalUtcOffsetMinutes: row.originalUtcOffsetMinutes,
    note: row.note,
    measurementSessionId: row.measurementSessionId,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function trackerDto(row: TrackerRow): GenericTracker {
  return {
    id: row.id,
    kind: row.kind,
    builtinKey: row.builtinKey,
    name: row.name,
    unit: row.unit,
    displayPrecision: row.displayPrecision,
    inputMin: row.inputMin?.toString() ?? null,
    inputMax: row.inputMax?.toString() ?? null,
    configSchemaVersion: row.configSchemaVersion,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    version: row.version,
  };
}

export async function listTrackers(db: PrismaClient, ownerId: string): Promise<GenericTracker[]> {
  const rows = await db.tracker.findMany({
    where: { ownerId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return rows.map(trackerDto);
}

function resolveTime(input: { measuredAtLocal: string; timeZone: string }) {
  try {
    const resolved = resolveLocalDateTime(input.measuredAtLocal, input.timeZone);
    return {
      occurredAt: new Date(resolved.instant),
      originalTimezone: resolved.timeZone,
      originalUtcOffsetMinutes: resolved.utcOffsetMinutes,
    };
  } catch (error) {
    if (error instanceof LocalTimeError) {
      if (
        error.code === 'ambiguous_local_time' ||
        error.code === 'nonexistent_local_time' ||
        error.code === 'invalid_time_zone'
      ) {
        throw new DiaryServiceError(error.code, 400);
      }
      throw new DiaryServiceError('invalid_request', 400);
    }
    throw error;
  }
}

function valueColumns(data: NonNullable<EntryMutation['payload']>['data']) {
  const empty = {
    systolicMmhg: null,
    diastolicMmhg: null,
    pulseBpm: null,
    arm: null,
    posture: null,
    numericValue: null,
    countValue: null,
    durationSeconds: null,
  };
  switch (data.kind) {
    case 'blood_pressure':
      return { ...empty, ...data.values };
    case 'numeric':
      return { ...empty, numericValue: data.values.value };
    case 'count':
      return { ...empty, countValue: data.values.count };
    case 'duration':
      return { ...empty, durationSeconds: data.values.seconds };
  }
}

function checkBounds(tracker: TrackerRow, payload: NonNullable<EntryMutation['payload']>): void {
  if (payload.data.kind === 'blood_pressure') return;
  const raw =
    payload.data.kind === 'numeric'
      ? payload.data.values.value
      : String(
          payload.data.kind === 'count' ? payload.data.values.count : payload.data.values.seconds,
        );
  const value = parseDecimal(raw);
  if (!value.ok) throw new Error('Validated entry value is not a decimal.');
  const outside = [tracker.inputMin, tracker.inputMax].some((bound, index) => {
    if (bound === null) return false;
    const parsed = parseDecimal(bound.toFixed());
    if (!parsed.ok) throw new Error('Stored tracker bound is not a decimal.');
    const comparison = compareDecimal(value.value, parsed.value);
    return index === 0 ? comparison < 0 : comparison > 0;
  });
  if (outside && !payload.confirmUnusualValue) {
    throw new DiaryServiceError('unusual_value_confirmation_required', 400);
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

export async function mutateEntry(
  db: PrismaClient,
  ownerId: string,
  trackerId: string,
  input: EntryMutation,
): Promise<{ result: MutationResult; replayed: boolean }> {
  const digest = mutationDigest({ entityType: 'entry', trackerId, input });
  try {
    return await db.$transaction(async (tx) => {
      if (await lockMutation(tx, ownerId, input.mutationId)) {
        const receipt = await tx.mutationReceipt.findUnique({
          where: { ownerId_mutationId: { ownerId, mutationId: input.mutationId } },
        });
        if (!receipt || receipt.requestDigest !== digest) {
          throw new DiaryServiceError('mutation_id_conflict', 409);
        }
        return {
          result: MutationResultSchema.parse({
            entryId: receipt.entryId,
            resultingVersion: receipt.resultingVersion,
            outcome: receipt.outcome,
          }),
          replayed: true,
        };
      }

      const locked = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
        SELECT id FROM trackers
        WHERE id = ${trackerId}::uuid AND owner_id = ${ownerId}::uuid AND archived_at IS NULL
        FOR SHARE
      `);
      if (locked.length !== 1) throw new DiaryServiceError('not_found', 404);
      const tracker = await tx.tracker.findFirstOrThrow({ where: { id: trackerId, ownerId } });
      if (input.payload && input.payload.data.kind !== tracker.kind) {
        throw new DiaryServiceError('invalid_request', 400);
      }
      if (input.payload) checkBounds(tracker, input.payload);

      let result: MutationResult;
      if (input.operation === 'create') {
        const row = await tx.entry.create({
          data: {
            id: input.entityId,
            ownerId,
            trackerId,
            kind: input.payload.data.kind,
            ...resolveTime(input.payload.measurementTime),
            ...valueColumns(input.payload.data),
            valueSchemaVersion: input.payload.data.schemaVersion,
            note: input.payload.note,
            measurementSessionId: input.payload.measurementSessionId,
          },
        });
        result = { entryId: row.id, resultingVersion: row.version, outcome: 'created' };
      } else {
        const data =
          input.operation === 'update'
            ? {
                ...valueColumns(input.payload.data),
                ...(input.payload.measurementTime
                  ? resolveTime(input.payload.measurementTime)
                  : {}),
                note: input.payload.note,
                measurementSessionId: input.payload.measurementSessionId,
                valueSchemaVersion: input.payload.data.schemaVersion,
                version: { increment: 1 },
              }
            : {
                occurredAt: null,
                originalTimezone: null,
                originalUtcOffsetMinutes: null,
                systolicMmhg: null,
                diastolicMmhg: null,
                pulseBpm: null,
                arm: null,
                posture: null,
                numericValue: null,
                countValue: null,
                durationSeconds: null,
                note: null,
                measurementSessionId: null,
                deletedAt: new Date(),
                version: { increment: 1 },
              };
        const rows = await tx.entry.updateManyAndReturn({
          where: {
            id: input.entityId,
            ownerId,
            trackerId,
            version: input.baseVersion,
            deletedAt: null,
          },
          data,
        });
        let row = rows[0];
        if (!row) {
          row =
            (await tx.entry.findFirst({
              where: { id: input.entityId, ownerId, trackerId },
            })) ?? undefined;
          if (!row) throw new DiaryServiceError('not_found', 404);
          if (input.operation !== 'delete' || row.deletedAt === null) {
            throw new EntryVersionConflict(
              row.deletedAt === null ? genericEntryDto(row) : null,
              row.version,
            );
          }
        }
        result = {
          entryId: row.id,
          resultingVersion: row.version,
          outcome: input.operation === 'update' ? 'updated' : 'deleted',
        };
      }

      await reserveMutation(tx, ownerId, input.mutationId, 'entry');
      await tx.mutationReceipt.create({
        data: {
          ownerId,
          mutationId: input.mutationId,
          entryId: result.entryId,
          resultingVersion: result.resultingVersion,
          outcome: result.outcome,
          requestDigest: digest,
        },
      });
      return { result, replayed: false };
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new DiaryServiceError('entry_id_conflict', 409);
    }
    throw error;
  }
}

const CursorSchema = z.strictObject({
  occurredAt: z.iso.datetime(),
  id: z.uuid(),
  trackerId: z.uuid().nullable(),
  fromDate: z.iso.date().nullable(),
  throughDate: z.iso.date().nullable(),
  timeZone: z.string().min(1).max(64),
});

export async function listEntries(db: PrismaClient, ownerId: string, query: GenericEntryListQuery) {
  if (!isSupportedTimeZone(query.timeZone)) throw new DiaryServiceError('invalid_time_zone', 400);
  let range: ReturnType<typeof getLocalDateRange> | undefined;
  if (query.fromDate && query.throughDate) {
    try {
      range = getLocalDateRange(query.fromDate, query.throughDate, query.timeZone);
    } catch (error) {
      if (error instanceof RangeError && error.message === 'date_range_too_large') {
        throw new DiaryServiceError('date_range_too_large', 400);
      }
      if (error instanceof LocalTimeError) throw new DiaryServiceError('invalid_request', 400);
      throw error;
    }
  }
  let cursor: z.infer<typeof CursorSchema> | undefined;
  if (query.cursor) {
    let decoded: unknown;
    try {
      decoded = JSON.parse(Buffer.from(query.cursor, 'base64url').toString('utf8')) as unknown;
    } catch {
      throw new DiaryServiceError('invalid_request', 400);
    }
    const parsed = CursorSchema.safeParse(decoded);
    if (
      !parsed.success ||
      parsed.data.trackerId !== (query.trackerId ?? null) ||
      parsed.data.fromDate !== (query.fromDate ?? null) ||
      parsed.data.throughDate !== (query.throughDate ?? null) ||
      parsed.data.timeZone !== query.timeZone
    )
      throw new DiaryServiceError('invalid_request', 400);
    cursor = parsed.data;
  }
  const rows = await db.entry.findMany({
    where: {
      ownerId,
      deletedAt: null,
      ...(query.trackerId ? { trackerId: query.trackerId } : {}),
      ...(range
        ? { occurredAt: { gte: new Date(range.startInclusive), lt: new Date(range.endExclusive) } }
        : {}),
      ...(cursor
        ? {
            OR: [
              { occurredAt: { lt: new Date(cursor.occurredAt) } },
              { occurredAt: new Date(cursor.occurredAt), id: { lt: cursor.id } },
            ],
          }
        : {}),
    },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
  });
  const visible = rows.slice(0, query.limit);
  const entries = visible.map(genericEntryDto);
  const last = entries.at(-1);
  const nextCursor =
    rows.length > query.limit && last
      ? Buffer.from(
          JSON.stringify({
            occurredAt: last.occurredAt,
            id: last.id,
            trackerId: query.trackerId ?? null,
            fromDate: query.fromDate ?? null,
            throughDate: query.throughDate ?? null,
            timeZone: query.timeZone,
          }),
        ).toString('base64url')
      : null;
  return { entries, nextCursor };
}

export async function getEntry(db: PrismaClient, ownerId: string, trackerId: string, id: string) {
  const row = await db.entry.findFirst({ where: { id, ownerId, trackerId, deletedAt: null } });
  if (!row) throw new DiaryServiceError('not_found', 404);
  return genericEntryDto(row);
}
