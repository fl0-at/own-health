import { randomUUID } from 'node:crypto';
import rawParity from '../support/bp-parity-raw.json';
import dailyParity from '../support/bp-parity-daily.json';
import {
  API_V1_PATHS,
  DashboardResponseSchema,
  TrackerDetailResponseSchema,
  TrackerOverviewResponseSchema,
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
let session: SignedIn;
let other: SignedIn;
let bpId: string;
const ids = { numeric: randomUUID(), count: randomUUID(), duration: randomUUID() };
const query = '?fromDate=2026-10-25&throughDate=2026-10-26&timeZone=Europe%2FVienna';

beforeAll(async () => {
  owner = await createTestAccount('aggregates');
  session = await signInAs(owner);
  other = await signInAs(await createTestAccount('aggregates-other'));
  const directory = TrackerListResponseSchema.parse(
    await (await request(API_V1_PATHS.trackers, { cookie: session.cookie })).json(),
  );
  bpId = directory.trackers[0]!.id;
  for (const kind of ['numeric', 'count', 'duration'] as const) {
    const response = await request(API_V1_PATHS.trackers, {
      method: 'POST',
      cookie: session.cookie,
      origin: origin(),
      json: {
        mutationId: randomUUID(),
        entityId: ids[kind],
        operation: 'create',
        baseVersion: null,
        payload: {
          kind,
          name: `Synthetic ${kind}`,
          unit: kind === 'numeric' ? 'units' : null,
          displayPrecision: 2,
          configSchemaVersion: 1,
        },
      },
    });
    expect(response.status).toBe(201);
    for (const [index, value] of (kind === 'numeric'
      ? ['-0.000001', '999999999999.999999', '0.25']
      : [0, 2147483647, 2147483647]
    ).entries()) {
      const response = await request(`/api/v1/trackers/${ids[kind]}/entries`, {
        method: 'POST',
        cookie: session.cookie,
        origin: origin(),
        json: {
          mutationId: randomUUID(),
          entityId: randomUUID(),
          operation: 'create',
          baseVersion: null,
          payload: {
            data: {
              kind,
              schemaVersion: 1,
              values:
                kind === 'numeric'
                  ? { value }
                  : kind === 'count'
                    ? { count: value }
                    : { seconds: value },
            },
            measurementTime: {
              measuredAtLocal: `2026-10-25T0${index + 3}:00:00`,
              timeZone: 'Europe/Vienna',
            },
          },
        },
      });
      expect(response.status).toBe(201);
    }
  }
});
afterAll(closeTestDb);

describe('tracker aggregation HTTP', () => {
  it('uses bounded raw numeric points then exact daily points at 1001, including ties and observed zero', async () => {
    const id = randomUUID();
    await testDb().tracker.create({
      data: {
        id,
        ownerId: owner.id,
        kind: 'numeric',
        name: 'Synthetic point limit',
        unit: 'units',
      },
    });
    const values = Array.from({ length: 1001 }, (_, index) => ({
      id: randomUUID(),
      ownerId: owner.id,
      trackerId: id,
      kind: 'numeric' as const,
      occurredAt: new Date('2026-10-25T01:30:00Z'),
      originalTimezone: 'Europe/Vienna',
      originalUtcOffsetMinutes: 60,
      numericValue: index ? '-0.000001' : '999999999999.999999',
    }));
    await testDb().entry.createMany({ data: values.slice(0, 1000) });
    const read = async () =>
      TrackerDetailResponseSchema.parse(
        await (
          await request(`/api/v1/trackers/${id}/dashboard${query}`, { cookie: session.cookie })
        ).json(),
      );
    const raw = await read();
    expect(raw).toMatchObject({ chart: { mode: 'raw' }, summary: { count: 1000 } });
    if (!('chart' in raw)) throw new Error('Expected numeric chart.');
    expect(raw.chart.points).toHaveLength(1000);
    await testDb().entry.create({ data: values[1000]! });
    const daily = await read();
    expect(daily).toMatchObject({
      summary: { count: 1001, mean: { sum: '999999999999.998999', sampleCount: 1001 } },
      chart: {
        mode: 'daily',
        points: [
          { observed: true, sampleCount: 1001 },
          { observed: false, sampleCount: 0, summary: null },
        ],
      },
    });
    const expectedLatest = values
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .at(-1)!;
    expect(daily).toMatchObject({
      summary: { latest: { values: { value: expectedLatest.numericValue } } },
    });
    const countId = randomUUID();
    await testDb().tracker.create({
      data: { id: countId, ownerId: owner.id, kind: 'count', name: 'Synthetic zero' },
    });
    await testDb().entry.create({
      data: {
        id: randomUUID(),
        ownerId: owner.id,
        trackerId: countId,
        kind: 'count',
        occurredAt: new Date('2026-10-25T01:30:00Z'),
        originalTimezone: 'Europe/Vienna',
        originalUtcOffsetMinutes: 60,
        countValue: 0,
      },
    });
    const zero = TrackerDetailResponseSchema.parse(
      await (
        await request(`/api/v1/trackers/${countId}/dashboard${query}`, { cookie: session.cookie })
      ).json(),
    );
    expect(zero).toMatchObject({
      chart: {
        points: [
          { observed: true, sampleCount: 1, summary: { total: '0' } },
          { observed: false, sampleCount: 0, summary: null },
        ],
      },
    });
    await testDb().tracker.updateMany({
      where: { ownerId: owner.id, id: { in: [id, countId] } },
      data: { archivedAt: new Date() },
    });
  });

  it('keeps overview and detail consistent while atomic cross-tracker writes race reads', async () => {
    const pair: string[] = [randomUUID(), randomUUID()];
    await testDb().tracker.createMany({
      data: pair.map((id, index) => ({
        id,
        ownerId: owner.id,
        kind: 'numeric' as const,
        name: `Synthetic snapshot ${index}`,
        unit: 'units',
      })),
    });
    const entryIds = [randomUUID(), randomUUID()];
    await testDb().entry.createMany({
      data: pair.map((trackerId, index) => ({
        id: entryIds[index]!,
        ownerId: owner.id,
        trackerId,
        kind: 'numeric' as const,
        numericValue: '0',
        occurredAt: new Date('2026-10-25T01:30:00Z'),
        originalTimezone: 'UTC',
        originalUtcOffsetMinutes: 0,
      })),
    });
    const writer = (async () => {
      for (let value = 1; value <= 20; value++) {
        await testDb().$transaction(async (tx) => {
          for (const id of entryIds)
            await tx.entry.updateMany({
              where: { id, ownerId: owner.id },
              data: { numericValue: String(value) },
            });
        });
      }
    })();
    try {
      for (let index = 0; index < 10; index++) {
        const overview = TrackerOverviewResponseSchema.parse(
          await (
            await request(API_V1_PATHS.trackerOverview + query, { cookie: session.cookie })
          ).json(),
        );
        const summaries = overview.trackers
          .filter((card) => pair.includes(card.tracker.id))
          .map((card) => card.summary);
        expect(summaries[0]).toEqual(summaries[1]);
        const detail = TrackerDetailResponseSchema.parse(
          await (
            await request(`/api/v1/trackers/${pair[0]}/dashboard${query}`, {
              cookie: session.cookie,
            })
          ).json(),
        );
        if (
          !('summary' in detail) ||
          detail.summary.kind !== 'numeric' ||
          detail.chart.mode !== 'raw'
        )
          throw new Error('Expected raw numeric detail.');
        expect(detail.summary.mean?.sum).toBe(detail.chart.points[0]!.data.values.value);
        expect(detail.summary.latest?.values.value).toBe(detail.chart.points[0]!.data.values.value);
      }
    } finally {
      await writer;
    }
    await testDb().tracker.updateMany({
      where: { ownerId: owner.id, id: { in: pair } },
      data: { archivedAt: new Date() },
    });
  });
  it('returns exact numeric means/extrema and integer totals, with observed and missing samples', async () => {
    for (const kind of ['numeric', 'count', 'duration'] as const) {
      const response = await request(`/api/v1/trackers/${ids[kind]}/dashboard${query}`, {
        cookie: session.cookie,
      });
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
      const detail = TrackerDetailResponseSchema.parse(await response.json());
      if (!('summary' in detail)) throw new Error('Expected scalar detail.');
      if (kind === 'numeric') {
        expect(detail.summary).toMatchObject({
          count: 3,
          mean: { sum: '1000000000000.249998', sampleCount: 3 },
          minimum: '-0.000001',
          maximum: '999999999999.999999',
          latest: { values: { value: '0.25' } },
        });
        expect(detail.chart.mode).toBe('raw');
        expect(detail.chart.points).toHaveLength(3);
      } else {
        expect(detail.summary).toEqual({ kind, count: 3, total: '4294967294' });
        expect(detail.chart).toMatchObject({
          mode: 'daily',
          points: [
            { observed: true, sampleCount: 3, summary: { total: '4294967294' } },
            { observed: false, sampleCount: 0, summary: null },
          ],
        });
      }
    }
    const overview = TrackerOverviewResponseSchema.parse(
      await (
        await request(API_V1_PATHS.trackerOverview + query, { cookie: session.cookie })
      ).json(),
    );
    expect(overview.trackers.map((card) => card.tracker.id)).toEqual([bpId, ...Object.values(ids)]);
    expect(JSON.stringify(overview)).not.toContain('"chart"');
  });

  it('preserves the captured legacy BP raw and daily parity outputs', async () => {
    for (const size of [2, 1001]) {
      const fixture = DashboardResponseSchema.parse(size === 2 ? rawParity : dailyParity);
      if (!fixture.summary.latest) throw new Error('Parity fixture requires latest.');
      await testDb().entry.deleteMany({ where: { ownerId: owner.id, trackerId: bpId } });
      await testDb().entry.createMany({
        data: Array.from({ length: size }, (_, index) => ({
          id:
            size === 2 && fixture.chart.points[index]?.kind === 'reading'
              ? fixture.chart.points[index].id
              : index === 1
                ? fixture.summary.latest!.id
                : `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
          ownerId: owner.id,
          trackerId: bpId,
          kind: 'blood_pressure' as const,
          occurredAt: new Date(index % 2 ? '2026-10-25T01:30:00Z' : '2026-10-25T00:30:00Z'),
          originalTimezone: 'Europe/Vienna',
          originalUtcOffsetMinutes: index % 2 ? 60 : 120,
          systolicMmhg: 120 + (index % 2),
          diastolicMmhg: 80,
          pulseBpm: index % 2 ? 60 : null,
          createdAt: new Date(fixture.summary.latest!.createdAt),
          updatedAt: new Date(fixture.summary.latest!.updatedAt),
        })),
      });
      const detail = TrackerDetailResponseSchema.parse(
        await (
          await request(`/api/v1/trackers/${bpId}/dashboard${query}`, { cookie: session.cookie })
        ).json(),
      );
      if (!('dashboard' in detail)) throw new Error('Expected BP detail.');
      expect(detail.dashboard).toEqual({
        ...fixture,
        summary: { ...fixture.summary, latest: { ...fixture.summary.latest, trackerId: bpId } },
      });
      const overview = TrackerOverviewResponseSchema.parse(
        await (
          await request(API_V1_PATHS.trackerOverview + query, { cookie: session.cookie })
        ).json(),
      );
      expect(overview.trackers[0]!.summary).toMatchObject({
        count: fixture.summary.readingCount,
        systolicMean: fixture.summary.systolicMean,
        diastolicMean: fixture.summary.diastolicMean,
        pulseMean: fixture.summary.pulseMean,
      });
    }
    expect(
      (await request('/api/v1/dashboard/blood-pressure' + query, { cookie: session.cookie }))
        .status,
    ).toBe(404);
  });

  it('enforces ownership, validation, archive exclusion, empty ranges and method/cache policy', async () => {
    for (const path of [
      API_V1_PATHS.trackerOverview + query,
      `/api/v1/trackers/${ids.numeric}/dashboard${query}`,
    ]) {
      expect((await request(path)).status).toBe(401);
      const invalid = await request(path.replace('Europe%2FVienna', 'Invalid'), {
        cookie: session.cookie,
      });
      expect(invalid.status).toBe(400);
      const method = await request(path, { method: 'POST', cookie: session.cookie });
      expect(method.status).toBe(405);
      expect(method.headers.get('allow')).toBe('GET, HEAD');
      expect(method.headers.get('cache-control')).toBe('private, no-store');
    }
    expect(
      (await request(`/api/v1/trackers/${ids.numeric}/dashboard${query}`, { cookie: other.cookie }))
        .status,
    ).toBe(404);
    const ownPage = await request(`/trackers/${ids.numeric}`, { cookie: session.cookie });
    expect(ownPage.headers.get('cache-control')).toContain('no-store');
    expect(await ownPage.text()).toContain('Synthetic numeric');
    const otherPage = await request(`/trackers/${ids.numeric}`, { cookie: other.cookie });
    const otherHtml = await otherPage.text();
    expect(otherHtml).toContain('Page not found');
    expect(otherHtml).not.toContain('Synthetic numeric');
    expect(
      (await request(`/api/v1/trackers/not-a-uuid/dashboard${query}`, { cookie: session.cookie }))
        .status,
    ).toBe(400);
    await testDb().tracker.updateMany({
      where: { ownerId: owner.id },
      data: { archivedAt: new Date() },
    });
    const overview = TrackerOverviewResponseSchema.parse(
      await (
        await request(API_V1_PATHS.trackerOverview + query, { cookie: session.cookie })
      ).json(),
    );
    expect(overview.trackers).toEqual([]);
    const detail = TrackerDetailResponseSchema.parse(
      await (
        await request(
          `/api/v1/trackers/${ids.count}/dashboard${query.replace('2026-10-25', '2026-10-26')}`,
          { cookie: session.cookie },
        )
      ).json(),
    );
    expect(detail).toMatchObject({
      summary: { count: 0, total: '0' },
      chart: { mode: 'daily', points: [{ observed: false, sampleCount: 0, summary: null }] },
    });
  });
});
