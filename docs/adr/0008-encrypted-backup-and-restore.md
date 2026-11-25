# ADR 0008: Encrypted PostgreSQL backup and isolated restore

Status: accepted (2026-11-25)

## Context

SPEC §12 requires a documented, tested PostgreSQL backup and restore procedure. Database
rows include health data, password hashes and unhashed browser session tokens. Backups must
not expose plaintext archives or require the runtime application role to read all data.

## Decision

- Use PostgreSQL's custom-format `pg_dump`, produced by a dedicated `ownhealth_backup` role
  that can select tables and sequences but cannot write or perform DDL.
- Encrypt the archive with age using a public recipient. The private identity stays outside
  the repository and backup directory. The backup container keeps the plaintext dump and
  `PGPASSFILE` only in its temporary filesystem; only the encrypted archive and SHA-256
  sidecar reach the host.
- Restore only into a new Compose project with an empty database. Require an exact
  project-specific confirmation, validate the checksum and decrypt before any database
  writes, and restore in one PostgreSQL transaction as the migration role.
- Exclude `browser_sessions` table data from restore. Password reset and session revocation
  remain administrative CLI operations shared through server-side services.
- Exercise the procedure in a disposable two-project restore drill; never point the drill at
  a deployment `.env` or its project name.
- Existing volumes receive the backup role through a transactional, idempotent SQL
  upgrade run as the superuser through Compose `exec db`. Read the configured password
  from the container environment with SQL logging disabled for that connection; grant
  existing-object reads and migration-role default privileges. Keep fresh initdb unchanged.

## Consequences

- The operator is responsible for scheduling, retention, off-host storage, identity recovery
  and provisioning the backup role on volumes created before this change.
- A leaked archive and private identity expose the database contents. Encryption does not
  protect against a compromised host or a host administrator.
- A SHA-256 sidecar detects accidental corruption, not malicious replacement; age provides
  authenticated encryption.
- Restored sessions are invalidated even if the same authentication secret is retained.
  The restored account password hash remains usable.
