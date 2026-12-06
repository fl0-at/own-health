import { randomUUID } from 'node:crypto';

import {
  API_V1_PATHS,
  BloodPressureEntrySchema,
  TrackerDetailResponseSchema,
  GenericEntrySchema,
  GenericEntryListResponseSchema,
  GenericVersionConflictSchema,
  MutationResultSchema,
  ProblemSchema,
  TrackerListResponseSchema,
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
let trackerId: string;

function dashboardFrom(body: unknown) {
  const detail = TrackerDetailResponseSchema.parse(body);
  if (!('dashboard' in detail)) throw new Error('Expected BP dashboard.');
  return detail.dashboard;
}

beforeAll(async () => {
  owner = await createTestAccount('diary-owner');
  ownerSession = await signInAs(owner);
  otherOwner = await createTestAccount('diary-other');
  otherSession = await signInAs(otherOwner);
  trackerId = await initializeTracker(ownerSession);
});

afterAll(async () => {
  await closeTestDb();
});

async function initializeTracker(session = ownerSession): Promise<string> {
  const response = await request(API_V1_PATHS.trackers, { cookie: session.cookie });
  expect(response.status).toBe(200);
  const tracker = TrackerListResponseSchema.parse(await response.json()).trackers.find(
    (item) => item.builtinKey === 'blood_pressure',
  );
  if (!tracker) throw new Error('BP tracker was not provisioned.');
  return tracker.id;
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
    mutationId: randomUUID(),
    measuredAtLocal: '2026-04-15T12:34:56',
    timeZone: 'Europe/Vienna',
    systolicMmhg: 128,
    diastolicMmhg: 82,
    ...overrides,
  };
}

type Input = ReturnType<typeof entryInput>;

function createEnvelope(input: Input) {
  return {
    mutationId: input.mutationId,
    entityId: input.id,
    operation: 'create',
    baseVersion: null,
    payload: {
      data: {
        kind: 'blood_pressure',
        schemaVersion: 1,
        values: {
          systolicMmhg: input.systolicMmhg,
          diastolicMmhg: input.diastolicMmhg,
          pulseBpm: input.pulseBpm ?? null,
          arm: input.arm ?? null,
          posture: input.posture ?? null,
        },
      },
      measurementTime: { measuredAtLocal: input.measuredAtLocal, timeZone: input.timeZone },
      note: input.note ?? null,
      measurementSessionId: null,
    },
  };
}

function entryUrl(id?: string): string {
  const root = `/api/v1/trackers/${trackerId}/entries`;
  return id ? `${root}/${id}` : root;
}

async function createRequest(input: Input, session = ownerSession): Promise<Response> {
  const tracker = session === ownerSession ? trackerId : await initializeTracker(session);
  return request(`/api/v1/trackers/${tracker}/entries`, {
    method: 'POST',
    cookie: session.cookie,
    origin: origin(),
    json: createEnvelope(input),
  });
}

function toBloodPressure(value: unknown) {
  const entry = GenericEntrySchema.parse(value);
  if (entry.data.kind !== 'blood_pressure') throw new Error('Expected BP entry.');
  return BloodPressureEntrySchema.parse({
    id: entry.id,
    trackerId: entry.trackerId,
    kind: entry.data.kind,
    occurredAt: entry.occurredAt,
    originalTimezone: entry.originalTimezone,
    originalUtcOffsetMinutes: entry.originalUtcOffsetMinutes,
    note: entry.note,
    version: entry.version,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt,
    ...entry.data.values,
  });
}

async function readEntry(id: string, session = ownerSession) {
  const tracker = session === ownerSession ? trackerId : await initializeTracker(session);
  const response = await request(`/api/v1/trackers/${tracker}/entries/${id}`, {
    cookie: session.cookie,
  });
  expect(response.status).toBe(200);
  return toBloodPressure(await response.json());
}

type Values = Pick<
  Input,
  'systolicMmhg' | 'diastolicMmhg' | 'pulseBpm' | 'arm' | 'posture' | 'note'
>;

