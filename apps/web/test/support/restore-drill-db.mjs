import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import pg from 'pg';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const [operation, ownerId, bloodPressureTrackerId] = process.argv.slice(2);
const databaseUrl = process.env['DATABASE_URL'];
const rolePrivilegeMatrix = JSON.parse(
  readFileSync(
    path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../../../infra/postgres/role-privileges.matrix.json',
    ),
    'utf8',
  ),
);
const tablePrivileges = [
  'SELECT',
  'INSERT',
  'UPDATE',
  'DELETE',
  'TRUNCATE',
  'REFERENCES',
  'TRIGGER',
];
const optionalRolePrivilegeMatrix = {
  backup_upgrade_probe: {
    ownhealth_migrator: tablePrivileges,
    ownhealth_app: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
    ownhealth_backup: ['SELECT'],
  },
};

if (!databaseUrl) {
  process.stderr.write('Restore drill database URL is missing.\n');
  process.exit(1);
}

const client = new pg.Client({ connectionString: databaseUrl });
let connected = false;

async function seed(owner, tracker) {
  await client.query(
    `UPDATE user_settings SET time_zone = 'America/New_York', weight_unit = 'lb',
       height_unit = 'ft_in', units_source = 'user', version = 2 WHERE owner_id = $1::uuid`,
    [owner],
  );
  await client.query(
    `UPDATE user_profiles SET height_cm = '171.450', sex = 'prefer_not_to_say',
       version = 2 WHERE owner_id = $1::uuid`,
    [owner],
  );
  const dstEntries = [
    {
      id: randomUUID(),
      occurredAt: '2026-10-25T00:30:00.000Z',
      offset: 120,
      systolic: 126,
      diastolic: 82,
      note: 'Synthetic repeated autumn hour, UTC+02:00',
    },
    {
      id: randomUUID(),
      occurredAt: '2026-10-25T01:30:00.000Z',
      offset: 60,
      systolic: 128,
      diastolic: 84,
      note: 'Synthetic repeated autumn hour, UTC+01:00',
    },
  ];

  for (const entry of dstEntries) {
    await client.query(
      `INSERT INTO entries (
        id, owner_id, tracker_id, kind, occurred_at, original_timezone,
        original_utc_offset_minutes, systolic_mmhg, diastolic_mmhg,
        pulse_bpm, arm, posture, note
      ) VALUES (
        $1::uuid, $2::uuid, $3::uuid, 'blood_pressure', $4::timestamptz,
        'Europe/Vienna', $5, $6, $7, 64, 'left', 'sitting', $8
      )`,
      [
        entry.id,
        owner,
        tracker,
        entry.occurredAt,
        entry.offset,
        entry.systolic,
        entry.diastolic,
        entry.note,
      ],
    );
  }

  const numericTrackerId = randomUUID();
  await client.query(
    `INSERT INTO trackers (id, owner_id, kind, name, unit, display_precision)
     VALUES ($1::uuid, $2::uuid, 'numeric', 'Synthetic decimal restore fixture', 'unit', 6)`,
    [numericTrackerId, owner],
  );
  await client.query(
    `INSERT INTO entries (
       id, owner_id, tracker_id, kind, occurred_at, original_timezone,
       original_utc_offset_minutes, numeric_value, note
     ) VALUES (
       $1::uuid, $2::uuid, $3::uuid, 'numeric', '2026-10-25T02:15:00.000Z',
       'Europe/Vienna', 60, '123456789012.340006', 'Synthetic exact decimal'
     )`,
    [randomUUID(), owner, numericTrackerId],
  );
}

