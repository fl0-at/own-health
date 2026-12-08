import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import pg from 'pg';

const databaseDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const prisma = path.join(databaseDir, 'node_modules', 'prisma', 'build', 'index.js');
const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error('A throwaway migration database is required.');

function migrate(...args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [prisma, 'migrate', ...args], {
      cwd: databaseDir,
      env: process.env,
      stdio: 'inherit',
    });
    child.once('error', reject);
    child.once('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Prisma migrate ${args[0]} failed with exit ${code}.`));
    });
  });
}

const client = new pg.Client({ connectionString: url });
const owners = Array.from({ length: 3 }, () => randomUUID());
const trackers = [randomUUID(), randomUUID()];
const sessionId = randomUUID();
const sensitive = [
  'occurred_at',
  'original_timezone',
  'original_utc_offset_minutes',
  'systolic_mmhg',
  'diastolic_mmhg',
  'pulse_bpm',
  'arm',
  'posture',
  'numeric_value',
  'count_value',
  'duration_seconds',
  'note',
  'measurement_session_id',
];

try {
  await client.connect();
  const tables = await client.query(
    "SELECT count(*)::int AS count FROM pg_catalog.pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')",
  );
  assert.equal(tables.rows[0].count, 0, 'Seeded upgrade requires a completely empty database.');
  // Resolve first so the legacy SQL can revoke access to Prisma's migration table.
  await migrate('resolve', '--applied', '20261124170000_init');
  await client.query(
    await readFile(
      path.join(databaseDir, 'prisma', 'migrations', '20261124170000_init', 'migration.sql'),
      'utf8',
    ),
  );

  for (const [index, owner] of owners.entries()) {
    await client.query('INSERT INTO users (id, name, email) VALUES ($1, $2, $3)', [
      owner,
      `Synthetic owner ${index}`,
      `upgrade-${owner}@example.test`,
    ]);
  }
  for (const [index, tracker] of trackers.entries()) {
    await client.query(
      `INSERT INTO trackers (id, owner_id, kind, builtin_key, name, unit, version)
       VALUES ($1, $2, 'blood_pressure', 'blood_pressure', $3, 'mmHg', 4)`,
      [tracker, owners[index], `Existing BP ${index}`],
    );
  }
  const fixtures = [
    {
      owner: 0,
      instant: '2026-10-25T00:30:00.123Z',
      offset: 120,
      pulse: 66,
      arm: 'left',
      posture: 'sitting',
      note: 'Synthetic first occurrence',
      session: sessionId,
      version: 3,
      deleted: false,
    },
    {
      owner: 0,
      instant: '2026-10-25T01:30:00.987Z',
      offset: 60,
      pulse: null,
      arm: null,
      posture: null,
      note: null,
      session: null,
      version: 7,
      deleted: false,
    },
    {
      owner: 1,
      instant: '2026-04-15T10:34:56.456Z',
      offset: 120,
      pulse: 70,
      arm: 'right',
      posture: 'standing',
      note: 'Synthetic active',
      session: randomUUID(),
      version: 2,
      deleted: false,
    },
    {
      owner: 0,
      instant: '2026-05-01T10:00:00.001Z',
      offset: 120,
      pulse: 72,
      arm: 'right',
      posture: 'lying',
      note: 'Synthetic deleted',
      session: randomUUID(),
      version: 5,
      deleted: true,
    },
    {
      owner: 1,
      instant: '2026-05-02T10:00:00.002Z',
      offset: 120,
      pulse: null,
      arm: null,
      posture: null,
      note: null,
      session: null,
      version: 2,
      deleted: true,
    },
  ];
  for (const fixture of fixtures) {
    await client.query(
      `INSERT INTO entries
       (id, owner_id, tracker_id, kind, occurred_at, original_timezone,
        original_utc_offset_minutes, systolic_mmhg, diastolic_mmhg, pulse_bpm, arm,
        posture, note, measurement_session_id, version, created_at, updated_at, deleted_at)
       VALUES ($1, $2, $3, 'blood_pressure', $4, 'Europe/Vienna', $5, 128, 82,
         $6, $7, $8, $9, $10, $11, '2026-01-02T03:04:05.123Z',
         '2026-11-01T03:04:05.456Z', $12)`,
      [
        randomUUID(),
        owners[fixture.owner],
        trackers[fixture.owner],
        fixture.instant,
        fixture.offset,
        fixture.pulse,
        fixture.arm,
        fixture.posture,
        fixture.note,
        fixture.session,
        fixture.version,
        fixture.deleted ? '2026-11-02T03:04:05.789Z' : null,
      ],
    );
  }
  const snapshot = () =>
    client
      .query(
        'SELECT to_jsonb(e) AS entry FROM entries e WHERE owner_id = ANY($1::uuid[]) ORDER BY id',
        [owners],
      )
      .then((result) => result.rows.map((row) => row.entry));
  const before = await snapshot();
  const priorTrackers = (
    await client.query(
      'SELECT to_jsonb(t) AS tracker FROM trackers t WHERE owner_id = ANY($1::uuid[]) ORDER BY id',
      [owners],
    )
  ).rows.map((row) => row.tracker);
  await migrate('deploy');
  for (const owner of owners) {
    const settings = await client.query(
      'SELECT settings_schema_version, time_zone, weight_unit, height_unit, units_source, locale, locale_source, version FROM user_settings WHERE owner_id = $1',
      [owner],
    );
    assert.deepEqual(settings.rows, [
      {
        settings_schema_version: 2,
        time_zone: 'Europe/Vienna',
        weight_unit: 'kg',
        height_unit: 'cm',
        units_source: 'default',
        locale: 'en',
        locale_source: 'default',
        version: 1,
      },
    ]);
    const profile = await client.query(
      'SELECT height_cm, sex, version FROM user_profiles WHERE owner_id = $1',
      [owner],
    );
    assert.deepEqual(profile.rows, [{ height_cm: null, sex: null, version: 1 }]);
  }
  const after = await snapshot();
  const expected = before.map((entry) => {
    if (entry.deleted_at === null) return entry;
    return { ...entry, ...Object.fromEntries(sensitive.map((column) => [column, null])) };
  });
  assert.deepEqual(after, expected, 'Active entries must be identical and tombstones scrubbed.');
  const afterTrackers = (
    await client.query(
      'SELECT to_jsonb(t) AS tracker FROM trackers t WHERE owner_id = ANY($1::uuid[]) ORDER BY id',
      [owners],
    )
  ).rows.map((row) => row.tracker);
  for (const tracker of priorTrackers)
    assert.deepEqual(
      afterTrackers.find((item) => item.id === tracker.id),
      tracker,
    );
  assert.equal(afterTrackers.length, 3);
  assert.deepEqual(
    afterTrackers
      .filter((item) => item.owner_id === owners[2] && item.builtin_key === 'blood_pressure')
      .map(({ name, version }) => ({ name, version })),
    [{ name: null, version: 2 }],
    'A provisioned built-in tracker keeps no English name after the upgrade.',
  );
  for (const owner of owners)
    await client.query('SELECT ownhealth_ensure_blood_pressure_tracker($1)', [owner]);
  assert.equal(
    (
      await client.query(
        'SELECT count(*)::int AS count FROM trackers WHERE owner_id = ANY($1::uuid[])',
        [owners],
      )
    ).rows[0].count,
    3,
  );

  await client.query('DELETE FROM entries WHERE owner_id = ANY($1::uuid[])', [owners]);
  await client.query('DELETE FROM trackers WHERE owner_id = ANY($1::uuid[])', [owners]);
  await client.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [owners]);
  process.stdout.write('Seeded old-schema upgrade verified; synthetic fixtures removed.\n');
} finally {
  await client.end();
}
