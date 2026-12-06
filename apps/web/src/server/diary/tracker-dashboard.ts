import 'server-only';

import {
  TrackerOverviewResponseSchema,
  TrackerDetailResponseSchema,
  type DashboardQuery,
  type GenericTracker,
} from '@ownhealth/contracts';
import { Prisma, type PrismaClient } from '@ownhealth/database';
import {
  aggregateTrackerValues,
  fillTrackerDays,
  getLocalDateRange,
  LocalTimeError,
  TRACKER_RAW_POINT_LIMIT,
  toLocalDate,
  summarizeTrackerStatistics,
  type TrackerSummary,
} from '@ownhealth/domain';

import { getBloodPressureDashboard } from './blood-pressure';
import { genericEntryDto, trackerDto } from './entries';
import { DiaryServiceError } from './errors';

interface AggregateRow {
  trackerId: string;
  localDate: string;
  count: string;
  total: string | null;
  minimum: string | null;
  maximum: string | null;
  systolic: string | null;
  diastolic: string | null;
  pulse: string | null;
  pulseCount: string;
}

function rangeFor(query: DashboardQuery) {
  try {
    return getLocalDateRange(query.fromDate, query.throughDate, query.timeZone);
  } catch (error) {
    if (error instanceof LocalTimeError) {
      throw new DiaryServiceError(
        error.code === 'invalid_time_zone' ? error.code : 'invalid_request',
        400,
      );
    }
    if (error instanceof RangeError && error.message === 'date_range_too_large') {
      throw new DiaryServiceError('date_range_too_large', 400);
    }
    throw error;
  }
}

function countFor(raw: string): number {
  const count = Number(raw);
  if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Unsafe database count.');
  return count;
}

function decimal(raw: string | null): string | null {
  if (raw === null) return null;
  return raw.includes('.') ? raw.replace(/0+$/, '').replace(/\.$/, '') : raw;
}

