import 'server-only';

import { randomUUID } from 'node:crypto';

import type {
  BloodPressureEntry,
  BloodPressureTracker,
  CreateBloodPressureEntryRequest,
  DashboardQuery,
  DashboardResponse,
  DeleteBloodPressureEntryRequest,
  EntryListQuery,
  UpdateBloodPressureEntryRequest,
} from '@ownhealth/contracts';
import {
  getLocalDateRange,
  getPresetDateRange,
  LocalTimeError,
  isSupportedTimeZone,
  resolveLocalDateTime,
} from '@ownhealth/domain';
import { Prisma, type PrismaClient } from '@ownhealth/database';
import * as z from 'zod';

import { DiaryServiceError } from './errors';

const EntryCursorSchema = z.strictObject({
  occurredAt: z.iso.datetime(),
  id: z.uuid(),
  fromDate: z.iso.date().nullable(),
  throughDate: z.iso.date().nullable(),
  timeZone: z.string().min(1).max(64),
});

type EntryCursor = z.infer<typeof EntryCursorSchema>;
type EntryRow = Prisma.EntryGetPayload<Record<string, never>>;
type TrackerRow = Prisma.TrackerGetPayload<Record<string, never>>;

interface DashboardAggregateRow {
  readonly readingCount: string;
  readonly daysWithReadings: string;
  readonly systolicSum: string | null;
  readonly diastolicSum: string | null;
  readonly pulseSum: string | null;
  readonly pulseCount: string;
}

interface DailyAggregateRow {
  readonly localDate: string;
  readonly systolicSum: string;
  readonly diastolicSum: string;
  readonly sampleCount: string;
  readonly pulseSum: string | null;
  readonly pulseCount: string;
}

interface NormalizedMeasurementTime {
  readonly occurredAt: Date;
  readonly originalTimezone: string;
  readonly originalUtcOffsetMinutes: number;
}

interface NormalizedEntryValues {
  readonly systolicMmhg: number;
  readonly diastolicMmhg: number;
  readonly pulseBpm: number | null;
  readonly note: string | null;
  readonly arm: 'left' | 'right' | null;
  readonly posture: 'sitting' | 'standing' | 'lying' | null;
}

interface NormalizedEntryInput extends NormalizedMeasurementTime, NormalizedEntryValues {}

function mapLocalTimeError(error: LocalTimeError): DiaryServiceError {
  if (
    error.code === 'ambiguous_local_time' ||
    error.code === 'nonexistent_local_time' ||
    error.code === 'invalid_time_zone'
  ) {
    return new DiaryServiceError(error.code, 400);
  }
  return new DiaryServiceError('invalid_request', 400);
}

function normalizeMeasurementTime(
  input: Pick<CreateBloodPressureEntryRequest, 'measuredAtLocal' | 'timeZone'>,
): NormalizedMeasurementTime {
  let resolved;
  try {
    resolved = resolveLocalDateTime(input.measuredAtLocal, input.timeZone);
  } catch (error) {
    if (error instanceof LocalTimeError) {
      throw mapLocalTimeError(error);
    }
    throw error;
  }

  return {
    occurredAt: new Date(resolved.instant),
    originalTimezone: resolved.timeZone,
    originalUtcOffsetMinutes: resolved.utcOffsetMinutes,
  };
}

function normalizeValues(
  input: CreateBloodPressureEntryRequest | UpdateBloodPressureEntryRequest,
): NormalizedEntryValues {
  return {
    systolicMmhg: input.systolicMmhg,
    diastolicMmhg: input.diastolicMmhg,
    pulseBpm: input.pulseBpm ?? null,
    note: input.note ?? null,
    arm: input.arm ?? null,
    posture: input.posture ?? null,
  };
}

