import 'server-only';

import type { BloodPressureEntry, DashboardQuery, DashboardResponse } from '@ownhealth/contracts';
import {
  getLocalDateRange,
  getPresetDateRange,
  LocalTimeError,
  isSupportedTimeZone,
} from '@ownhealth/domain';
import { Prisma, type PrismaClient } from '@ownhealth/database';

import { DiaryServiceError } from './errors';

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

function entryDto(row: EntryRow): BloodPressureEntry {
  if (
    row.kind !== 'blood_pressure' ||
    row.occurredAt === null ||
    row.originalTimezone === null ||
    row.originalUtcOffsetMinutes === null ||
    row.systolicMmhg === null ||
    row.diastolicMmhg === null
  ) {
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
  snapshot?: Prisma.TransactionClient,
  trackerId?: string,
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

  const read = async (tx: Prisma.TransactionClient): Promise<DashboardResponse> => {
    const tracker = trackerId
      ? await tx.tracker.findFirst({ where: { id: trackerId, ownerId, kind: 'blood_pressure' } })
      : await findActiveBloodPressureTracker(tx, ownerId);
    if (!tracker) throw new DiaryServiceError('not_found', 404);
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
  };
  return snapshot
    ? read(snapshot)
    : db.$transaction(read, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
