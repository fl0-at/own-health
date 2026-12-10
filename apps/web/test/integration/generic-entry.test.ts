import { createHash, createHmac, randomUUID } from 'node:crypto';

import {
  EntryMutationSchema,
  GenericEntryListResponseSchema,
  GenericEntrySchema,
  GenericTrackerSchema,
  MutationResultSchema,
  ProblemSchema,
  TrackerListResponseSchema,
  TrackerMutationSchema,
  TrackerMutationResultSchema,
} from '@ownhealth/contracts';
import pg from 'pg';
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
let trackerId: string;
let migrator: pg.Client;

const migratorUrl = process.env['MIGRATION_DATABASE_URL'];
if (!migratorUrl) {
  throw new Error('MIGRATION_DATABASE_URL is required for rollback atomicity tests.');
}

const FAILURE_STAGES = [
  { name: 'after entity write', id: 'after_entity_write' },
  { name: 'while inserting the receipt', id: 'while_receipt_insert' },
  { name: 'while inserting the mutation identity', id: 'while_identity_insert' },
] as const;

type FailureStage = (typeof FAILURE_STAGES)[number]['id'];
type MutationKind = 'entry' | 'tracker';

function randomIdentifier(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 20)}`;
}

async function withForcedFailure(
  kind: MutationKind,
  stage: FailureStage,
  entityId: string,
  mutationId: string,
  run: () => Promise<void>,
): Promise<void> {
  const functionName = randomIdentifier('ownhealth_test_fail');
  const triggerName = randomIdentifier('ownhealth_test_trigger');
  let table: string;
  let event: string;
  let condition: string;

  if (stage === 'after_entity_write') {
    table = kind === 'entry' ? 'entries' : 'trackers';
    event = 'AFTER UPDATE';
    condition = `NEW.id = '${entityId}'::uuid`;
  } else if (stage === 'while_receipt_insert') {
    table = kind === 'entry' ? 'mutation_receipts' : 'tracker_mutation_receipts';
    event = 'BEFORE INSERT';
    condition = `NEW.mutation_id = '${mutationId}'::uuid`;
  } else {
    table = 'mutation_identities';
    event = 'BEFORE INSERT';
    condition = `NEW.mutation_id = '${mutationId}'::uuid AND NEW.entity_kind = '${kind}'`;
  }

  await migrator.query(`
    CREATE FUNCTION public."${functionName}"() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      IF ${condition} THEN
        RAISE EXCEPTION 'Synthetic rollback fault.' USING ERRCODE = 'P0001';
      END IF;
      RETURN NEW;
    END
    $$;
  `);
  await migrator.query(`
    CREATE TRIGGER "${triggerName}"
    ${event} ON "${table}"
    FOR EACH ROW
    EXECUTE FUNCTION public."${functionName}"();
  `);
  try {
    await run();
  } finally {
    await migrator.query(`DROP TRIGGER IF EXISTS "${triggerName}" ON "${table}"`);
    await migrator.query(`DROP FUNCTION IF EXISTS public."${functionName}"()`);
  }
}

const create = () => {
  const input = EntryMutationSchema.parse({
    mutationId: randomUUID(),
    entityId: randomUUID(),
    operation: 'create',
    baseVersion: null,
    payload: {
      data: {
        kind: 'blood_pressure',
        schemaVersion: 1,
        values: { systolicMmhg: 128, diastolicMmhg: 82, pulseBpm: null, arm: null, posture: null },
      },
      measurementTime: { measuredAtLocal: '2026-04-15T12:34:56', timeZone: 'Europe/Vienna' },
      note: 'Synthetic note',
      measurementSessionId: null,
    },
  });
  if (input.operation !== 'create' || input.payload.data.kind !== 'blood_pressure') {
    throw new Error('Invalid synthetic fixture.');
  }
  return { ...input, payload: { ...input.payload, data: input.payload.data } };
};

beforeAll(async () => {
  migrator = new pg.Client({ connectionString: migratorUrl });
  await migrator.connect();
  owner = await createTestAccount('generic-owner');
  session = await signInAs(owner);
  other = await signInAs(await createTestAccount('generic-other'));
  const response = await request('/api/v1/trackers', { cookie: session.cookie });
  const trackers = TrackerListResponseSchema.parse(await response.json()).trackers;
  const tracker = trackers.find((item) => item.builtinKey === 'blood_pressure');
  if (!tracker) throw new Error('Built-in tracker was not provisioned.');
  trackerId = tracker.id;
});

afterAll(async () => {
  await closeTestDb();
  await migrator.end();
});

describe('generic entry mutations', () => {
  it('paginates a mixed API-seeded history and binds cursors to filter, range and time zone', async () => {
    const isolated = await signInAs(await createTestAccount('mixed-history'));
    const ids: string[] = [];
    const trackerIds: string[] = [];
    for (const [kind, values] of [
      ['numeric', { value: '1.123456' }],
      ['count', { count: 2 }],
      ['duration', { seconds: 5400 }],
    ] as const) {
      const trackerId = randomUUID();
      const entryId = randomUUID();
      ids.push(entryId);
      trackerIds.push(trackerId);
      const created = await request('/api/v1/trackers', {
        method: 'POST',
        cookie: isolated.cookie,
        origin: origin(),
        json: {
          mutationId: randomUUID(),
          entityId: trackerId,
          operation: 'create',
          baseVersion: null,
          payload: {
            kind,
            name: `Synthetic pagination ${kind}`,
            unit: kind === 'numeric' ? 'units' : null,
            displayPrecision: null,
            inputMin: null,
            inputMax: null,
            configSchemaVersion: 1,
          },
        },
      });
      expect(created.status).toBe(201);
      expect(
        (
          await request(`/api/v1/trackers/${trackerId}/entries`, {
            method: 'POST',
            cookie: isolated.cookie,
            origin: origin(),
            json: {
              mutationId: randomUUID(),
              entityId: entryId,
              operation: 'create',
              baseVersion: null,
              payload: {
                data: { kind, schemaVersion: 1, values },
                measurementTime: { measuredAtLocal: '2036-04-15T12:00:00', timeZone: 'UTC' },
                note: 'Synthetic pagination',
              },
            },
          })
        ).status,
      ).toBe(201);
    }
    const coffeeId = randomUUID();
    expect(
      (
        await request('/api/v1/trackers', {
          method: 'POST',
          cookie: isolated.cookie,
          origin: origin(),
          json: {
            mutationId: randomUUID(),
            entityId: coffeeId,
            operation: 'create',
            baseVersion: null,
            payload: {
              kind: 'count',
              builtinKey: 'coffee',
              name: 'Synthetic coffee',
              unit: null,
              displayPrecision: null,
              inputMin: null,
              inputMax: null,
              configSchemaVersion: 1,
            },
          },
        })
      ).status,
    ).toBe(201);
    const directory = TrackerListResponseSchema.parse(
      await (await request('/api/v1/trackers', { cookie: isolated.cookie })).json(),
    ).trackers;
    expect(
      directory.filter((tracker) => tracker.builtinKey === null).map((tracker) => tracker.id),
    ).toEqual(trackerIds);
    expect(directory.findIndex((tracker) => tracker.id === coffeeId)).toBeLessThan(
      directory.findIndex((tracker) => tracker.id === trackerIds[0]),
    );
    const base = '/api/v1/entries?timeZone=UTC&fromDate=2036-04-15&throughDate=2036-04-15&limit=1';
    const first = GenericEntryListResponseSchema.parse(
      await (await request(base, { cookie: isolated.cookie })).json(),
    );
    expect(first.nextCursor).not.toBeNull();
    const found = first.entries.map((entry) => entry.id);
    let cursor = first.nextCursor;
    while (cursor) {
      const page = GenericEntryListResponseSchema.parse(
        await (await request(`${base}&cursor=${cursor}`, { cookie: isolated.cookie })).json(),
      );
      found.push(...page.entries.map((entry) => entry.id));
      cursor = page.nextCursor;
    }
    expect(found.sort()).toEqual(ids.sort());
    for (const different of [
      `${base}&trackerId=${trackerIds[0]}`,
      base.replace('timeZone=UTC', 'timeZone=Europe%2FVienna'),
      base.replace('throughDate=2036-04-15', 'throughDate=2036-04-16'),
    ]) {
      expect(
        (await request(`${different}&cursor=${first.nextCursor}`, { cookie: isolated.cookie }))
          .status,
      ).toBe(400);
    }
    for (const trackerId of trackerIds) {
      const filtered = GenericEntryListResponseSchema.parse(
        await (await request(`${base}&trackerId=${trackerId}`, { cookie: isolated.cookie })).json(),
      );
      expect(filtered.entries).toHaveLength(1);
      expect(filtered.entries[0]?.trackerId).toBe(trackerId);
      expect(filtered.nextCursor).toBeNull();
    }
  });

  it.each([
    {
      kind: 'numeric',
      values: { value: '12.345678' },
      edited: { value: '13.123456' },
      maximum: '10',
    },
    { kind: 'count', values: { count: 4 }, edited: { count: 5 }, maximum: '3' },
    { kind: 'duration', values: { seconds: 8100 }, edited: { seconds: 8160 }, maximum: '3600' },
  ] as const)(
    'API-seeded $kind supports exact CRUD, notes, backdating, bounds and archive reads',
    async (fixture) => {
      const id = randomUUID();
      const entryId = randomUUID();
      const configuration = {
        kind: fixture.kind,
        name: `Synthetic checkpoint ${fixture.kind}`,
        unit: fixture.kind === 'duration' ? 's' : 'units',
        displayPrecision: 2,
        inputMin: '0',
        inputMax: fixture.maximum,
        configSchemaVersion: 1,
      };
      const send = (path: string, method: string, json: unknown) =>
        request(path, { method, json, cookie: session.cookie, origin: origin() });
      const createdTracker = await send('/api/v1/trackers', 'POST', {
        mutationId: randomUUID(),
        entityId: id,
        operation: 'create',
        baseVersion: null,
        payload: configuration,
      });
      expect(createdTracker.status).toBe(201);
      const url = `/api/v1/trackers/${id}/entries`;
      const payload = {
        data: { kind: fixture.kind, schemaVersion: 1, values: fixture.values },
        measurementTime: { measuredAtLocal: '2026-10-25T02:15:07', timeZone: 'UTC' },
        note: 'Synthetic HTTP note',
      };
      const create = {
        mutationId: randomUUID(),
        entityId: entryId,
        operation: 'create',
        baseVersion: null,
        payload,
      };
      const rejected = await send(url, 'POST', create);
      expect(rejected.status).toBe(400);
      expect(await rejected.json()).toMatchObject({ code: 'unusual_value_confirmation_required' });
      expect(
        (await send(url, 'POST', { ...create, payload: { ...payload, confirmUnusualValue: true } }))
          .status,
      ).toBe(201);
      const read = async () =>
        GenericEntrySchema.parse(
          await (await request(`${url}/${entryId}`, { cookie: session.cookie })).json(),
        );
      const entry = await read();
      expect(entry).toMatchObject({
        data: payload.data,
        note: payload.note,
        occurredAt: '2026-10-25T02:15:07.000Z',
        originalTimezone: 'UTC',
        originalUtcOffsetMinutes: 0,
      });
      const update = {
        mutationId: randomUUID(),
        entityId: entryId,
        operation: 'update',
        baseVersion: 1,
        payload: {
          data: { ...payload.data, values: fixture.edited },
          note: 'Synthetic changed note',
        },
      };
      expect((await send(`${url}/${entryId}`, 'PUT', update)).status).toBe(400);
      expect((await read()).version).toBe(1);
      expect(
        (
          await send(`${url}/${entryId}`, 'PUT', {
            ...update,
            payload: { ...update.payload, confirmUnusualValue: true },
          })
        ).status,
      ).toBe(200);
      const updated = await read();
      expect(updated).toMatchObject({
        version: 2,
        data: { values: fixture.edited },
        note: 'Synthetic changed note',
        occurredAt: entry.occurredAt,
        originalTimezone: entry.originalTimezone,
      });
      const corrected = {
        ...update,
        mutationId: randomUUID(),
        baseVersion: 2,
        payload: {
          ...update.payload,
          confirmUnusualValue: true,
          measurementTime: { measuredAtLocal: '2026-10-24T09:15:07', timeZone: 'Europe/Vienna' },
        },
      };
      expect((await send(`${url}/${entryId}`, 'PUT', corrected)).status).toBe(200);
      expect(await read()).toMatchObject({
        version: 3,
        occurredAt: '2026-10-24T07:15:07.000Z',
        originalTimezone: 'Europe/Vienna',
        originalUtcOffsetMinutes: 120,
      });
      const archivePayload = {
        name: configuration.name,
        unit: configuration.unit,
        displayPrecision: configuration.displayPrecision,
        inputMin: configuration.inputMin,
        inputMax: configuration.inputMax,
        archived: true,
      };
      expect(
        (
          await send(`/api/v1/trackers/${id}`, 'PATCH', {
            mutationId: randomUUID(),
            entityId: id,
            operation: 'update',
            baseVersion: 1,
            payload: archivePayload,
          })
        ).status,
      ).toBe(200);
      const listed = GenericEntryListResponseSchema.parse(
        await (
          await request(`/api/v1/entries?timeZone=UTC&trackerId=${id}`, { cookie: session.cookie })
        ).json(),
      );
      expect(listed.entries.map((item) => item.id)).toEqual([entryId]);
      const deletion = {
        mutationId: randomUUID(),
        entityId: entryId,
        operation: 'delete',
        baseVersion: 3,
        payload: null,
      };
      expect((await send(`${url}/${entryId}`, 'DELETE', deletion)).status).toBe(404);
      expect(
        (
          await send(`${url}/${entryId}`, 'PUT', {
            ...corrected,
            mutationId: randomUUID(),
            baseVersion: 3,
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await send(`/api/v1/trackers/${id}`, 'PATCH', {
            mutationId: randomUUID(),
            entityId: id,
            operation: 'update',
            baseVersion: 2,
            payload: { ...archivePayload, archived: false },
          })
        ).status,
      ).toBe(200);
      expect((await send(`${url}/${entryId}`, 'DELETE', deletion)).status).toBe(200);
      expect((await request(`${url}/${entryId}`, { cookie: session.cookie })).status).toBe(404);
    },
  );

  it('replays equivalent validated requests despite key order and omitted optional values', async () => {
    const mutationId = randomUUID();
    const entityId = randomUUID();
    const url = `/api/v1/trackers/${trackerId}/entries`;
    const explicit = {
      mutationId,
      entityId,
      operation: 'create',
      baseVersion: null,
      payload: {
        data: {
          kind: 'blood_pressure',
          schemaVersion: 1,
          values: {
            systolicMmhg: 128,
            diastolicMmhg: 82,
            pulseBpm: null,
            arm: null,
            posture: null,
          },
        },
        measurementTime: { measuredAtLocal: '2026-04-15T12:34:56', timeZone: 'UTC' },
        note: null,
        measurementSessionId: null,
        confirmUnusualValue: null,
      },
    };
    const omittedAndReordered = {
      payload: {
        measurementTime: { timeZone: 'UTC', measuredAtLocal: '2026-04-15T12:34:56' },
        data: {
          values: { diastolicMmhg: 82, systolicMmhg: 128 },
          schemaVersion: 1,
          kind: 'blood_pressure',
        },
      },
      baseVersion: null,
      operation: 'create',
      entityId,
      mutationId,
    };
    const send = (json: unknown) =>
      request(url, {
        method: 'POST',
        cookie: session.cookie,
        origin: origin(),
        json,
      });
    const first = await send(explicit);
    expect(first.status).toBe(201);
    const replay = await send(omittedAndReordered);
    expect(replay.status).toBe(201);
    expect(replay.headers.get('idempotent-replayed')).toBe('true');
    expect(await replay.json()).toEqual(await first.json());

    const updateId = randomUUID();
    const updateUrl = `${url}/${entityId}`;
    const payload = omittedAndReordered.payload;
    const update = {
      mutationId: updateId,
      entityId,
      operation: 'update',
      baseVersion: 1,
      payload: { data: payload.data, measurementTime: null },
    };
    const firstUpdate = await request(updateUrl, {
      method: 'PUT',
      cookie: session.cookie,
      origin: origin(),
      json: update,
    });
    expect(firstUpdate.status).toBe(200);
    const updateReplay = await request(updateUrl, {
      method: 'PUT',
      cookie: session.cookie,
      origin: origin(),
      json: { ...update, payload: { data: payload.data, note: null, measurementSessionId: null } },
    });
    expect(updateReplay.status).toBe(200);
    expect(updateReplay.headers.get('idempotent-replayed')).toBe('true');
    expect(await updateReplay.json()).toEqual(await firstUpdate.json());
  });

  it('rolls back entry updates atomically when commit-time stages fail', async () => {
    for (const stage of FAILURE_STAGES) {
      const input = create();
      const createResponse = await request(`/api/v1/trackers/${trackerId}/entries`, {
        method: 'POST',
        cookie: session.cookie,
        origin: origin(),
        json: input,
      });
      expect(createResponse.status).toBe(201);
      const before = await testDb().entry.findUniqueOrThrow({ where: { id: input.entityId } });
      const mutationId = randomUUID();
      const update = EntryMutationSchema.parse({
        mutationId,
        entityId: input.entityId,
        operation: 'update',
        baseVersion: before.version,
        payload: {
          data: {
            kind: 'blood_pressure',
            schemaVersion: 1,
            values: {
              systolicMmhg: 140,
              diastolicMmhg: 91,
              pulseBpm: 64,
              arm: null,
              posture: null,
            },
          },
          measurementTime: null,
          note: 'Synthetic rollback attempt',
          measurementSessionId: null,
        },
      });

      await withForcedFailure('entry', stage.id, input.entityId, mutationId, async () => {
        const failed = await request(`/api/v1/trackers/${trackerId}/entries/${input.entityId}`, {
          method: 'PUT',
          cookie: session.cookie,
          origin: origin(),
          json: update,
        });
        expect(failed.status, stage.name).toBe(500);
        expect(ProblemSchema.parse(await failed.json()).code, stage.name).toBe('internal_error');
      });

      const afterFailure = await testDb().entry.findUniqueOrThrow({
        where: { id: input.entityId },
      });
      expect(afterFailure.version, stage.name).toBe(before.version);
      expect(afterFailure.systolicMmhg, stage.name).toBe(before.systolicMmhg);
      expect(afterFailure.diastolicMmhg, stage.name).toBe(before.diastolicMmhg);
      const [identity, receipt, trackerReceipt] = await Promise.all([
        testDb().mutationIdentity.findUnique({
          where: { ownerId_mutationId: { ownerId: owner.id, mutationId } },
        }),
        testDb().mutationReceipt.findUnique({
          where: { ownerId_mutationId: { ownerId: owner.id, mutationId } },
        }),
        testDb().trackerMutationReceipt.findUnique({
          where: { ownerId_mutationId: { ownerId: owner.id, mutationId } },
        }),
      ]);
      expect(identity, stage.name).toBeNull();
      expect(receipt, stage.name).toBeNull();
      expect(trackerReceipt, stage.name).toBeNull();

      const retry = await request(`/api/v1/trackers/${trackerId}/entries/${input.entityId}`, {
        method: 'PUT',
        cookie: session.cookie,
        origin: origin(),
        json: update,
      });
      expect(retry.status, stage.name).toBe(200);
      expect(retry.headers.get('idempotent-replayed'), stage.name).toBe('false');
      const retried = MutationResultSchema.parse(await retry.json());
      expect(retried.outcome, stage.name).toBe('updated');
      const afterRetry = await testDb().entry.findUniqueOrThrow({
        where: { id: input.entityId },
      });
      expect(afterRetry.version, stage.name).toBe(before.version + 1);
      expect(afterRetry.systolicMmhg, stage.name).toBe(140);
      expect(afterRetry.diastolicMmhg, stage.name).toBe(91);
    }
  });

  it('replays concurrent creates and updates from immutable minimal receipts after later changes', async () => {
    const input = create();
    const url = `/api/v1/trackers/${trackerId}/entries`;
    const send = () =>
      request(url, { method: 'POST', cookie: session.cookie, origin: origin(), json: input });
    const responses = await Promise.all([send(), send()]);
    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    const results = await Promise.all(
      responses.map(async (response) => MutationResultSchema.parse(await response.json())),
    );
    expect(results[0]).toEqual(results[1]);
    expect(
      new Set(responses.map((response) => response.headers.get('idempotent-replayed'))),
    ).toEqual(new Set(['true', 'false']));
    const entryUrl = `${url}/${input.entityId}`;
    const update = EntryMutationSchema.parse({
      ...input,
      mutationId: randomUUID(),
      operation: 'update',
      baseVersion: 1,
      payload: {
        ...input.payload,
        data: {
          ...input.payload.data,
          values: { ...input.payload.data.values, systolicMmhg: 130 },
        },
      },
    });

    const sendUpdate = () =>
      request(entryUrl, { method: 'PUT', cookie: session.cookie, origin: origin(), json: update });
    const first = await sendUpdate();
    expect(first.status).toBe(200);
    const updateResult = MutationResultSchema.parse(await first.json());
    const deletion = EntryMutationSchema.parse({
      mutationId: randomUUID(),
      entityId: input.entityId,
      operation: 'delete',
      baseVersion: 2,
      payload: null,
    });
    const deleted = await request(entryUrl, {
      method: 'DELETE',
      cookie: session.cookie,
      origin: origin(),
      json: deletion,
    });
    expect(deleted.status).toBe(200);
    const replay = await sendUpdate();
    expect(replay.status).toBe(200);
    expect(MutationResultSchema.parse(await replay.json())).toEqual(updateResult);
    expect(replay.headers.get('idempotent-replayed')).toBe('true');
    expect((await request(entryUrl, { cookie: session.cookie })).status).toBe(404);
    const row = await testDb().entry.findUniqueOrThrow({ where: { id: input.entityId } });
    expect(row).toMatchObject({
      deletedAt: expect.any(Date),
      occurredAt: null,
      originalTimezone: null,
      originalUtcOffsetMinutes: null,
      systolicMmhg: null,
      diastolicMmhg: null,
      pulseBpm: null,
      arm: null,
      posture: null,
      note: null,
      measurementSessionId: null,
    });
    const receipts = await testDb().mutationReceipt.findMany({
      where: { ownerId: owner.id, entryId: input.entityId },
    });
    expect(receipts).toHaveLength(3);
    const createReceipt = receipts.find((receipt) => receipt.mutationId === input.mutationId);
    const canonical = JSON.stringify(
      { entityType: 'entry', trackerId, input },
      (_key, item: unknown) =>
        item !== null && typeof item === 'object' && !Array.isArray(item)
          ? Object.fromEntries(
              Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
            )
          : item,
    );
    const key = process.env['OWNHEALTH_RECEIPT_HMAC_KEY'];
    if (!key) throw new Error('Missing receipt HMAC key.');
    expect(createReceipt?.requestDigest).toBe(
      createHmac('sha256', Buffer.from(key, 'hex')).update(canonical).digest('hex'),
    );
    expect(createReceipt?.requestDigest).not.toBe(
      createHash('sha256').update(canonical).digest('hex'),
    );
    expect(Object.keys(receipts[0] ?? {}).sort()).toEqual(
      ['ownerId', 'mutationId', 'entryId', 'resultingVersion', 'outcome', 'requestDigest'].sort(),
    );
    const changed = await request(url, {
      method: 'POST',
      cookie: session.cookie,
      origin: origin(),
      json: { ...input, payload: { ...input.payload, note: 'Changed' } },
    });
    expect(changed.status).toBe(409);
    expect(await changed.json()).toMatchObject({ code: 'mutation_id_conflict' });
  });

  it('fails closed when retrying a receipt whose legacy digest was scrubbed', async () => {
    const input = create();
    const url = `/api/v1/trackers/${trackerId}/entries`;
    const sendEntry = () =>
      request(url, { method: 'POST', cookie: session.cookie, origin: origin(), json: input });
    expect((await sendEntry()).status).toBe(201);
    const tracker = {
      mutationId: randomUUID(),
      entityId: randomUUID(),
      operation: 'create',
      baseVersion: null,
      payload: { kind: 'count', configSchemaVersion: 1, name: 'Scrubbed receipt test' },
    };
    const sendTracker = () =>
      request('/api/v1/trackers', {
        method: 'POST',
        cookie: session.cookie,
        origin: origin(),
        json: tracker,
      });
    expect((await sendTracker()).status).toBe(201);
    await migrator.query(
      `UPDATE mutation_receipts SET request_digest = repeat('0', 64)
       WHERE owner_id = $1 AND mutation_id = $2`,
      [owner.id, input.mutationId],
    );
    await migrator.query(
      `UPDATE tracker_mutation_receipts SET request_digest = repeat('0', 64)
       WHERE owner_id = $1 AND mutation_id = $2`,
      [owner.id, tracker.mutationId],
    );
    for (const retry of [await sendEntry(), await sendTracker()]) {
      expect(retry.status).toBe(409);
      expect(await retry.json()).toMatchObject({ code: 'mutation_id_conflict' });
    }
    expect(await testDb().entry.findUniqueOrThrow({ where: { id: input.entityId } })).toMatchObject(
      { version: 1, deletedAt: null },
    );
    expect(
      await testDb().tracker.findUniqueOrThrow({ where: { id: tracker.entityId } }),
    ).toMatchObject({ version: 1, name: 'Scrubbed receipt test' });
  });

  it('rejects method mismatches, wrong owners and stale changes without overwriting', async () => {
    const input = create();
    const url = `/api/v1/trackers/${trackerId}/entries`;
    const created = await request(url, {
      method: 'POST',
      cookie: session.cookie,
      origin: origin(),
      json: input,
    });
    expect(created.status).toBe(201);
    const entryUrl = `${url}/${input.entityId}`;
    expect((await request(entryUrl, { cookie: other.cookie })).status).toBe(404);
    const wrongMethod = await request(entryUrl, {
      method: 'PUT',
      cookie: session.cookie,
      origin: origin(),
      json: input,
    });
    expect(wrongMethod.status).toBe(400);
    const update = EntryMutationSchema.parse({
      ...input,
      mutationId: randomUUID(),
      operation: 'update',
      baseVersion: 1,
    });
    const first = await request(entryUrl, {
      method: 'PUT',
      cookie: session.cookie,
      origin: origin(),
      json: update,
    });
    expect(first.status).toBe(200);
    const stale = await request(entryUrl, {
      method: 'PUT',
      cookie: session.cookie,
      origin: origin(),
      json: { ...update, mutationId: randomUUID() },
    });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({
      code: 'version_conflict',
      currentVersion: 2,
      deleted: false,
    });
    const read = await request(entryUrl, { cookie: session.cookie });
    expect(GenericEntrySchema.parse(await read.json()).version).toBe(2);
    const list = await request(`/api/v1/entries?timeZone=UTC&trackerId=${trackerId}`, {
      cookie: session.cookie,
    });
    expect(
      GenericEntryListResponseSchema.parse(await list.json()).entries.map((entry) => entry.id),
    ).toContain(input.entityId);
  });
});

describe('generic tracker mutations', () => {
  it('rolls back tracker updates atomically when commit-time stages fail', async () => {
    for (const stage of FAILURE_STAGES) {
      const trackerCreate = TrackerMutationSchema.parse({
        mutationId: randomUUID(),
        entityId: randomUUID(),
        operation: 'create',
        baseVersion: null,
        payload: {
          kind: 'numeric',
          builtinKey: null,
          configSchemaVersion: 1,
          name: 'Synthetic rollback tracker',
          unit: 'unit',
          displayPrecision: 2,
          inputMin: null,
          inputMax: null,
        },
      });
      const createResponse = await request('/api/v1/trackers', {
        method: 'POST',
        cookie: session.cookie,
        origin: origin(),
        json: trackerCreate,
      });
      expect(createResponse.status).toBe(201);
      const before = await testDb().tracker.findUniqueOrThrow({
        where: { id: trackerCreate.entityId },
      });
      const mutationId = randomUUID();
      const update = TrackerMutationSchema.parse({
        mutationId,
        entityId: trackerCreate.entityId,
        operation: 'update',
        baseVersion: before.version,
        payload: {
          name: 'Synthetic rollback tracker updated',
          unit: 'unit',
          displayPrecision: 2,
          inputMin: null,
          inputMax: null,
          archived: false,
        },
      });

      await withForcedFailure('tracker', stage.id, trackerCreate.entityId, mutationId, async () => {
        const failed = await request(`/api/v1/trackers/${trackerCreate.entityId}`, {
          method: 'PATCH',
          cookie: session.cookie,
          origin: origin(),
          json: update,
        });
        expect(failed.status, stage.name).toBe(500);
        expect(ProblemSchema.parse(await failed.json()).code, stage.name).toBe('internal_error');
      });

      const afterFailure = await testDb().tracker.findUniqueOrThrow({
        where: { id: trackerCreate.entityId },
      });
      expect(afterFailure.version, stage.name).toBe(before.version);
      expect(afterFailure.name, stage.name).toBe(before.name);
      const [identity, receipt, trackerReceipt] = await Promise.all([
        testDb().mutationIdentity.findUnique({
          where: { ownerId_mutationId: { ownerId: owner.id, mutationId } },
        }),
        testDb().mutationReceipt.findUnique({
          where: { ownerId_mutationId: { ownerId: owner.id, mutationId } },
        }),
        testDb().trackerMutationReceipt.findUnique({
          where: { ownerId_mutationId: { ownerId: owner.id, mutationId } },
        }),
      ]);
      expect(identity, stage.name).toBeNull();
      expect(receipt, stage.name).toBeNull();
      expect(trackerReceipt, stage.name).toBeNull();

      const retry = await request(`/api/v1/trackers/${trackerCreate.entityId}`, {
        method: 'PATCH',
        cookie: session.cookie,
        origin: origin(),
        json: update,
      });
      expect(retry.status, stage.name).toBe(200);
      expect(retry.headers.get('idempotent-replayed'), stage.name).toBe('false');
      const retried = TrackerMutationResultSchema.parse(await retry.json());
      expect(retried.outcome, stage.name).toBe('updated');
      const afterRetry = await testDb().tracker.findUniqueOrThrow({
        where: { id: trackerCreate.entityId },
      });
      expect(afterRetry.version, stage.name).toBe(before.version + 1);
      expect(afterRetry.name, stage.name).toBe('Synthetic rollback tracker updated');
    }
  });

  it('replays tracker creates when nullable configuration fields are omitted', async () => {
    const mutationId = randomUUID();
    const entityId = randomUUID();
    const send = (json: unknown) =>
      request('/api/v1/trackers', {
        method: 'POST',
        cookie: session.cookie,
        origin: origin(),
        json,
      });
    const first = await send({
      mutationId,
      entityId,
      operation: 'create',
      baseVersion: null,
      payload: {
        kind: 'count',
        builtinKey: null,
        configSchemaVersion: 1,
        name: 'Canonical test',
        unit: null,
        displayPrecision: null,
        inputMin: null,
        inputMax: null,
      },
    });
    expect(first.status).toBe(201);
    const replay = await send({
      payload: { name: 'Canonical test', configSchemaVersion: 1, kind: 'count' },
      baseVersion: null,
      entityId,
      mutationId,
      operation: 'create',
    });
    expect(replay.status).toBe(201);
    expect(replay.headers.get('idempotent-replayed')).toBe('true');
    expect(await replay.json()).toEqual(await first.json());
  });

  it('refuses a missing name for custom trackers on create and update', async () => {
    const entityId = randomUUID();
    const path = `/api/v1/trackers/${entityId}`;
    const configuration = {
      unit: null,
      displayPrecision: null,
      inputMin: null,
      inputMax: null,
    };
    const create = (name: string | null) =>
      request('/api/v1/trackers', {
        method: 'POST',
        cookie: session.cookie,
        origin: origin(),
        json: {
          mutationId: randomUUID(),
          entityId,
          operation: 'create',
          baseVersion: null,
          payload: {
            kind: 'count',
            builtinKey: null,
            configSchemaVersion: 1,
            name,
            ...configuration,
          },
        },
      });
    expect((await create(null)).status).toBe(400);
    expect((await request(path, { cookie: session.cookie })).status).toBe(404);
    expect((await create('Synthetic named')).status).toBe(201);
    const unnamed = await request(path, {
      method: 'PATCH',
      cookie: session.cookie,
      origin: origin(),
      json: {
        mutationId: randomUUID(),
        entityId,
        operation: 'update',
        baseVersion: 1,
        payload: { name: null, archived: false, ...configuration },
      },
    });
    expect(unnamed.status).toBe(400);
    expect(
      GenericTrackerSchema.parse(await (await request(path, { cookie: session.cookie })).json()),
    ).toMatchObject({ name: 'Synthetic named', version: 1 });
  });

  it('creates, edits and replays tracker changes without sharing mutation IDs across types', async () => {
    const tracker = {
      mutationId: randomUUID(),
      entityId: randomUUID(),
      operation: 'create',
      baseVersion: null,
      payload: {
        kind: 'numeric',
        builtinKey: null,
        configSchemaVersion: 1,
        name: 'Synthetic scalar',
        unit: 'unit',
        displayPrecision: 6,
        inputMin: '0',
        inputMax: '10',
      },
    };
    const send = () =>
      request('/api/v1/trackers', {
        method: 'POST',
        cookie: session.cookie,
        origin: origin(),
        json: tracker,
      });
    const responses = await Promise.all([send(), send()]);
    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    const results = await Promise.all(
      responses.map(async (response) => TrackerMutationResultSchema.parse(await response.json())),
    );
    expect(results[0]).toEqual(results[1]);
    expect(
      new Set(responses.map((response) => response.headers.get('idempotent-replayed'))),
    ).toEqual(new Set(['true', 'false']));
    const path = `/api/v1/trackers/${tracker.entityId}`;
    expect(
      GenericTrackerSchema.parse(await (await request(path, { cookie: session.cookie })).json()),
    ).toMatchObject({
      kind: 'numeric',
      unit: 'unit',
      version: 1,
    });
    expect((await request(path, { cookie: other.cookie })).status).toBe(404);
    const reading = {
      mutationId: randomUUID(),
      entityId: randomUUID(),
      operation: 'create',
      baseVersion: null,
      payload: {
        data: { kind: 'numeric', schemaVersion: 1, values: { value: '10.000001' } },
        measurementTime: { measuredAtLocal: '2026-04-15T12:34:56', timeZone: 'UTC' },
        note: null,
        measurementSessionId: null,
      },
    };
    const entries = `${path}/entries`;
    const unusual = await request(entries, {
      method: 'POST',
      cookie: session.cookie,
      origin: origin(),
      json: reading,
    });
    expect(unusual.status).toBe(400);
    expect(await unusual.json()).toMatchObject({ code: 'unusual_value_confirmation_required' });
    const confirmed = await request(entries, {
      method: 'POST',
      cookie: session.cookie,
      origin: origin(),
      json: { ...reading, payload: { ...reading.payload, confirmUnusualValue: true } },
    });
    expect(confirmed.status).toBe(201);
    const saved = await request(`${entries}/${reading.entityId}`, { cookie: session.cookie });
    expect(GenericEntrySchema.parse(await saved.json()).data).toEqual(reading.payload.data);
    const update = {
      mutationId: randomUUID(),
      entityId: tracker.entityId,
      operation: 'update',
      baseVersion: 1,
      payload: {
        name: 'Renamed',
        unit: 'unit',
        displayPrecision: 6,
        inputMin: null,
        inputMax: null,
        archived: true,
      },
    };
    const changed = await request(path, {
      method: 'PATCH',
      cookie: session.cookie,
      origin: origin(),
      json: update,
    });
    expect(changed.status).toBe(200);
    const result = TrackerMutationResultSchema.parse(await changed.json());
    expect(result.resultingVersion).toBe(2);
    const replay = await request(path, {
      method: 'PATCH',
      cookie: session.cookie,
      origin: origin(),
      json: update,
    });
    expect(TrackerMutationResultSchema.parse(await replay.json())).toEqual(result);
    const stale = await request(path, {
      method: 'PATCH',
      cookie: session.cookie,
      origin: origin(),
      json: { ...update, mutationId: randomUUID() },
    });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ code: 'version_conflict', current: { version: 2 } });
    const mismatch = await request(path, {
      method: 'PATCH',
      cookie: session.cookie,
      origin: origin(),
      json: tracker,
    });
    expect(mismatch.status).toBe(400);

    const reused = create();
    const collision = await request(`/api/v1/trackers/${trackerId}/entries`, {
      method: 'POST',
      cookie: session.cookie,
      origin: origin(),
      json: { ...reused, mutationId: tracker.mutationId },
    });
    expect(collision.status).toBe(409);
    expect(await collision.json()).toMatchObject({ code: 'mutation_id_conflict' });
  });

  it('stores count and duration entries with their typed values', async () => {
    const fixtures: { trackerId: string; entryId: string }[] = [];
    for (const [kind, values] of [
      ['count', { count: 3 }],
      ['duration', { seconds: 1234 }],
    ] as const) {
      const trackerId = randomUUID();
      const createdTracker = await request('/api/v1/trackers', {
        method: 'POST',
        cookie: session.cookie,
        origin: origin(),
        json: {
          mutationId: randomUUID(),
          entityId: trackerId,
          operation: 'create',
          baseVersion: null,
          payload: {
            kind,
            builtinKey: null,
            configSchemaVersion: 1,
            name: `Synthetic ${kind}`,
            unit: null,
            displayPrecision: null,
            inputMin: null,
            inputMax: null,
          },
        },
      });
      expect(createdTracker.status).toBe(201);
      const entryId = randomUUID();
      fixtures.push({ trackerId, entryId });
      const url = `/api/v1/trackers/${trackerId}/entries`;
      const created = await request(url, {
        method: 'POST',
        cookie: session.cookie,
        origin: origin(),
        json: {
          mutationId: randomUUID(),
          entityId: entryId,
          operation: 'create',
          baseVersion: null,
          payload: {
            data: { kind, schemaVersion: 1, values },
            measurementTime: { measuredAtLocal: '2035-04-15T12:34:56', timeZone: 'UTC' },
            note: null,
            measurementSessionId: null,
          },
        },
      });
      expect(created.status).toBe(201);
      const read = await request(`${url}/${entryId}`, { cookie: session.cookie });
      expect(GenericEntrySchema.parse(await read.json()).data).toEqual({
        kind,
        schemaVersion: 1,
        values,
      });
    }

    const base = '/api/v1/entries?timeZone=UTC&fromDate=2035-04-15&throughDate=2035-04-15&limit=1';
    const first = GenericEntryListResponseSchema.parse(
      await (await request(base, { cookie: session.cookie })).json(),
    );
    expect(first.entries).toHaveLength(1);
    expect(first.nextCursor).not.toBeNull();
    const second = GenericEntryListResponseSchema.parse(
      await (
        await request(`${base}&cursor=${first.nextCursor}`, { cookie: session.cookie })
      ).json(),
    );
    expect(second.nextCursor).toBeNull();
    expect([first.entries[0]?.id, second.entries[0]?.id].sort()).toEqual(
      fixtures.map((item) => item.entryId).sort(),
    );
    const filtered = GenericEntryListResponseSchema.parse(
      await (
        await request(`${base}&trackerId=${fixtures[0]?.trackerId}`, { cookie: session.cookie })
      ).json(),
    );
    expect(filtered.entries.map((entry) => entry.id)).toEqual([fixtures[0]?.entryId]);
    expect(filtered.nextCursor).toBeNull();
  });
});
