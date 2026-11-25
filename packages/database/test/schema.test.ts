import { randomUUID } from 'node:crypto';

import {
  BLOOD_PRESSURE_ARMS,
  BLOOD_PRESSURE_POSTURES,
  BUILTIN_TRACKER_KEYS,
  TRACKER_KINDS,
} from '@ownhealth/domain';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createPrismaClient, type Prisma, type PrismaClient } from '../src/index';

/**
 * PostgreSQL integration tests for the schema itself. They run against a real
 * PostgreSQL to which only `prisma migrate deploy` has been applied, using
 * the three roles of a deployment:
 *
 *   app       DATABASE_URL            least-privilege runtime role
 *   migrator  MIGRATION_DATABASE_URL  owner of the schema objects
 *   backup    BACKUP_DATABASE_URL    read-only access for database backups
 *
 * All rows are synthetic and removed again at the end.
 */

const appUrl = process.env['DATABASE_URL'];
const migratorUrl = process.env['MIGRATION_DATABASE_URL'];
const backupUrl = process.env['BACKUP_DATABASE_URL'];
if (!appUrl || !migratorUrl || !backupUrl) {
  throw new Error('Run these tests with `pnpm test:integration` from the repository root.');
}

let db: PrismaClient;
let app: pg.Client;
let migrator: pg.Client;
let backup: pg.Client;

const createdUserIds: string[] = [];

async function createOwner(label: string): Promise<string> {
  const user = await db.user.create({
    data: { name: `Owner ${label}`, email: `db-${label}-${randomUUID().slice(0, 8)}@example.test` },
  });
  createdUserIds.push(user.id);
  return user.id;
}

function trackerData(ownerId: string, overrides: Partial<Prisma.TrackerUncheckedCreateInput> = {}) {
  return {
    id: randomUUID(),
    ownerId,
    kind: 'numeric',
    name: 'Synthetic tracker',
    ...overrides,
  } satisfies Prisma.TrackerUncheckedCreateInput;
}

function entryData(
  tracker: { id: string; ownerId: string; kind: Prisma.TrackerUncheckedCreateInput['kind'] },
  overrides: Partial<Prisma.EntryUncheckedCreateInput> = {},
) {
  return {
    id: randomUUID(),
    ownerId: tracker.ownerId,
    trackerId: tracker.id,
    kind: tracker.kind,
    occurredAt: new Date('2026-03-29T01:30:00.123Z'),
    originalTimezone: 'Europe/Vienna',
    originalUtcOffsetMinutes: 60,
    ...overrides,
  } satisfies Prisma.EntryUncheckedCreateInput;
}

/** Asserts that a write is rejected by PostgreSQL with the given SQLSTATE or Prisma code. */
async function expectRejected(
  operation: Promise<unknown>,
  codes: readonly string[],
): Promise<void> {
  const error = await operation.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error, 'the write should have been rejected').not.toBeNull();
  const text = JSON.stringify(error, Object.getOwnPropertyNames(error)) + String(error);
  expect(
    codes.some((code) => text.includes(code)),
    `expected one of ${codes.join(', ')} in: ${text.slice(0, 400)}`,
  ).toBe(true);
}

const CHECK_VIOLATION = ['23514'];
const FOREIGN_KEY_VIOLATION = ['23503', 'P2003', 'P2014'];
const UNIQUE_VIOLATION = ['23505', 'P2002'];
const INSUFFICIENT_PRIVILEGE = ['42501'];

beforeAll(async () => {
  db = createPrismaClient(appUrl, { poolSize: 3 });
  app = new pg.Client({ connectionString: appUrl });
  migrator = new pg.Client({ connectionString: migratorUrl });
  backup = new pg.Client({ connectionString: backupUrl });
  await app.connect();
  await migrator.connect();
  await backup.connect();
});

afterAll(async () => {
  await db.entry.deleteMany({ where: { ownerId: { in: createdUserIds } } });
  await db.tracker.deleteMany({ where: { ownerId: { in: createdUserIds } } });
  await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
  await db.$disconnect();
  await app.end();
  await migrator.end();
  await backup.end();
});

