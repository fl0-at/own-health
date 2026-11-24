import { randomUUID } from 'node:crypto';

import {
  API_V1_PATHS,
  BloodPressureEntrySchema,
  BloodPressureTrackerResponseSchema,
  DashboardResponseSchema,
  EntryListResponseSchema,
  ProblemSchema,
  VersionConflictResponseSchema,
} from '@ownhealth/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  closeTestDb,
  createTestAccount,
  origin,
  request,
  signInAs,
  testDb,
  type SignedIn,
  type TestAccount,
} from '../support/app';

let owner: TestAccount;
let ownerSession: SignedIn;
let otherOwner: TestAccount;
let otherSession: SignedIn;

beforeAll(async () => {
  owner = await createTestAccount('diary-owner');
  ownerSession = await signInAs(owner);
  otherOwner = await createTestAccount('diary-other');
  otherSession = await signInAs(otherOwner);
});

afterAll(async () => {
  await closeTestDb();
});

async function initializeTracker(session = ownerSession): Promise<string> {
  const response = await request(API_V1_PATHS.bloodPressureTracker, {
    method: 'PUT',
    cookie: session.cookie,
    origin: origin(),
  });
  expect(response.status).toBe(200);
  return BloodPressureTrackerResponseSchema.parse(await response.json()).tracker.id;
}

function entryInput(
  overrides: Partial<{
    id: string;
    measuredAtLocal: string;
    timeZone: string;
    systolicMmhg: number;
    diastolicMmhg: number;
    pulseBpm: number | null;
    note: string | null;
    arm: 'left' | 'right' | null;
    posture: 'sitting' | 'standing' | 'lying' | null;
  }> = {},
) {
  return {
    id: randomUUID(),
    measuredAtLocal: '2026-04-15T12:34:56',
    timeZone: 'Europe/Vienna',
    systolicMmhg: 128,
    diastolicMmhg: 82,
    ...overrides,
  };
}

async function createEntry(
  input = entryInput(),
  session = ownerSession,
): Promise<ReturnType<typeof BloodPressureEntrySchema.parse>> {
  const response = await request(API_V1_PATHS.entries, {
    method: 'POST',
    cookie: session.cookie,
    origin: origin(),
    json: input,
  });
  expect(response.status).toBe(201);
  return BloodPressureEntrySchema.parse(await response.json());
}

function queryString(params: Record<string, string>): string {
  return new URLSearchParams(params).toString();
}

describe('blood-pressure tracker initialization', () => {
  it('is an explicit idempotent write and safely handles concurrent requests', async () => {
    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        request(API_V1_PATHS.bloodPressureTracker, {
          method: 'PUT',
          cookie: ownerSession.cookie,
          origin: origin(),
        }),
      ),
    );
    const trackers = await Promise.all(
      responses.map(async (response) => {
        expect(response.status).toBe(200);
        return BloodPressureTrackerResponseSchema.parse(await response.json()).tracker;
      }),
    );
    expect(new Set(trackers.map((tracker) => tracker.id)).size).toBe(1);
    expect(
      await testDb().tracker.count({
        where: { ownerId: owner.id, builtinKey: 'blood_pressure' },
      }),
    ).toBe(1);
  });
});