function entryDto(row: EntryRow): BloodPressureEntry {
  if (row.kind !== 'blood_pressure' || row.systolicMmhg === null || row.diastolicMmhg === null) {
    throw new Error('Stored blood-pressure entry violates its value shape.');
  }

  return {
    id: row.id,
    trackerId: row.trackerId,
    kind: 'blood_pressure',
    occurredAt: row.occurredAt.toISOString(),
    originalTimezone: row.originalTimezone,
    originalUtcOffsetMinutes: row.originalUtcOffsetMinutes,
    systolicMmhg: row.systolicMmhg,
    diastolicMmhg: row.diastolicMmhg,
    pulseBpm: row.pulseBpm,
    note: row.note,
    arm: row.arm,
    posture: row.posture,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function trackerDto(row: TrackerRow): BloodPressureTracker {
  if (row.kind !== 'blood_pressure' || row.builtinKey !== 'blood_pressure' || row.unit !== 'mmHg') {
    throw new Error('Stored built-in blood-pressure tracker violates its invariant.');
  }
  return {
    id: row.id,
    kind: 'blood_pressure',
    builtinKey: 'blood_pressure',
    name: row.name,
    unit: 'mmHg',
    version: row.version,
  };
}

export async function initializeBloodPressureTracker(
  db: PrismaClient,
  ownerId: string,
): Promise<BloodPressureTracker> {
  const key = { ownerId, builtinKey: 'blood_pressure' as const };
  await db.tracker.createMany({
    data: [
      {
        id: randomUUID(),
        ownerId,
        kind: 'blood_pressure',
        builtinKey: 'blood_pressure',
        name: 'Blood pressure',
        unit: 'mmHg',
      },
    ],
    skipDuplicates: true,
  });

  const tracker = await db.tracker.findUnique({ where: { ownerId_builtinKey: key } });
  if (!tracker) {
    throw new Error('Blood-pressure tracker initialization did not persist a tracker.');
  }
  return trackerDto(tracker);
}

async function findActiveBloodPressureTracker(
  db: Prisma.TransactionClient,
  ownerId: string,
): Promise<TrackerRow> {
  const tracker = await db.tracker.findUnique({
    where: { ownerId_builtinKey: { ownerId, builtinKey: 'blood_pressure' } },
  });
  if (
    !tracker ||
    tracker.archivedAt !== null ||
    tracker.kind !== 'blood_pressure' ||
    tracker.builtinKey !== 'blood_pressure'
  ) {
    throw new DiaryServiceError('tracker_not_initialized', 409);
  }
  return tracker;
}

function sameCreatePayload(row: EntryRow, trackerId: string, input: NormalizedEntryInput): boolean {
  return (
    row.deletedAt === null &&
    row.trackerId === trackerId &&
    row.kind === 'blood_pressure' &&
    row.occurredAt.getTime() === input.occurredAt.getTime() &&
    row.originalTimezone === input.originalTimezone &&
    row.originalUtcOffsetMinutes === input.originalUtcOffsetMinutes &&
    row.systolicMmhg === input.systolicMmhg &&
    row.diastolicMmhg === input.diastolicMmhg &&
    row.pulseBpm === input.pulseBpm &&
    row.note === input.note &&
    row.arm === input.arm &&
    row.posture === input.posture
  );
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

export async function createBloodPressureEntry(
  db: PrismaClient,
  ownerId: string,
  input: CreateBloodPressureEntryRequest,
): Promise<{ entry: BloodPressureEntry; replayed: boolean }> {
  const tracker = await findActiveBloodPressureTracker(db, ownerId);
  const normalized = { ...normalizeValues(input), ...normalizeMeasurementTime(input) };
  try {
    const row = await db.entry.create({
      data: {
        id: input.id,
        ownerId,
        trackerId: tracker.id,
        kind: 'blood_pressure',
        occurredAt: normalized.occurredAt,
        originalTimezone: normalized.originalTimezone,
        originalUtcOffsetMinutes: normalized.originalUtcOffsetMinutes,
        systolicMmhg: normalized.systolicMmhg,
        diastolicMmhg: normalized.diastolicMmhg,
        pulseBpm: normalized.pulseBpm,
        note: normalized.note,
        arm: normalized.arm,
        posture: normalized.posture,
      },
    });
    return { entry: entryDto(row), replayed: false };
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
    const existing = await db.entry.findFirst({ where: { id: input.id, ownerId } });
    if (!existing) {
      throw new DiaryServiceError('entry_id_conflict', 409);
    }
    if (sameCreatePayload(existing, tracker.id, normalized)) {
      return { entry: entryDto(existing), replayed: true };
    }
    throw new DiaryServiceError('entry_id_conflict', 409);
  }
}

function decodeCursor(cursor: string, query: EntryListQuery): EntryCursor {
  let value: unknown;
  try {
    value = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown;
  } catch {
    throw new DiaryServiceError('invalid_request', 400);
  }
  const parsed = EntryCursorSchema.safeParse(value);
  if (
    !parsed.success ||
    parsed.data.timeZone !== query.timeZone ||
    parsed.data.fromDate !== (query.fromDate ?? null) ||
    parsed.data.throughDate !== (query.throughDate ?? null)
  ) {
    throw new DiaryServiceError('invalid_request', 400);
  }
  return parsed.data;
}

function encodeCursor(row: EntryRow, query: EntryListQuery): string {
  const cursor: EntryCursor = {
    occurredAt: row.occurredAt.toISOString(),
    id: row.id,
    fromDate: query.fromDate ?? null,
    throughDate: query.throughDate ?? null,
    timeZone: query.timeZone,
  };
  return Buffer.from(JSON.stringify(cursor)).toString('base64url');
}

export async function listBloodPressureEntries(
  db: PrismaClient,
  ownerId: string,
  query: EntryListQuery,
): Promise<{ entries: BloodPressureEntry[]; nextCursor: string | null }> {
  if (!isSupportedTimeZone(query.timeZone)) {
    throw new DiaryServiceError('invalid_time_zone', 400);
  }
  const tracker = await findActiveBloodPressureTracker(db, ownerId);
  let range: ReturnType<typeof getLocalDateRange> | undefined;
  if (query.fromDate && query.throughDate) {
    try {
      range = getLocalDateRange(query.fromDate, query.throughDate, query.timeZone);
    } catch (error) {
      if (error instanceof LocalTimeError) {
        throw mapLocalTimeError(error);
      }
      if (error instanceof RangeError && error.message === 'date_range_too_large') {
        throw new DiaryServiceError('date_range_too_large', 400);
      }
      throw error;
    }
  }
  const cursor = query.cursor ? decodeCursor(query.cursor, query) : undefined;
  const rows = await db.entry.findMany({
    where: {
      ownerId,
      trackerId: tracker.id,
      kind: 'blood_pressure',
      deletedAt: null,
      ...(range
        ? {
            occurredAt: {
              gte: new Date(range.startInclusive),
              lt: new Date(range.endExclusive),
            },
          }
        : {}),
      ...(cursor
        ? {
            OR: [
              { occurredAt: { lt: new Date(cursor.occurredAt) } },
              {
                occurredAt: new Date(cursor.occurredAt),
                id: { lt: cursor.id },
              },
            ],
          }
        : {}),
    },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
  });
  const hasMore = rows.length > query.limit;
  const visibleRows = hasMore ? rows.slice(0, query.limit) : rows;
  return {
    entries: visibleRows.map(entryDto),
    nextCursor: hasMore ? encodeCursor(visibleRows[visibleRows.length - 1]!, query) : null,
  };
}

function safeCount(value: string): number {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new RangeError('Database count cannot be represented safely.');
  }
  return count;
}

function exactMean(sum: string | null, sampleCount: number) {
  if (sampleCount === 0) {
    return null;
  }
  if (sum === null) {
    throw new Error('Stored blood-pressure values are missing from an aggregate.');
  }
  return { sum, sampleCount };
}

export async function getBloodPressureDashboard(
  db: PrismaClient,
  ownerId: string,
  query: DashboardQuery,
): Promise<DashboardResponse> {
  if (!isSupportedTimeZone(query.timeZone)) {
    throw new DiaryServiceError('invalid_time_zone', 400);
  }

  let range: ReturnType<typeof getLocalDateRange>;
  try {
    range = getLocalDateRange(query.fromDate, query.throughDate, query.timeZone);
  } catch (error) {
    if (error instanceof LocalTimeError) {
      throw mapLocalTimeError(error);
    }
    if (error instanceof RangeError && error.message === 'date_range_too_large') {
      throw new DiaryServiceError('date_range_too_large', 400);
    }
    throw error;
  }

  return db.$transaction(
    async (tx) => {
      const tracker = await findActiveBloodPressureTracker(tx, ownerId);
      const startInclusive = new Date(range.startInclusive);
      const endExclusive = new Date(range.endExclusive);
      const where: Prisma.EntryWhereInput = {
        ownerId,
        trackerId: tracker.id,
        kind: 'blood_pressure',
        deletedAt: null,
        occurredAt: { gte: startInclusive, lt: endExclusive },
      };
      const [aggregate] = await tx.$queryRaw<DashboardAggregateRow[]>(Prisma.sql`
        SELECT
          COUNT(*)::text AS "readingCount",
          COUNT(DISTINCT (e.occurred_at AT TIME ZONE ${query.timeZone})::date)::text AS "daysWithReadings",
          SUM(e.systolic_mmhg)::text AS "systolicSum",
          SUM(e.diastolic_mmhg)::text AS "diastolicSum",
          SUM(e.pulse_bpm)::text AS "pulseSum",
          COUNT(e.pulse_bpm)::text AS "pulseCount"
        FROM entries AS e
        WHERE e.owner_id = ${ownerId}::uuid
          AND e.tracker_id = ${tracker.id}::uuid
          AND e.kind = 'blood_pressure'
          AND e.deleted_at IS NULL
          AND e.occurred_at >= ${startInclusive}
          AND e.occurred_at < ${endExclusive}
      `);
      if (!aggregate) {
        throw new Error('Dashboard aggregate query returned no result.');
      }

      const readingCount = safeCount(aggregate.readingCount);
      const daysWithReadings = safeCount(aggregate.daysWithReadings);
      const pulseCount = safeCount(aggregate.pulseCount);
      const latestRow = await tx.entry.findFirst({
        where,
        orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      });
      const summary = {
        readingCount,
        daysWithReadings,
        latest: latestRow ? entryDto(latestRow) : null,
        systolicMean: exactMean(aggregate.systolicSum, readingCount),
        diastolicMean: exactMean(aggregate.diastolicSum, readingCount),
        pulseMean: exactMean(aggregate.pulseSum, pulseCount),
      };
      const responseBase = {
        fromDate: range.fromDate,
        throughDate: range.throughDate,
        timeZone: query.timeZone,
        todayIsIncomplete: query.throughDate === getPresetDateRange(1, query.timeZone).throughDate,
        summary,
      };

      if (readingCount <= 1000) {
        const rows = await tx.entry.findMany({
          where,
          orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
        });
        return {
          ...responseBase,
          chart: {
            mode: 'raw',
            points: rows.map((row) => {
              const entry = entryDto(row);
              return {
                kind: 'reading',
                id: entry.id,
                occurredAt: entry.occurredAt,
                systolicMmhg: entry.systolicMmhg,
                diastolicMmhg: entry.diastolicMmhg,
                pulseBpm: entry.pulseBpm,
              };
            }),
          },
        };
      }

      const dailyRows = await tx.$queryRaw<DailyAggregateRow[]>(Prisma.sql`
        SELECT
          (e.occurred_at AT TIME ZONE ${query.timeZone})::date::text AS "localDate",
          SUM(e.systolic_mmhg)::text AS "systolicSum",
          SUM(e.diastolic_mmhg)::text AS "diastolicSum",
          COUNT(*)::text AS "sampleCount",
          SUM(e.pulse_bpm)::text AS "pulseSum",
          COUNT(e.pulse_bpm)::text AS "pulseCount"
        FROM entries AS e
        WHERE e.owner_id = ${ownerId}::uuid
          AND e.tracker_id = ${tracker.id}::uuid
          AND e.kind = 'blood_pressure'
          AND e.deleted_at IS NULL
          AND e.occurred_at >= ${startInclusive}
          AND e.occurred_at < ${endExclusive}
        GROUP BY 1
        ORDER BY 1
      `);
      return {
        ...responseBase,
        chart: {
          mode: 'daily_average',
          points: dailyRows.map((row) => ({
            kind: 'daily_average',
            localDate: row.localDate,
            systolicMean: { sum: row.systolicSum, sampleCount: safeCount(row.sampleCount) },
            diastolicMean: { sum: row.diastolicSum, sampleCount: safeCount(row.sampleCount) },
            pulseMean: exactMean(row.pulseSum, safeCount(row.pulseCount)),
          })),
        },
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

export async function getBloodPressureEntry(
  db: PrismaClient,
  ownerId: string,
  id: string,
): Promise<BloodPressureEntry> {
  const row = await db.entry.findFirst({
    where: { id, ownerId, kind: 'blood_pressure', deletedAt: null },
  });
  if (!row) {
    throw new DiaryServiceError('not_found', 404);
  }
  return entryDto(row);
}

async function findOwnedEntry(
  db: PrismaClient,
  ownerId: string,
  id: string,
): Promise<EntryRow | null> {
  return db.entry.findFirst({ where: { id, ownerId, kind: 'blood_pressure' } });
}

export async function updateBloodPressureEntry(
  db: PrismaClient,
  ownerId: string,
  id: string,
  input: UpdateBloodPressureEntryRequest,
): Promise<BloodPressureEntry> {
  const values = normalizeValues(input);
  const measurementTime = input.measurementTime
    ? normalizeMeasurementTime(input.measurementTime)
    : undefined;
  const rows = await db.entry.updateManyAndReturn({
    where: {
      id,
      ownerId,
      kind: 'blood_pressure',
      version: input.version,
      deletedAt: null,
    },
    data: {
      ...values,
      ...measurementTime,
      version: { increment: 1 },
    },
  });
  const updated = rows[0];
  if (updated) {
    return entryDto(updated);
  }

  const current = await findOwnedEntry(db, ownerId, id);
  if (!current || current.deletedAt !== null) {
    throw new DiaryServiceError('not_found', 404);
  }
  throw new DiaryServiceError('version_conflict', 409, entryDto(current));
}

export async function deleteBloodPressureEntry(
  db: PrismaClient,
  ownerId: string,
  id: string,
  input: DeleteBloodPressureEntryRequest,
): Promise<void> {
  const rows = await db.entry.updateManyAndReturn({
    where: {
      id,
      ownerId,
      kind: 'blood_pressure',
      version: input.version,
      deletedAt: null,
    },
    data: {
      deletedAt: new Date(),
      version: { increment: 1 },
    },
  });
  if (rows.length === 1) {
    return;
  }

  const current = await findOwnedEntry(db, ownerId, id);
  if (!current) {
    throw new DiaryServiceError('not_found', 404);
  }
  if (current.deletedAt !== null && current.version === input.version + 1) {
    return;
  }
  if (current.deletedAt !== null) {
    throw new DiaryServiceError('not_found', 404);
  }
  throw new DiaryServiceError('version_conflict', 409, entryDto(current));
}