function updateRequest(
  id: string,
  version: number,
  values: Values,
  options: {
    session?: SignedIn;
    origin?: string;
    measurementTime?: { measuredAtLocal: string; timeZone: string };
  } = {},
) {
  return request(entryUrl(id), {
    method: 'PUT',
    cookie: (options.session ?? ownerSession).cookie,
    origin: options.origin ?? origin(),
    json: {
      mutationId: randomUUID(),
      entityId: id,
      operation: 'update',
      baseVersion: version,
      payload: {
        data: {
          kind: 'blood_pressure',
          schemaVersion: 1,
          values: {
            systolicMmhg: values.systolicMmhg,
            diastolicMmhg: values.diastolicMmhg,
            pulseBpm: values.pulseBpm ?? null,
            arm: values.arm ?? null,
            posture: values.posture ?? null,
          },
        },
        note: values.note ?? null,
        measurementSessionId: null,
        ...(options.measurementTime ? { measurementTime: options.measurementTime } : {}),
      },
    },
  });
}

function deleteRequest(
  id: string,
  version: number,
  mutationId = randomUUID(),
  session = ownerSession,
) {
  return request(entryUrl(id), {
    method: 'DELETE',
    cookie: session.cookie,
    origin: origin(),
    json: { mutationId, entityId: id, operation: 'delete', baseVersion: version, payload: null },
  });
}

async function createEntry(
  input = entryInput(),
  session = ownerSession,
): Promise<ReturnType<typeof BloodPressureEntrySchema.parse>> {
  const response = await createRequest(input, session);
  expect(response.status).toBe(201);
  expect(MutationResultSchema.parse(await response.json()).entryId).toBe(input.id);
  return readEntry(input.id, session);
}

function queryString(params: Record<string, string>): string {
  return new URLSearchParams(params).toString();
}