async function snapshot(owner) {
  const [
    trackers,
    entries,
    sessions,
    identities,
    entryReceipts,
    trackerReceipts,
    settings,
    profile,
  ] = await Promise.all([
    client.query(
      `SELECT id, owner_id, kind, builtin_key, name, unit, display_precision,
              input_min::text, input_max::text, config_schema_version, archived_at,
              version, created_at, updated_at
         FROM trackers WHERE owner_id = $1::uuid ORDER BY id`,
      [owner],
    ),
    client.query(
      `SELECT id, owner_id, tracker_id, kind, occurred_at, original_timezone,
              original_utc_offset_minutes, value_schema_version, systolic_mmhg,
              diastolic_mmhg, pulse_bpm, arm, posture, numeric_value::text,
              count_value, duration_seconds, note, measurement_session_id,
              version, created_at, updated_at, deleted_at
         FROM entries WHERE owner_id = $1::uuid ORDER BY id`,
      [owner],
    ),
    client.query('SELECT count(*)::int AS count FROM browser_sessions WHERE user_id = $1::uuid', [
      owner,
    ]),
    client.query(
      'SELECT * FROM mutation_identities WHERE owner_id = $1::uuid ORDER BY mutation_id',
      [owner],
    ),
    client.query('SELECT * FROM mutation_receipts WHERE owner_id = $1::uuid ORDER BY mutation_id', [
      owner,
    ]),
    client.query(
      'SELECT * FROM tracker_mutation_receipts WHERE owner_id = $1::uuid ORDER BY mutation_id',
      [owner],
    ),
    client.query('SELECT * FROM user_settings WHERE owner_id = $1::uuid', [owner]),
    client.query('SELECT * FROM user_profiles WHERE owner_id = $1::uuid', [owner]),
  ]);
  return {
    trackers: trackers.rows,
    entries: entries.rows,
    identities: identities.rows,
    entryReceipts: entryReceipts.rows,
    trackerReceipts: trackerReceipts.rows,
    settings: settings.rows,
    profile: profile.rows,
    sessionCount: sessions.rows[0].count,
  };
}

async function assertRuntimeBoundaries() {
  for (const sql of [
    'CREATE TABLE public.restore_drill_ddl_probe (id integer)',
    'SELECT * FROM _prisma_migrations',
  ]) {
    const error = await client.query(sql).then(
      () => null,
      (reason) => reason,
    );
    if (!error || error.code !== '42501') {
      throw new Error('Runtime role database boundary check failed.');
    }
  }

  const { rows: tableRows } = await client.query(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename`,
  );
  const actualTables = tableRows.map((row) => row.tablename);
  const expectedTables = new Set(Object.keys(rolePrivilegeMatrix));
  const optionalTables = new Set(Object.keys(optionalRolePrivilegeMatrix));
  const unexpectedTables = actualTables.filter(
    (table) => !expectedTables.has(table) && !optionalTables.has(table),
  );
  if (unexpectedTables.length > 0) {
    throw new Error('Role-privilege matrix table list is out of sync with the database schema.');
  }
  const missingTables = [...expectedTables].filter((table) => !actualTables.includes(table));
  if (missingTables.length > 0) {
    throw new Error('Role-privilege matrix table list is out of sync with the database schema.');
  }

  for (const table of actualTables) {
    const expectedByRole = rolePrivilegeMatrix[table] ?? optionalRolePrivilegeMatrix[table];
    for (const role of ['ownhealth_migrator', 'ownhealth_app', 'ownhealth_backup']) {
      if (!Array.isArray(expectedByRole?.[role])) {
        throw new Error(`Missing privilege matrix entry for ${table}:${role}.`);
      }
      const expected = new Set(expectedByRole[role]);
      for (const privilege of tablePrivileges) {
        const { rows } = await client.query('SELECT has_table_privilege($1, $2, $3) AS allowed', [
          role,
          `public.${table}`,
          privilege,
        ]);
        if (rows[0].allowed !== expected.has(privilege)) {
          throw new Error(`Role privilege mismatch for ${role} on ${table} (${privilege}).`);
        }
      }
    }
  }
}

async function main() {
  await client.connect();
  connected = true;
  if (operation === 'seed-dst') {
    if (!uuidPattern.test(ownerId ?? '') || !uuidPattern.test(bloodPressureTrackerId ?? '')) {
      throw new Error('Invalid restore drill fixture identifiers.');
    }
    await seed(ownerId, bloodPressureTrackerId);
    process.stdout.write('seeded\n');
    return;
  }
  if (operation === 'snapshot') {
    if (!uuidPattern.test(ownerId ?? '')) {
      throw new Error('Invalid restore drill fixture identifier.');
    }
    process.stdout.write(`${JSON.stringify(await snapshot(ownerId))}\n`);
    return;
  }
  if (operation === 'assert-runtime') {
    await assertRuntimeBoundaries();
    process.stdout.write('verified\n');
    return;
  }
  throw new Error('Unknown restore drill database operation.');
}

main()
  .catch(() => {
    process.stderr.write('Restore drill database operation failed.\n');
    process.exitCode = 1;
  })
  .finally(async () => {
    if (connected) await client.end();
  });
