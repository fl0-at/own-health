# ADR 0010: Generic entries and shared mutation core

Status: accepted; milestone 2a was implemented and verified on 2026-11-29
(see `docs/STATUS.md`).

## Context

SPEC §§3.2, 5.1, 6, 7.1, 7.2 and 17.1 require typed, versioned entries,
optimistic concurrency and a shared mutation path. ADR 0005 chose typed
columns. Receipts must not retain health payloads. Period-count allocation
and mood labels and aggregation remain open under SPEC §17.7.

## Decision

Retain the common `entries` table and typed columns from ADR 0005. The
supported value shapes in 2a are blood pressure, numeric, count events and
duration. Period counts and ratings require their later tracker ADRs.
Measurement decimals are canonical strings on the wire and PostgreSQL
`numeric(18,6)`. Every input is validated against a strict schema selected by
kind and payload schema version.

The web mutation envelope carries a client-generated mutation UUID and entry
UUID, operation, base version and a typed payload. A shared server-side
transaction processes creates, updates and deletes. The HTTP method must
match the operation. Session ownership is supplied by the server, not the
request body. A base-version predicate prevents lost updates.

An append-only receipt is unique by owner and mutation UUID and stores only
the entry UUID, resulting version, outcome and request digest. A successful
retry returns the same result metadata; it never reconstructs an old health
payload. The browser reads the current entry separately when it needs it.
Reusing a mutation UUID with a different envelope is rejected. The app role
may select and insert receipts, not update or delete them; the backup role
may read them. Tracker writes use a separate equally minimal tracker receipt
with a tracker UUID instead of an entry UUID. An append-only identity table
reserves each owner/mutation UUID across both entity types. All three tables
are insert/select-only for the app. Receipts are retained indefinitely in this
milestone.

The digest is HMAC-SHA256 using a separate server-side 32-byte key from
`OWNHEALTH_RECEIPT_HMAC_KEY`, not stored in PostgreSQL or its backups. It covers the validated envelope and resource identity in a
deterministic key order. Optional nullable fields normalize omitted and null
to the same meaning before hashing; omitted or null update measurement time
means preserve the existing time. Restores reapply the app's receipt-table
restrictions because backup archives intentionally omit privileges.

On deletion, an entry retains its UUID, owner, tracker, kind, schema version,
entity version, creation/update metadata and deletion timestamp. Measurement
time, time-zone provenance, all values, context, session identifier and note
are cleared. Existing deleted rows are scrubbed during migration by explicit
owner approval; active rows are migrated losslessly. A verified pre-upgrade
backup is the only recovery source for scrubbed historical tombstone data.

Each account gets a BP tracker on the server at account creation. Existing
owners without one receive one in the migration and on restore. Existing
trackers are not changed. Generic cross-tracker
listing is bounded and owner-scoped; entry reads and mutations are nested
under their tracker. The BP dashboard remains a read-only specialized response in the generic tracker detail
route (ADR 0022). Its unused legacy route was retired in milestone 2b checkpoint 4
after recording raw/daily parity fixtures. This does not change the accepted status or
the verified milestone 2a mutation decisions.
Numeric, count and duration values outside configured tracker bounds require
`confirmUnusualValue: true` in the mutation payload; confirmed values are saved
unchanged. Blood-pressure validation and presentation remain unchanged.

The later sync milestone must add device identity, commit-ordered owner
revisions and change-log events to the same transaction. Before receipt or
tombstone pruning, it must define retry expiry and reconciliation so that
old requests cannot recreate deleted data.

The migration replacing unkeyed digests clears their verifiers while retaining
receipt identities and outcomes. Old retries are rejected, not replayed; they
require reconciliation. Key rotation has the same effect on receipts made with
the previous key, regardless of their age. This avoids duplicate application
but can interrupt an uncertain save. Earlier database backups and PostgreSQL
storage history can still contain unkeyed hashes. Protect and retain or retire
those copies under the operator's backup policy. Operations documentation
describes key generation and recovery.

## Adding a kind

At the appropriate milestone, first settle semantics in an ADR. Add a
reviewed migration with typed columns, database shape/range constraints and
appropriate indexes; then add the kind and explicit payload schema version
to the shared contracts and domain. Implement validation, mapping and
aggregation with shared fixtures, regenerate OpenAPI, and test fresh and
upgrade migrations, authorization, replay, and backup/restore. Do not treat
arbitrary JSON as validation or change an existing tracker's kind.