describe('blood-pressure tracker initialization', () => {
  it('does not expose the legacy BP entry and tracker write routes', async () => {
    const options = { cookie: ownerSession.cookie, origin: origin() };
    const listPost = await request('/api/v1/entries', { ...options, method: 'POST', json: {} });
    expect(listPost.status).toBe(405);
    expect(listPost.headers.get('cache-control')).toBe('private, no-store');
    expect(listPost.headers.get('allow')).toBe('GET, HEAD');
    expect(ProblemSchema.parse(await listPost.json()).code).toBe('invalid_request');
    expect((await request(`/api/v1/entries/${randomUUID()}`, options)).status).toBe(404);
    const legacyTrackerPut = await request('/api/v1/trackers/blood-pressure', {
      ...options,
      method: 'PUT',
    });
    expect(legacyTrackerPut.status).toBe(405);
    expect(legacyTrackerPut.headers.get('cache-control')).toBe('private, no-store');
    expect(legacyTrackerPut.headers.get('allow')).toBe('GET, HEAD, PATCH');
    expect(ProblemSchema.parse(await legacyTrackerPut.json()).code).toBe('invalid_request');
  });

  it('provisions a single tracker server-side before concurrent reads', async () => {
    const trackers = await Promise.all(Array.from({ length: 6 }, () => initializeTracker()));
    expect(new Set(trackers).size).toBe(1);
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
    const first = await createRequest(input);
    expect(first.status).toBe(201);
    const firstResult = MutationResultSchema.parse(await first.json());
    const entry = await readEntry(input.id);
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

    const replay = await createRequest(input);
    expect(replay.status).toBe(201);
    expect(replay.headers.get('idempotent-replayed')).toBe('true');
    expect(MutationResultSchema.parse(await replay.json())).toEqual(firstResult);

    const changed = await createRequest({ ...input, systolicMmhg: 130 });
    expect(changed.status).toBe(409);
    expect(ProblemSchema.parse(await changed.json()).code).toBe('mutation_id_conflict');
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
      `/api/v1/trackers/${trackerId}/dashboard?${queryString({
        fromDate: '2026-03-29',
        throughDate: '2026-03-29',
        timeZone: 'Europe/Vienna',
      })}`,
      { cookie: ownerSession.cookie },
    );
    expect(response.status).toBe(200);
    const dashboard = dashboardFrom(await response.json());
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
      `/api/v1/trackers/${trackerId}/dashboard?${queryString({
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

    const dashboardUrl = `/api/v1/trackers/${trackerId}/dashboard?${queryString({
      fromDate: '2041-01-15',
      throughDate: '2041-01-15',
      timeZone: 'UTC',
    })}`;
    const rawResponse = await request(dashboardUrl, { cookie: ownerSession.cookie });
    const rawDashboard = dashboardFrom(await rawResponse.json());
    expect(rawDashboard.chart.mode).toBe('raw');
    expect(rawDashboard.chart.points).toHaveLength(1000);

    await testDb().entry.createMany({ data: samples(1, 1000) });
    const aggregateResponse = await request(dashboardUrl, { cookie: ownerSession.cookie });
    const aggregateBody: unknown = await aggregateResponse.json();
    expect(aggregateResponse.status, JSON.stringify(aggregateBody)).toBe(200);
    const aggregateDashboard = dashboardFrom(aggregateBody);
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
      const response = await createRequest(entryInput({ systolicMmhg: invalid }));
      expect(response.status).toBe(400);
      expect(ProblemSchema.parse(await response.json()).code).toBe('invalid_request');
    }
  });

  it('rejects ambiguous and nonexistent local clock times', async () => {
    for (const [measuredAtLocal, code] of [
      ['2026-10-25T02:30:00', 'ambiguous_local_time'],
      ['2026-03-29T02:30:00', 'nonexistent_local_time'],
    ] as const) {
      const response = await createRequest(entryInput({ measuredAtLocal }));
      expect(response.status).toBe(400);
      expect(ProblemSchema.parse(await response.json()).code).toBe(code);
    }
  });

  it('enforces owner isolation for reads, updates, deletes and history', async () => {
    const entry = await createEntry();
    const read = await request(entryUrl(entry.id), {
      cookie: otherSession.cookie,
    });
    expect(read.status).toBe(404);
    expect(ProblemSchema.parse(await read.json()).code).toBe('not_found');

    const update = await updateRequest(
      entry.id,
      1,
      { systolicMmhg: 130, diastolicMmhg: 85 },
      { session: otherSession },
    );
    expect(update.status).toBe(404);

    const deletion = await deleteRequest(entry.id, 1, randomUUID(), otherSession);
    expect(deletion.status).toBe(404);

    const history = await request(
      `${API_V1_PATHS.entries}?${queryString({ timeZone: 'UTC', limit: '50' })}`,
      { cookie: otherSession.cookie },
    );
    expect(GenericEntryListResponseSchema.parse(await history.json()).entries).toEqual([]);

    const dashboard = await request(
      `/api/v1/trackers/${await initializeTracker(otherSession)}/dashboard?${queryString({
        fromDate: '2026-04-15',
        throughDate: '2026-04-15',
        timeZone: 'Europe/Vienna',
      })}`,
      { cookie: otherSession.cookie },
    );
    expect(dashboardFrom(await dashboard.json()).summary.readingCount).toBe(0);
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
    } as const;
    const untrusted = await updateRequest(entry.id, entry.version, values, {
      origin: 'https://evil.example',
      measurementTime: { measuredAtLocal: '2026-04-15T11:00:00', timeZone: 'UTC' },
    });
    expect(untrusted.status).toBe(403);
    expect(ProblemSchema.parse(await untrusted.json()).code).toBe('forbidden_origin');

    const update = await updateRequest(entry.id, entry.version, values);
    expect(update.status).toBe(200);
    expect(MutationResultSchema.parse(await update.json()).resultingVersion).toBe(2);
    const updated = await readEntry(entry.id);
    expect(updated).toMatchObject({
      ...values,
      occurredAt: '2026-04-15T10:34:56.123Z',
      originalTimezone: 'Europe/Vienna',
      originalUtcOffsetMinutes: 120,
      version: 2,
    });

    const stale = await updateRequest(entry.id, entry.version, { ...values, systolicMmhg: 110 });
    expect(stale.status).toBe(409);
    const conflict = GenericVersionConflictSchema.parse(await stale.json());
    expect(toBloodPressure(conflict.current)).toEqual(updated);

    const corrected = await updateRequest(entry.id, updated.version, values, {
      measurementTime: { measuredAtLocal: '2026-04-15T10:35:12.345', timeZone: 'UTC' },
    });
    expect(corrected.status).toBe(200);
    expect(MutationResultSchema.parse(await corrected.json()).resultingVersion).toBe(3);
    const correctedEntry = await readEntry(entry.id);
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
      const invalid = await updateRequest(entry.id, correctedEntry.version, values, {
        measurementTime: { measuredAtLocal, timeZone: 'Europe/Vienna' },
      });
      expect(invalid.status).toBe(400);
      expect(ProblemSchema.parse(await invalid.json()).code).toBe(code);
    }

    expect(await readEntry(entry.id)).toEqual(correctedEntry);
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
      const response = await updateRequest(id, 1, { systolicMmhg: 125, diastolicMmhg: 82 });
      expect(response.status).toBe(200);
      expect(await readEntry(id)).toMatchObject({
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
    const update = await updateRequest(entry.id, entry.version, {
      systolicMmhg: 140,
      diastolicMmhg: 90,
    });
    expect(update.status).toBe(200);
    const updated = await readEntry(entry.id);

    const afterEdit = await createRequest(input);
    expect(afterEdit.status).toBe(201);
    expect(afterEdit.headers.get('idempotent-replayed')).toBe('true');
    expect((await readEntry(entry.id)).systolicMmhg).toBe(140);

    const deletion = await deleteRequest(entry.id, updated.version);
    expect(deletion.status).toBe(200);
    const afterDelete = await createRequest(input);
    expect(afterDelete.status).toBe(201);
    expect(afterDelete.headers.get('idempotent-replayed')).toBe('true');
    expect((await request(entryUrl(entry.id), { cookie: ownerSession.cookie })).status).toBe(404);
    const differentMutation = await createRequest({ ...input, mutationId: randomUUID() });
    expect(differentMutation.status).toBe(409);
    expect(ProblemSchema.parse(await differentMutation.json()).code).toBe('entry_id_conflict');
    expect(await testDb().entry.count({ where: { id: entry.id } })).toBe(1);
  });

  it('uses the submitted version in update/delete predicates and excludes deleted entries', async () => {
    const entry = await createEntry();
    const update = await updateRequest(entry.id, entry.version, {
      systolicMmhg: 135,
      diastolicMmhg: 88,
    });
    expect(update.status).toBe(200);
    const updated = await readEntry(entry.id);
    expect(updated.version).toBe(2);
    expect(updated.systolicMmhg).toBe(135);

    const staleUpdate = await updateRequest(entry.id, entry.version, {
      systolicMmhg: 110,
      diastolicMmhg: 70,
    });
    expect(staleUpdate.status).toBe(409);
    const conflict = GenericVersionConflictSchema.parse(await staleUpdate.json());
    expect(conflict.current?.data).toMatchObject({
      kind: 'blood_pressure',
      values: { systolicMmhg: 135 },
    });

    const staleDelete = await deleteRequest(entry.id, entry.version);
    expect(staleDelete.status).toBe(409);

    const mutationId = randomUUID();
    const deletion = await deleteRequest(entry.id, updated.version, mutationId);
    expect(deletion.status).toBe(200);
    const deleteResult = MutationResultSchema.parse(await deletion.json());
    const retry = await deleteRequest(entry.id, updated.version, mutationId);
    expect(retry.status).toBe(200);
    expect(MutationResultSchema.parse(await retry.json())).toEqual(deleteResult);
    expect(retry.headers.get('idempotent-replayed')).toBe('true');

    const read = await request(entryUrl(entry.id), {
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
      const page = GenericEntryListResponseSchema.parse(await response.json());
      collected.push(...page.entries.map((entry) => entry.id));
      cursor = page.nextCursor;
    } while (cursor);

    expect(collected).toHaveLength(5);
    expect(new Set(collected).size).toBe(5);
    expect(collected).toEqual([...ids].sort().reverse());
  });
});