describe('migrations', () => {
  it('are recorded as applied exactly once, with nothing failed or rolled back', async () => {
    const { rows } = await migrator.query<{
      migration_name: string;
      finished: boolean;
      rolled_back: boolean;
    }>(
      `SELECT migration_name, finished_at IS NOT NULL AS finished, rolled_back_at IS NOT NULL AS rolled_back
         FROM _prisma_migrations ORDER BY started_at`,
    );
    expect(rows).toEqual([
      { migration_name: '20261124170000_init', finished: true, rolled_back: false },
    ]);
  });

  it('create every table owned by the migration role', async () => {
    const { rows } = await migrator.query<{ tablename: string; tableowner: string }>(
      `SELECT tablename, tableowner FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
    );
    expect(rows.map((row) => row.tablename)).toEqual([
      '_prisma_migrations',
      'auth_accounts',
      'auth_verifications',
      'browser_sessions',
      'entries',
      'trackers',
      'users',
    ]);
    expect(new Set(rows.map((row) => row.tableowner))).toEqual(new Set(['ownhealth_migrator']));
  });

  it('keep the database enums identical to the shared domain vocabulary', async () => {
    const labels = async (type: string) => {
      const { rows } = await migrator.query<{ enumlabel: string }>(
        `SELECT e.enumlabel FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid
          WHERE t.typname = $1 ORDER BY e.enumsortorder`,
        [type],
      );
      return rows.map((row) => row.enumlabel);
    };
    expect(await labels('tracker_kind')).toEqual([...TRACKER_KINDS]);
    expect(await labels('builtin_tracker')).toEqual([...BUILTIN_TRACKER_KEYS]);
    expect(await labels('blood_pressure_arm')).toEqual([...BLOOD_PRESSURE_ARMS]);
    expect(await labels('blood_pressure_posture')).toEqual([...BLOOD_PRESSURE_POSTURES]);
  });
});

describe('runtime role privileges', () => {
  it('is not a superuser and cannot create databases or roles', async () => {
    const { rows } = await app.query<{
      rolsuper: boolean;
      rolcreatedb: boolean;
      rolcreaterole: boolean;
      rolbypassrls: boolean;
    }>(
      `SELECT rolsuper, rolcreatedb, rolcreaterole, rolbypassrls FROM pg_roles WHERE rolname = current_user`,
    );
    expect(rows).toEqual([
      { rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolbypassrls: false },
    ]);
  });

  it.each([
    ['create a table', 'CREATE TABLE intruder (id integer)'],
    ['add a column', 'ALTER TABLE users ADD COLUMN intruder text'],
    ['drop a table', 'DROP TABLE entries'],
    ['truncate a table', 'TRUNCATE entries'],
    ['drop a constraint', 'ALTER TABLE entries DROP CONSTRAINT entries_value_shape_check'],
    ['create a type', "CREATE TYPE intruder AS ENUM ('a')"],
    ['read the migration history', 'SELECT * FROM _prisma_migrations'],
    ['rewrite the migration history', 'DELETE FROM _prisma_migrations'],
    ['create a role', 'CREATE ROLE intruder'],
    ['create a database', 'CREATE DATABASE intruder'],
  ])('cannot %s', async (_label, sql) => {
    await expectRejected(app.query(sql), INSUFFICIENT_PRIVILEGE);
  });

  it('can read and write application rows', async () => {
    const ownerId = await createOwner('dml');
    const tracker = await db.tracker.create({ data: trackerData(ownerId) });
    await db.tracker.update({ where: { id: tracker.id }, data: { name: 'Renamed' } });
    expect((await db.tracker.findUniqueOrThrow({ where: { id: tracker.id } })).name).toBe(
      'Renamed',
    );
    await db.tracker.delete({ where: { id: tracker.id } });
  });
});

describe('backup role privileges', () => {
  it('can read application data and migration history', async () => {
    const { rows } = await backup.query<{ migration_name: string }>(
      'SELECT migration_name FROM _prisma_migrations',
    );
    expect(rows.map((row) => row.migration_name)).toContain('20261124170000_init');
    await expect(backup.query('SELECT id FROM users')).resolves.toBeDefined();
  });

  it.each([
    ['create a table', 'CREATE TABLE backup_intruder (id integer)'],
    ['rewrite a table', 'DELETE FROM _prisma_migrations'],
  ])('cannot %s', async (_label, sql) => {
    await expectRejected(backup.query(sql), INSUFFICIENT_PRIVILEGE);
  });
});

describe('ownership enforced by the database', () => {
  it("rejects an entry that references another owner's tracker", async () => {
    const alice = await createOwner('alice');
    const mallory = await createOwner('mallory');
    const aliceTracker = await db.tracker.create({ data: trackerData(alice) });

    await expectRejected(
      db.entry.create({
        data: entryData({ ...aliceTracker, ownerId: mallory }, { numericValue: '1' }),
      }),
      FOREIGN_KEY_VIOLATION,
    );
  });

  it('rejects moving an entry to another owner', async () => {
    const alice = await createOwner('alice2');
    const mallory = await createOwner('mallory2');
    const tracker = await db.tracker.create({ data: trackerData(alice) });
    const entry = await db.entry.create({ data: entryData(tracker, { numericValue: '1' }) });

    await expectRejected(
      db.entry.update({ where: { id: entry.id }, data: { ownerId: mallory } }),
      FOREIGN_KEY_VIOLATION,
    );
  });

  it('refuses to delete an owner who still has diary data', async () => {
    const owner = await createOwner('restrict');
    const tracker = await db.tracker.create({ data: trackerData(owner) });
    await db.entry.create({ data: entryData(tracker, { numericValue: '1' }) });

    await expectRejected(db.user.delete({ where: { id: owner } }), FOREIGN_KEY_VIOLATION);
    expect(await db.entry.count({ where: { ownerId: owner } })).toBe(1);
  });

  it('removes sessions and credentials together with their user', async () => {
    const owner = await createOwner('cascade');
    await db.session.create({
      data: { userId: owner, token: randomUUID(), expiresAt: new Date(Date.now() + 60_000) },
    });
    await db.account.create({
      data: { userId: owner, providerId: 'credential', accountId: owner },
    });
    await db.user.delete({ where: { id: owner } });
    expect(await db.session.count({ where: { userId: owner } })).toBe(0);
    expect(await db.account.count({ where: { userId: owner } })).toBe(0);
  });
});

describe('tracker constraints', () => {
  it('allows one tracker per built-in key and owner', async () => {
    const alice = await createOwner('builtin-a');
    const bob = await createOwner('builtin-b');
    const weight = { kind: 'numeric', builtinKey: 'weight', unit: 'kg' } as const;

    await db.tracker.create({ data: trackerData(alice, weight) });
    await expectRejected(db.tracker.create({ data: trackerData(alice, weight) }), UNIQUE_VIOLATION);
    // Another owner has their own built-in tracker ...
    await db.tracker.create({ data: trackerData(bob, weight) });
    // ... and custom trackers are not limited.
    await db.tracker.create({ data: trackerData(alice) });
    await db.tracker.create({ data: trackerData(alice) });
  });

  it.each([
    ['a built-in key with the wrong kind', { kind: 'count', builtinKey: 'weight' }],
    ['a custom blood pressure tracker', { kind: 'blood_pressure' }],
    ['an empty name', { name: '' }],
    ['an over-long name', { name: 'x'.repeat(101) }],
    ['an over-long unit', { unit: 'x'.repeat(33) }],
    ['a negative display precision', { displayPrecision: -1 }],
    ['an excessive display precision', { displayPrecision: 7 }],
    ['inverted input bounds', { inputMin: '10', inputMax: '5' }],
    ['a version below 1', { version: 0 }],
  ] as const)('rejects %s', async (_label, overrides) => {
    const owner = await createOwner('tracker-check');
    await expectRejected(
      db.tracker.create({ data: trackerData(owner, overrides) }),
      CHECK_VIOLATION,
    );
  });

  it('does not let a tracker change its kind once it has entries', async () => {
    const owner = await createOwner('kind');
    const tracker = await db.tracker.create({ data: trackerData(owner) });
    await db.entry.create({ data: entryData(tracker, { numericValue: '1' }) });

    await expectRejected(
      db.tracker.update({ where: { id: tracker.id }, data: { kind: 'count' } }),
      FOREIGN_KEY_VIOLATION,
    );
  });
});

describe('entry constraints', () => {
  let owner: string;
  let numeric: { id: string; ownerId: string; kind: 'numeric' };
  let bloodPressure: { id: string; ownerId: string; kind: 'blood_pressure' };
  let count: { id: string; ownerId: string; kind: 'count' };
  let duration: { id: string; ownerId: string; kind: 'duration' };

  beforeAll(async () => {
    owner = await createOwner('entries');
    const create = async <K extends 'numeric' | 'blood_pressure' | 'count' | 'duration'>(
      kind: K,
      overrides: Partial<Prisma.TrackerUncheckedCreateInput> = {},
    ) => {
      const tracker = await db.tracker.create({ data: trackerData(owner, { kind, ...overrides }) });
      return { id: tracker.id, ownerId: owner, kind };
    };
    numeric = await create('numeric');
    bloodPressure = await create('blood_pressure', { builtinKey: 'blood_pressure' });
    count = await create('count');
    duration = await create('duration');
  });

  it('accepts one well-formed entry of every kind', async () => {
    await db.entry.create({ data: entryData(numeric, { numericValue: '82.45' }) });
    await db.entry.create({
      data: entryData(bloodPressure, {
        systolicMmhg: 128,
        diastolicMmhg: 82,
        pulseBpm: 64,
        arm: 'left',
        posture: 'sitting',
        measurementSessionId: randomUUID(),
      }),
    });
    await db.entry.create({
      data: entryData(bloodPressure, { systolicMmhg: 131, diastolicMmhg: 85 }),
    });
    await db.entry.create({ data: entryData(count, { countValue: 1 }) });
    await db.entry.create({ data: entryData(count, { countValue: 0 }) });
    await db.entry.create({ data: entryData(duration, { durationSeconds: 27_000 }) });
  });

  it('rejects an entry whose kind differs from its tracker', async () => {
    await expectRejected(
      db.entry.create({ data: entryData({ ...numeric, kind: 'count' }, { countValue: 1 }) }),
      FOREIGN_KEY_VIOLATION,
    );
  });

  it.each([
    [
      'a blood pressure entry without diastolic',
      () => entryData(bloodPressure, { systolicMmhg: 120 }),
    ],
    [
      'a blood pressure entry with a numeric value',
      () => entryData(bloodPressure, { systolicMmhg: 120, diastolicMmhg: 80, numericValue: '1' }),
    ],
    ['a numeric entry without a value', () => entryData(numeric)],
    [
      'a numeric entry with a count',
      () => entryData(numeric, { numericValue: '1', countValue: 1 }),
    ],
    ['a numeric entry with a pulse', () => entryData(numeric, { numericValue: '1', pulseBpm: 60 })],
    ['a count entry with a posture', () => entryData(count, { countValue: 1, posture: 'sitting' })],
    [
      'a duration entry with a count',
      () => entryData(duration, { durationSeconds: 60, countValue: 1 }),
    ],
    [
      'a zero systolic value',
      () => entryData(bloodPressure, { systolicMmhg: 0, diastolicMmhg: 80 }),
    ],
    [
      'an impossible pulse',
      () => entryData(bloodPressure, { systolicMmhg: 120, diastolicMmhg: 80, pulseBpm: 1000 }),
    ],
    ['a negative count', () => entryData(count, { countValue: -1 })],
    ['a negative duration', () => entryData(duration, { durationSeconds: -1 })],
    [
      'a UTC offset below -12:00',
      () => entryData(numeric, { numericValue: '1', originalUtcOffsetMinutes: -721 }),
    ],
    [
      'a UTC offset above +14:00',
      () => entryData(numeric, { numericValue: '1', originalUtcOffsetMinutes: 841 }),
    ],
    ['an empty time zone', () => entryData(numeric, { numericValue: '1', originalTimezone: '' })],
    ['an over-long note', () => entryData(numeric, { numericValue: '1', note: 'x'.repeat(4001) })],
    ['a version below 1', () => entryData(numeric, { numericValue: '1', version: 0 })],
  ])('rejects %s', async (_label, build) => {
    await expectRejected(db.entry.create({ data: build() }), CHECK_VIOLATION);
  });

  it('rejects a numeric value that does not fit numeric(18, 6) instead of rounding it away', async () => {
    await expectRejected(
      db.entry.create({ data: entryData(numeric, { numericValue: '1000000000000' }) }),
      ['22003', 'P2020', 'P2033', 'numeric field overflow'],
    );
  });
});

describe('fidelity', () => {
  it('stores and returns decimals exactly, without binary floating point', async () => {
    const owner = await createOwner('decimal');
    const tracker = await db.tracker.create({ data: trackerData(owner) });
    const values = ['0.1', '0.2', '82.45', '999999999999.999999', '0.000001'];
    for (const numericValue of values) {
      await db.entry.create({ data: entryData(tracker, { numericValue }) });
    }

    const stored = await db.entry.findMany({
      where: { trackerId: tracker.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(stored.map((entry) => entry.numericValue?.toString())).toEqual(values);

    // 0.1 + 0.2 is exactly 0.3 in the database (it is 0.30000000000000004 as a double).
    const { rows } = await app.query<{ sum: string }>(
      `SELECT (sum(numeric_value) FILTER (WHERE numeric_value < 1))::text AS sum FROM entries WHERE tracker_id = $1`,
      [tracker.id],
    );
    expect(rows[0]?.sum).toBe('0.300001');
  });

  it('keeps the measurement instant, original time zone and offset independently', async () => {
    const owner = await createOwner('time');
    const tracker = await db.tracker.create({ data: trackerData(owner) });

    // 02:30 local time does not exist in Vienna on 2026-03-29 (DST starts);
    // the instant is still stored exactly and the original context is kept.
    const beforeDst = await db.entry.create({
      data: entryData(tracker, {
        numericValue: '1',
        occurredAt: new Date('2026-03-29T00:59:59.999Z'),
        originalUtcOffsetMinutes: 60,
      }),
    });
    const afterDst = await db.entry.create({
      data: entryData(tracker, {
        numericValue: '1',
        occurredAt: new Date('2026-03-29T01:00:00.000Z'),
        originalUtcOffsetMinutes: 120,
      }),
    });
    const elsewhere = await db.entry.create({
      data: entryData(tracker, {
        numericValue: '1',
        occurredAt: new Date('2026-03-29T01:00:00.001Z'),
        originalTimezone: 'Asia/Kathmandu',
        originalUtcOffsetMinutes: 345,
      }),
    });

    const read = (id: string) => db.entry.findUniqueOrThrow({ where: { id } });
    expect((await read(beforeDst.id)).occurredAt.toISOString()).toBe('2026-03-29T00:59:59.999Z');
    expect((await read(afterDst.id)).occurredAt.toISOString()).toBe('2026-03-29T01:00:00.000Z');
    const kathmandu = await read(elsewhere.id);
    expect(kathmandu.occurredAt.toISOString()).toBe('2026-03-29T01:00:00.001Z');
    expect(kathmandu.originalTimezone).toBe('Asia/Kathmandu');
    expect(kathmandu.originalUtcOffsetMinutes).toBe(345);

    // The stored instant does not depend on the session time zone.
    const { rows } = await app.query<{ utc: string }>(
      `SELECT to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS utc FROM entries WHERE id = $1`,
      [afterDst.id],
    );
    expect(rows[0]?.utc).toBe('2026-03-29T01:00:00.000Z');
  });

  it('stores e-mail addresses lower-cased so that uniqueness ignores case', async () => {
    await expectRejected(
      db.user.create({ data: { name: 'Upper', email: 'Upper.Case@example.test' } }),
      CHECK_VIOLATION,
    );
  });
});