describe('blood-pressure entries', () => {
  beforeAll(async () => {
    await initializeTracker(ownerSession);
    await initializeTracker(otherSession);
  });

  it('creates a reading, preserves UTC/original-zone metadata, and safely replays its ID', async () => {
    const input = entryInput({
      measuredAtLocal: '2026-04-15T12:34:56.123',
      systolicMmhg: 129,
      diastolicMmhg: 83,
      pulseBpm: 67,
      note: 'After a walk',
      arm: 'left',
      posture: 'sitting',
    });
    const first = await request(API_V1_PATHS.entries, {
      method: 'POST',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: input,
    });
    expect(first.status).toBe(201);
    const entry = BloodPressureEntrySchema.parse(await first.json());
    expect(entry).toMatchObject({
      id: input.id,
      occurredAt: '2026-04-15T10:34:56.123Z',
      originalTimezone: 'Europe/Vienna',
      originalUtcOffsetMinutes: 120,
      systolicMmhg: 129,
      diastolicMmhg: 83,
      pulseBpm: 67,
      note: 'After a walk',
      arm: 'left',
      posture: 'sitting',
      version: 1,
    });

    const replay = await request(API_V1_PATHS.entries, {
      method: 'POST',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: input,
    });
    expect(replay.status).toBe(200);
    expect(BloodPressureEntrySchema.parse(await replay.json())).toEqual(entry);

    const changed = await request(API_V1_PATHS.entries, {
      method: 'POST',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: { ...input, systolicMmhg: 130 },
    });
    expect(changed.status).toBe(409);
    expect(ProblemSchema.parse(await changed.json()).code).toBe('entry_id_conflict');
  });

  it('uses the inclusive browser-local range and returns exact measurement-weighted means', async () => {
    const early = await createEntry(
      entryInput({
        measuredAtLocal: '2026-03-29T00:30:00',
        systolicMmhg: 120,
        diastolicMmhg: 80,
        pulseBpm: 60,
      }),
    );
    const late = await createEntry(
      entryInput({
        measuredAtLocal: '2026-03-29T03:30:00',
        systolicMmhg: 122,
        diastolicMmhg: 82,
        pulseBpm: null,
      }),
    );
    await createEntry(
      entryInput({
        measuredAtLocal: '2026-03-30T00:00:00',
        systolicMmhg: 150,
        diastolicMmhg: 100,
      }),
    );

    const response = await request(
      `${API_V1_PATHS.bloodPressureDashboard}?${queryString({
        fromDate: '2026-03-29',
        throughDate: '2026-03-29',
        timeZone: 'Europe/Vienna',
      })}`,
      { cookie: ownerSession.cookie },
    );
    expect(response.status).toBe(200);
    const dashboard = DashboardResponseSchema.parse(await response.json());
    expect(dashboard).toMatchObject({
      fromDate: '2026-03-29',
      throughDate: '2026-03-29',
      timeZone: 'Europe/Vienna',
      todayIsIncomplete: false,
      summary: {
        readingCount: 2,
        daysWithReadings: 1,
        latest: { id: late.id },
        systolicMean: { sum: '242', sampleCount: 2 },
        diastolicMean: { sum: '162', sampleCount: 2 },
        pulseMean: { sum: '60', sampleCount: 1 },
      },
      chart: { mode: 'raw' },
    });
    expect(dashboard.chart.points.map((point) => point.kind === 'reading' && point.id)).toEqual([
      early.id,
      late.id,
    ]);

    const oversized = await request(
      `${API_V1_PATHS.bloodPressureDashboard}?${queryString({
        fromDate: '2026-01-01',
        throughDate: '2027-01-01',
        timeZone: 'UTC',
      })}`,
      { cookie: ownerSession.cookie },
    );
    expect(oversized.status).toBe(400);
    expect(ProblemSchema.parse(await oversized.json()).code).toBe('date_range_too_large');
  });

  it('switches from at most 1,000 raw points to explicitly typed daily means', async () => {
    const tracker = await testDb().tracker.findUnique({
      where: { ownerId_builtinKey: { ownerId: owner.id, builtinKey: 'blood_pressure' } },
    });
    expect(tracker).not.toBeNull();
    if (!tracker) {
      throw new Error('The BP tracker was not initialized in test setup.');
    }
    const sampleTime = new Date('2041-01-15T12:00:00.000Z');
    const samples = (count: number, offset = 0) =>
      Array.from({ length: count }, (_, index) => ({
        id: randomUUID(),
        ownerId: owner.id,
        trackerId: tracker.id,
        kind: 'blood_pressure' as const,
        occurredAt: sampleTime,
        originalTimezone: 'UTC',
        originalUtcOffsetMinutes: 0,
        systolicMmhg: (index + offset) % 2 === 0 ? 120 : 121,
        diastolicMmhg: 80,
        pulseBpm: null,
      }));
    await testDb().entry.createMany({ data: samples(1000) });

    const dashboardUrl = `${API_V1_PATHS.bloodPressureDashboard}?${queryString({
      fromDate: '2041-01-15',
      throughDate: '2041-01-15',
      timeZone: 'UTC',
    })}`;
    const rawResponse = await request(dashboardUrl, { cookie: ownerSession.cookie });
    const rawDashboard = DashboardResponseSchema.parse(await rawResponse.json());
    expect(rawDashboard.chart.mode).toBe('raw');
    expect(rawDashboard.chart.points).toHaveLength(1000);

    await testDb().entry.createMany({ data: samples(1, 1000) });
    const aggregateResponse = await request(dashboardUrl, { cookie: ownerSession.cookie });
    const aggregateBody: unknown = await aggregateResponse.json();
    expect(aggregateResponse.status, JSON.stringify(aggregateBody)).toBe(200);
    const aggregateDashboard = DashboardResponseSchema.parse(aggregateBody);
    expect(aggregateDashboard.chart.mode).toBe('daily_average');
    expect(aggregateDashboard.summary.readingCount).toBe(1001);
    expect(aggregateDashboard.summary.systolicMean).toEqual({
      sum: '120620',
      sampleCount: 1001,
    });
    expect(aggregateDashboard.chart.points).toHaveLength(1);
    expect(aggregateDashboard.chart.points[0]).toMatchObject({
      kind: 'daily_average',
      localDate: '2041-01-15',
      systolicMean: { sum: '120620', sampleCount: 1001 },
      diastolicMean: { sum: '80080', sampleCount: 1001 },
      pulseMean: null,
    });
  });

  it('accepts absent optional fields and rejects invalid values without changing them', async () => {
    const entry = await createEntry(entryInput({ systolicMmhg: 120, diastolicMmhg: 80 }));
    expect(entry).toMatchObject({
      pulseBpm: null,
      note: null,
      arm: null,
      posture: null,
    });

    for (const invalid of [0, 1000, 1.5, Number.NaN]) {
      const response = await request(API_V1_PATHS.entries, {
        method: 'POST',
        cookie: ownerSession.cookie,
        origin: origin(),
        json: entryInput({ systolicMmhg: invalid }),
      });
      expect(response.status).toBe(400);
      expect(ProblemSchema.parse(await response.json()).code).toBe('invalid_request');
    }
  });

  it('rejects ambiguous and nonexistent local clock times', async () => {
    for (const [measuredAtLocal, code] of [
      ['2026-10-25T02:30:00', 'ambiguous_local_time'],
      ['2026-03-29T02:30:00', 'nonexistent_local_time'],
    ] as const) {
      const response = await request(API_V1_PATHS.entries, {
        method: 'POST',
        cookie: ownerSession.cookie,
        origin: origin(),
        json: entryInput({ measuredAtLocal }),
      });
      expect(response.status).toBe(400);
      expect(ProblemSchema.parse(await response.json()).code).toBe(code);
    }
  });

  it('enforces owner isolation for reads, updates, deletes and history', async () => {
    const entry = await createEntry();
    const read = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      cookie: otherSession.cookie,
    });
    expect(read.status).toBe(404);
    expect(ProblemSchema.parse(await read.json()).code).toBe('not_found');

    const update = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'PUT',
      cookie: otherSession.cookie,
      origin: origin(),
      json: {
        systolicMmhg: 130,
        diastolicMmhg: 85,
        version: 1,
      },
    });
    expect(update.status).toBe(404);

    const deletion = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'DELETE',
      cookie: otherSession.cookie,
      origin: origin(),
      json: { version: 1 },
    });
    expect(deletion.status).toBe(404);

    const history = await request(
      `${API_V1_PATHS.entries}?${queryString({ timeZone: 'UTC', limit: '50' })}`,
      { cookie: otherSession.cookie },
    );
    expect(EntryListResponseSchema.parse(await history.json()).entries).toEqual([]);

    const dashboard = await request(
      `${API_V1_PATHS.bloodPressureDashboard}?${queryString({
        fromDate: '2026-04-15',
        throughDate: '2026-04-15',
        timeZone: 'Europe/Vienna',
      })}`,
      { cookie: otherSession.cookie },
    );
    expect(DashboardResponseSchema.parse(await dashboard.json()).summary.readingCount).toBe(0);
  });

  it('preserves provenance for value updates and resolves explicit time corrections', async () => {
    const entry = await createEntry(
      entryInput({
        measuredAtLocal: '2026-04-15T12:34:56.123',
        pulseBpm: 64,
        note: 'Original',
      }),
    );
    const values = {
      systolicMmhg: 135,
      diastolicMmhg: 88,
      pulseBpm: 69,
      note: 'Updated',
      arm: 'right',
      posture: 'standing',
    };
    const untrusted = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'PUT',
      cookie: ownerSession.cookie,
      origin: 'https://evil.example',
      json: {
        ...values,
        version: entry.version,
        measurementTime: { measuredAtLocal: '2026-04-15T11:00:00', timeZone: 'UTC' },
      },
    });
    expect(untrusted.status).toBe(403);
    expect(ProblemSchema.parse(await untrusted.json()).code).toBe('forbidden_origin');

    const update = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'PUT',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: { ...values, version: entry.version },
    });
    expect(update.status).toBe(200);
    const updated = BloodPressureEntrySchema.parse(await update.json());
    expect(updated).toMatchObject({
      ...values,
      occurredAt: '2026-04-15T10:34:56.123Z',
      originalTimezone: 'Europe/Vienna',
      originalUtcOffsetMinutes: 120,
      version: 2,
    });

    const stale = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'PUT',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: { ...values, systolicMmhg: 110, version: entry.version },
    });
    expect(stale.status).toBe(409);
    expect(VersionConflictResponseSchema.parse(await stale.json()).current).toEqual(updated);

    const corrected = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'PUT',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: {
        ...values,
        version: updated.version,
        measurementTime: { measuredAtLocal: '2026-04-15T10:35:12.345', timeZone: 'UTC' },
      },
    });
    expect(corrected.status).toBe(200);
    const correctedEntry = BloodPressureEntrySchema.parse(await corrected.json());
    expect(correctedEntry).toMatchObject({
      occurredAt: '2026-04-15T10:35:12.345Z',
      originalTimezone: 'UTC',
      originalUtcOffsetMinutes: 0,
      version: 3,
    });

    for (const [measuredAtLocal, code] of [
      ['2026-10-25T02:30:00', 'ambiguous_local_time'],
      ['2026-03-29T02:30:00', 'nonexistent_local_time'],
    ] as const) {
      const invalid = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
        method: 'PUT',
        cookie: ownerSession.cookie,
        origin: origin(),
        json: {
          ...values,
          version: correctedEntry.version,
          measurementTime: { measuredAtLocal, timeZone: 'Europe/Vienna' },
        },
      });
      expect(invalid.status).toBe(400);
      expect(ProblemSchema.parse(await invalid.json()).code).toBe(code);
    }

    const read = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      cookie: ownerSession.cookie,
    });
    expect(BloodPressureEntrySchema.parse(await read.json())).toEqual(correctedEntry);
  });

  it('updates both occurrences of a repeated local hour without resolving them again', async () => {
    const trackerId = await initializeTracker();
    for (const [occurredAt, originalUtcOffsetMinutes] of [
      ['2026-10-25T00:30:00.000Z', 120],
      ['2026-10-25T01:30:00.000Z', 60],
    ] as const) {
      const id = randomUUID();
      await testDb().entry.create({
        data: {
          id,
          ownerId: owner.id,
          trackerId,
          kind: 'blood_pressure',
          occurredAt: new Date(occurredAt),
          originalTimezone: 'Europe/Vienna',
          originalUtcOffsetMinutes,
          systolicMmhg: 120,
          diastolicMmhg: 80,
        },
      });
      const response = await request(`${API_V1_PATHS.entries}/${id}`, {
        method: 'PUT',
        cookie: ownerSession.cookie,
        origin: origin(),
        json: { systolicMmhg: 125, diastolicMmhg: 82, version: 1 },
      });
      expect(response.status).toBe(200);
      expect(BloodPressureEntrySchema.parse(await response.json())).toMatchObject({
        occurredAt,
        originalTimezone: 'Europe/Vienna',
        originalUtcOffsetMinutes,
        systolicMmhg: 125,
        version: 2,
      });
    }
  });

  it('does not recreate a retried entry after it was edited or deleted', async () => {
    const input = entryInput();
    const entry = await createEntry(input);
    const update = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'PUT',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: { systolicMmhg: 140, diastolicMmhg: 90, version: entry.version },
    });
    expect(update.status).toBe(200);
    const updated = BloodPressureEntrySchema.parse(await update.json());

    const retry = async () =>
      request(API_V1_PATHS.entries, {
        method: 'POST',
        cookie: ownerSession.cookie,
        origin: origin(),
        json: input,
      });
    const afterEdit = await retry();
    expect(afterEdit.status).toBe(409);
    expect(ProblemSchema.parse(await afterEdit.json()).code).toBe('entry_id_conflict');

    const deletion = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'DELETE',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: { version: updated.version },
    });
    expect(deletion.status).toBe(204);
    const afterDelete = await retry();
    expect(afterDelete.status).toBe(409);
    expect(ProblemSchema.parse(await afterDelete.json()).code).toBe('entry_id_conflict');
    expect(await testDb().entry.count({ where: { id: entry.id } })).toBe(1);
  });

  it('uses the submitted version in update/delete predicates and excludes deleted entries', async () => {
    const entry = await createEntry();
    const update = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'PUT',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: {
        systolicMmhg: 135,
        diastolicMmhg: 88,
        version: entry.version,
      },
    });
    expect(update.status).toBe(200);
    const updated = BloodPressureEntrySchema.parse(await update.json());
    expect(updated.version).toBe(2);
    expect(updated.systolicMmhg).toBe(135);

    const staleUpdate = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'PUT',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: {
        systolicMmhg: 110,
        diastolicMmhg: 70,
        version: entry.version,
      },
    });
    expect(staleUpdate.status).toBe(409);
    const conflict = VersionConflictResponseSchema.parse(await staleUpdate.json());
    expect(conflict.current.systolicMmhg).toBe(135);

    const staleDelete = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'DELETE',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: { version: entry.version },
    });
    expect(staleDelete.status).toBe(409);

    const deletion = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'DELETE',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: { version: updated.version },
    });
    expect(deletion.status).toBe(204);

    const retry = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      method: 'DELETE',
      cookie: ownerSession.cookie,
      origin: origin(),
      json: { version: updated.version },
    });
    expect(retry.status).toBe(204);

    const read = await request(`${API_V1_PATHS.entries}/${entry.id}`, {
      cookie: ownerSession.cookie,
    });
    expect(read.status).toBe(404);
  });

  it('pages equal measurement timestamps without omissions or duplicates', async () => {
    const occurred = '2026-05-01T10:00:00';
    const ids: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const entry = await createEntry(
        entryInput({ measuredAtLocal: occurred, timeZone: 'UTC', systolicMmhg: 120 + index }),
      );
      ids.push(entry.id);
    }

    const collected: string[] = [];
    let cursor: string | null = null;
    do {
      const query: Record<string, string> = {
        timeZone: 'UTC',
        fromDate: '2026-05-01',
        throughDate: '2026-05-01',
        limit: '2',
      };
      if (cursor) {
        query['cursor'] = cursor;
      }
      const response = await request(`${API_V1_PATHS.entries}?${queryString(query)}`, {
        cookie: ownerSession.cookie,
      });
      const page = EntryListResponseSchema.parse(await response.json());
      collected.push(...page.entries.map((entry) => entry.id));
      cursor = page.nextCursor;
    } while (cursor);

    expect(collected).toHaveLength(5);
    expect(new Set(collected).size).toBe(5);
    expect(collected).toEqual([...ids].sort().reverse());
  });
});
