# ADR 0005: Initial diary schema

Status: accepted (2026-11-24). Initially schema-only; the blood-pressure web diary now
reads and writes these tables.

## Context

SPEC §6 suggests `trackers` and `entries` with a "type-specific validated payload". The
project owner chose **typed value columns** over a versioned JSONB payload. Synchronisation
(SPEC §7) is explicitly out of scope for this slice.

## Decision

### `trackers`

Client-generated `id`, `owner_id`, an immutable `kind` (`blood_pressure`, `numeric`, `count`,
`duration`), an optional `builtin_key`, `name`, typed configuration columns (`unit`,
`display_precision`, `input_min`, `input_max`), `config_schema_version`, `archived_at` and an
optimistic-concurrency `version`.

- One tracker per built-in key and owner.
- A built-in key implies its kind; blood pressure exists only as the built-in tracker.
- `unit` is the canonical storage unit (weight: kilograms). Display units are a later
  presentation concern.

### `entries`

Client-generated `id`, `owner_id`, `tracker_id`, a copy of the tracker `kind`, `occurred_at`
(UTC), `original_timezone` (IANA name), `original_utc_offset_minutes`, the value columns,
`note`, `measurement_session_id`, `version`, timestamps and `deleted_at`.

| Kind             | Columns                                                                   |
| ---------------- | ------------------------------------------------------------------------- |
| `blood_pressure` | `systolic_mmhg`, `diastolic_mmhg`, optional `pulse_bpm`, `arm`, `posture` |
| `numeric`        | `numeric_value numeric(18, 6)`                                            |
| `count`          | `count_value`                                                             |
| `duration`       | `duration_seconds`                                                        |

### Invariants enforced by PostgreSQL

- **Ownership:** the foreign key `(tracker_id, owner_id, kind)` references
  `trackers (id, owner_id, kind)`. An entry cannot point at another owner's tracker, cannot
  be moved to another owner, and cannot disagree with its tracker's kind. A tracker cannot
  change kind while it has entries.
- **Value shape:** a CHECK constraint requires exactly the columns of the entry's kind and
  NULL for all others.
- **Storage limits, not clinical ranges:** vital signs between 1 and 999, counts and
  durations non-negative, offset between −12:00 and +14:00, note at most 4000 characters.
  Readings are never clamped; a value outside `numeric(18, 6)` is rejected.
- Deleting a user who has diary data is refused (`ON DELETE RESTRICT`).

### Blood-pressure measurement-time updates

Ordinary value and context-field updates omit `measurementTime`; the service leaves the
stored UTC instant, original IANA timezone and offset untouched in the version-checked
write. An explicit `measurementTime` correction supplies a local date/time and an IANA
timezone together. The service resolves them, rejects ambiguous or nonexistent local
times, and replaces all three time fields. The browser identifies the timezone used for
the correction; merely displaying an entry in another timezone is not a correction.

`packages/domain` holds the same vocabulary and limits for the clients; an integration test
fails if the database enums drift from it.

## Deferred, deliberately

| Item                                                                                   | Milestone |
| -------------------------------------------------------------------------------------- | --------- |
| `user_settings` (report time zone, display units)                                      | 2         |
| Period representation for manually entered counts ("10 yesterday")                     | 2         |
| `devices`, `device_tokens`, `pairing_tokens`                                           | 4         |
| `mutation_receipts`, `change_log`, per-owner revision counter and the revision columns | 4         |
| Report, export and summary tables                                                      | 5         |

## Consequences

- A new value shape needs a migration (new columns and an extended CHECK), unlike a JSONB
  payload. In return the database, not only application code, guarantees typed values, and
  aggregation needs no casts.
- `value_schema_version` and `config_schema_version` exist so that the meaning of the
  columns can evolve explicitly.
- At acceptance the schema was unproven by application code. BP services now use it;
  later schema changes still require reviewed migrations.