async function summaries(
  tx: Prisma.TransactionClient,
  ownerId: string,
  trackers: readonly GenericTracker[],
  query: DashboardQuery,
  daily: boolean,
): Promise<{ trackerId: string; localDate: string; summary: TrackerSummary }[]> {
  if (!trackers.length) return [];
  const byId = new Map(trackers.map((tracker) => [tracker.id, tracker]));
  const trackerIds = Prisma.join(trackers.map((tracker) => Prisma.sql`${tracker.id}::uuid`));
  const range = rangeFor(query);
  const start = new Date(range.startInclusive);
  const end = new Date(range.endExclusive);
  const day = daily
    ? Prisma.sql`(e.occurred_at AT TIME ZONE ${query.timeZone})::date::text`
    : Prisma.sql`'all'::text`;
  const rows = await tx.$queryRaw<AggregateRow[]>(Prisma.sql`
    SELECT e.tracker_id AS "trackerId", ${day} AS "localDate", COUNT(*)::text AS count,
      SUM(COALESCE(e.numeric_value, e.count_value, e.duration_seconds))::text AS total,
      MIN(e.numeric_value)::text AS minimum, MAX(e.numeric_value)::text AS maximum,
      SUM(e.systolic_mmhg)::text AS systolic, SUM(e.diastolic_mmhg)::text AS diastolic,
      SUM(e.pulse_bpm)::text AS pulse, COUNT(e.pulse_bpm)::text AS "pulseCount"
    FROM entries e
    WHERE e.owner_id = ${ownerId}::uuid AND e.tracker_id IN (${trackerIds})
      AND e.deleted_at IS NULL
      AND e.occurred_at >= ${start} AND e.occurred_at < ${end}
    GROUP BY 1, 2 ORDER BY 1, 2
  `);
  const latestRows = trackers.some(
    (tracker) => tracker.kind === 'numeric' || tracker.kind === 'blood_pressure',
  )
    ? await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT DISTINCT ON ("trackerId", "localDate") e.tracker_id AS "trackerId", ${day} AS "localDate", e.id
      FROM entries e
      WHERE e.owner_id = ${ownerId}::uuid AND e.tracker_id IN (${trackerIds})
        AND e.kind IN ('numeric', 'blood_pressure') AND e.deleted_at IS NULL
        AND e.occurred_at >= ${start} AND e.occurred_at < ${end}
      ORDER BY "trackerId", "localDate", e.occurred_at DESC, e.id DESC
    `)
    : [];
  const latest = new Map<string, ReturnType<typeof genericEntryDto>['data']>();
  const entries = latestRows.length
    ? await tx.entry.findMany({
        where: {
          id: { in: latestRows.map((row) => row.id) },
          ownerId,
          trackerId: { in: trackers.map((tracker) => tracker.id) },
          deletedAt: null,
        },
      })
    : [];
  for (const row of entries) {
    const dto = genericEntryDto(row);
    const key = daily ? toLocalDate(dto.occurredAt, query.timeZone) : 'all';
    latest.set(`${row.trackerId}/${key}`, dto.data);
  }
  return rows.map((row) => {
    const count = countFor(row.count);
    const tracker = byId.get(row.trackerId);
    if (!tracker) throw new Error('Aggregate returned an unselected tracker.');
    if (
      count > 0 &&
      (tracker.kind === 'blood_pressure'
        ? row.systolic === null ||
          row.diastolic === null ||
          (countFor(row.pulseCount) > 0 && row.pulse === null)
        : row.total === null ||
          (tracker.kind === 'numeric' && (row.minimum === null || row.maximum === null)))
    ) {
      throw new Error('Stored observations are missing from their aggregate.');
    }
    const summary = summarizeTrackerStatistics(tracker.kind, {
      count,
      latest: latest.get(`${row.trackerId}/${row.localDate}`) ?? null,
      total: decimal(row.total) ?? '0',
      minimum: decimal(row.minimum),
      maximum: decimal(row.maximum),
      systolicSum: row.systolic ?? '0',
      diastolicSum: row.diastolic ?? '0',
      pulseSum: row.pulse ?? '0',
      pulseCount: countFor(row.pulseCount),
    });
    return { trackerId: row.trackerId, localDate: row.localDate, summary };
  });
}

async function summaryFor(
  tx: Prisma.TransactionClient,
  ownerId: string,
  tracker: GenericTracker,
  query: DashboardQuery,
) {
  return (
    (await summaries(tx, ownerId, [tracker], query, false))[0]?.summary ??
    aggregateTrackerValues(tracker.kind, [])
  );
}

export async function getTrackerOverview(db: PrismaClient, ownerId: string, query: DashboardQuery) {
  rangeFor(query);
  return db.$transaction(
    async (tx) => {
      const rows = await tx.tracker.findMany({
        where: { ownerId, archivedAt: null },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
      rows.sort((a, b) => Number(b.builtinKey !== null) - Number(a.builtinKey !== null));
      const directory = rows.map(trackerDto);
      const summariesById = new Map(
        (await summaries(tx, ownerId, directory, query, false)).map((row) => [
          row.trackerId,
          row.summary,
        ]),
      );
      const trackers = directory.map((tracker) => ({
        tracker,
        summary: summariesById.get(tracker.id) ?? aggregateTrackerValues(tracker.kind, []),
      }));
      return TrackerOverviewResponseSchema.parse({ ...query, trackers });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}

export async function getTrackerDetail(
  db: PrismaClient,
  ownerId: string,
  trackerId: string,
  query: DashboardQuery,
) {
  const range = rangeFor(query);
  return db.$transaction(
    async (tx) => {
      const row = await tx.tracker.findFirst({ where: { id: trackerId, ownerId } });
      if (!row) throw new DiaryServiceError('not_found', 404);
      const tracker = trackerDto(row);
      if (tracker.kind === 'blood_pressure') {
        return TrackerDetailResponseSchema.parse({
          ...query,
          tracker,
          dashboard: await getBloodPressureDashboard(db, ownerId, query, tx, trackerId),
        });
      }
      const summary = await summaryFor(tx, ownerId, tracker, query);
      const chart =
        tracker.kind === 'numeric' && summary.count <= TRACKER_RAW_POINT_LIMIT
          ? {
              mode: 'raw',
              points: (
                await tx.entry.findMany({
                  where: {
                    ownerId,
                    trackerId,
                    kind: tracker.kind,
                    deletedAt: null,
                    occurredAt: {
                      gte: new Date(range.startInclusive),
                      lt: new Date(range.endExclusive),
                    },
                  },
                  orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
                })
              ).map((row) => {
                const entry = genericEntryDto(row);
                return { id: entry.id, occurredAt: entry.occurredAt, data: entry.data };
              }),
            }
          : {
              mode: 'daily',
              points: fillTrackerDays(
                query.fromDate,
                query.throughDate,
                await summaries(tx, ownerId, [tracker], query, true),
              ),
            };
      return TrackerDetailResponseSchema.parse({ ...query, tracker, summary, chart });
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
  );
}
