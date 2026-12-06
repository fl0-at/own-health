# Backup and recovery

Backups use a PostgreSQL custom-format archive encrypted with age. The backup container
connects as the read-only `ownhealth_backup` role; the plaintext dump and PostgreSQL
password file exist only in its temporary filesystem. The host receives only the encrypted
archive and its SHA-256 sidecar. Keep the age identity separate from the backup directory.

The restore command verifies the checksum and decrypts before writing, refuses any database
with existing public objects, and restores in one transaction. It also excludes
`browser_sessions`, so no browser session survives a restore. Restore only into a new,
isolated Compose project; never point the procedure at the live deployment.
Restore reapplies role grants and revokes from
`infra/postgres/initdb/20-ownhealth-role-privileges.sql` (including the app
role's insert/select-only receipt restrictions), since archives omit database
grants.
For databases with the generic-entry migration, restore also provisions a missing
built-in blood-pressure tracker for each owner without changing existing trackers.

Before upgrading an older database to the generic-entry migration, verify an encrypted
backup. That migration clears measurement values, timestamps and notes from existing
deleted entries; the pre-upgrade backup is the recovery source for that discarded data.

## Prepare keys and storage

Install age on the operator workstation and generate a dedicated key:

```bash
age-keygen -o age-identity.txt
age-keygen -y age-identity.txt
chmod 600 age-identity.txt
```

In PowerShell:

```powershell
age-keygen -o "$HOME\ownhealth-age-identity.txt"
age-keygen -y "$HOME\ownhealth-age-identity.txt"
```

Keep the private identity in a protected location outside the repository and outside the
backup directory. Store the printed `age1...` recipient in `.env` as
`OWNHEALTH_AGE_RECIPIENT`. Never put the private identity in `.env`, a backup directory or a
source-control repository.

Create a protected backup directory outside the repository and set
`OWNHEALTH_BACKUP_DIR` in `.env` to its absolute path. On Linux, set
`OWNHEALTH_BACKUP_UID` and `OWNHEALTH_BACKUP_GID` to the owning UID/GID of that directory
and the age identity file (`id -u`, `id -g`). The defaults are `1000`. On Windows, use a
directory protected by your account's filesystem permissions; Docker Desktop applies the
host ACLs to bind mounts.

Set a unique random `OWNHEALTH_DB_BACKUP_PASSWORD` in `.env`, distinct from the other
database role passwords. Keep `.env` protected as it contains deployment credentials.

## Existing database volumes

The init script creates `ownhealth_backup` only when PostgreSQL initializes a new volume.
For a volume created before the backup role was added, run this upgrade before taking
the first backup. It is safe to repeat: it creates the role only if absent, sets its
password to the configured value, and reapplies read-only grants and default privileges
for objects created by `ownhealth_migrator`. It does not rerun initdb or modify diary rows.

1. Add a new random `OWNHEALTH_DB_BACKUP_PASSWORD` to `.env`. Do not reuse another role's
   password. This is also required in existing `.env` files: if it is missing or empty,
   the current Compose configuration fails before creating/recreating any containers.
   An already-running old database is not changed by that failure.
2. Recreate only the database container so its process receives the new environment value.
   The named data volume is preserved, but this briefly interrupts database access:

   ```bash
   docker compose --env-file .env -f infra/compose.yaml up -d --force-recreate --wait db
   ```

3. Run the reviewed [upgrade SQL](../../infra/postgres/upgrade-backup-role.sql) through
   the database service's existing superuser maintenance connection. The script
   updates/creates the backup role and reapplies the shared role-privilege
   policy SQL:

   ```bash
   docker compose --env-file .env -f infra/compose.yaml exec -T db \
     psql --username postgres --dbname ownhealth --no-psqlrc \
     < infra/postgres/upgrade-backup-role.sql
   ```

   PowerShell:

   ```powershell
   Get-Content -Raw infra\postgres\upgrade-backup-role.sql |
     docker compose --env-file .env -f infra\compose.yaml exec -T db `
       psql --username postgres --dbname ownhealth --no-psqlrc
   if ($LASTEXITCODE -ne 0) { throw 'Backup-role upgrade failed.' }
   ```

The database container's existing environment is not updated merely by editing `.env`, so
the recreation in step 2 is required before this SQL can read the new password. Do not use
`down --volumes`; it deletes the database.

The SQL reads the password from the container environment, not argv or host SQL input.
It disables statement/error SQL logging for this maintenance connection before handling
the password. If that environment value is missing or empty, it exits nonzero with an
explicit message and makes no role/grant changes. All role and grant changes are
transactional; any SQL error stops the upgrade and rolls them back. Fresh installations
still use the unchanged initdb procedure and need no upgrade.

## Create and verify a backup

From the repository root, run:

```bash
docker compose --env-file .env -f infra/compose.yaml \
  -f infra/compose.backup.yaml --profile backup run --build --rm backup
```

PowerShell:

```powershell
docker compose --env-file .env -f infra\compose.yaml `
  -f infra\compose.backup.yaml --profile backup run --build --rm backup
```

The command reports the encrypted filename. Verify its sidecar before copying or storing it:

```bash
backup_dir=/path/to/protected/ownhealth-backups
archive_name=ownhealth-20261125T020000000Z.dump.age
cd "$backup_dir"
sha256sum --check "$archive_name.sha256"
```

PowerShell:

```powershell
$backupDirectory = 'C:\path\to\protected\ownhealth-backups'
$archive = Join-Path $backupDirectory 'ownhealth-20261125T020000000Z.dump.age'
$manifest = Get-Content -Raw "$archive.sha256"
$expected = $manifest.Substring(0, 64)
$actual = (Get-FileHash -Algorithm SHA256 $archive).Hash.ToLowerInvariant()
if ($actual -ne $expected) { throw 'Backup checksum does not match.' }
```

The checksum detects accidental corruption; it does not authenticate a backup by itself.
Retain the archive, sidecar and private age identity according to your recovery policy, but
store the private identity separately (preferably offline or in a separate secure backup).
Scheduling, off-host replication and retention are operator responsibilities; OwnHealth does
not schedule or prune backups.

### Operator-managed schedule example

Build the backup image once with the manual command above, then schedule the same Compose
command without `--build`. Rebuild it after updating OwnHealth so the scheduled job uses the
current pinned tools and backup script. For example, a Unix cron entry for 02:00 host-local
time each day (replace the repository path):

```cron
0 2 * * * cd /srv/own-health && docker compose --env-file .env -f infra/compose.yaml -f infra/compose.backup.yaml --profile backup run --rm backup
```

On Windows, create a Task Scheduler task that runs `docker.exe` with these arguments and set
the task's **Start in** directory to the repository root:

```text
compose --env-file .env -f infra\compose.yaml -f infra\compose.backup.yaml --profile backup run --rm backup
```

Monitor the scheduler's exit code and verify newly created sidecars. Keep the backup
directory and identity protected, copy archives to a separate failure domain, and define a
retention period appropriate to your needs. There is no built-in scheduler, replication or
automatic deletion; do not prune the only known-good backup.

## Restore to a new project

Use a new, unique project name beginning with `ownhealth-restore-`, for example
`ownhealth-restore-20261125a`. Do not use the live project's name. Prepare a separate
`restore.env` outside the repository with:

- fresh, unique database passwords and a fresh `OWNHEALTH_AUTH_SECRET`;
- `OWNHEALTH_RECEIPT_HMAC_KEY`, obtained from separately protected configuration
  if old receipt retries must still match, or a fresh random key if not;
- the local hostname and an unused HTTPS port/origin;
- `OWNHEALTH_BACKUP_DIR` pointing to the directory containing the archive;
- `OWNHEALTH_AGE_IDENTITY_FILE` set to the absolute path of the matching private identity;
- the new project name in `OWNHEALTH_RESTORE_TARGET_PROJECT`;
- the exact confirmation `RESTORE <project-name>` in
  `OWNHEALTH_RESTORE_CONFIRMATION`.

Start from a copy of the deployment configuration, stored outside the repository and
protected with the same care as `.env`:

```bash
cp .env /secure/path/restore.env
chmod 600 /secure/path/restore.env
```

```powershell
Copy-Item .env 'C:\secure\restore.env'
```

Edit that copy with the fresh credentials, target hostname/port, backup directory, identity
path, project name and confirmation. On Windows, quote the confirmation value in the env
file, for example `OWNHEALTH_RESTORE_CONFIRMATION='RESTORE ownhealth-restore-20261125a'`.

The receipt key is never part of a database backup. A different key makes old
receipt retries fail closed and requires reconciliation of uncertain saves.
Archives taken before the HMAC migration still contain unkeyed receipt hashes:
protect or retire them according to the backup policy. Migration scrubs the
live receipt columns, but cannot erase old archives or PostgreSQL storage history.

On Linux, set the backup UID/GID in this file to the owner of the archive and age identity.
The restored user password hash is preserved, so you can sign in with the existing account
password. A fresh auth secret is safe: the old sessions are excluded and will not be valid.

Check the archive checksum first. Then run the one-shot restore, substituting the project
name and archive filename:

```bash
project=ownhealth-restore-20261125a
restore_env=/secure/path/restore.env
archive_name=ownhealth-20261125T020000000Z.dump.age
docker compose -p "$project" --env-file "$restore_env" \
  -f infra/compose.yaml -f infra/compose.restore.yaml --profile restore \
  run --build --rm restore "$archive_name"
```

PowerShell:

```powershell
$project = 'ownhealth-restore-20261125a'
$restoreEnv = 'C:\secure\restore.env'
$archiveName = 'ownhealth-20261125T020000000Z.dump.age'
docker compose -p $project --env-file $restoreEnv `
  -f infra\compose.yaml -f infra\compose.restore.yaml --profile restore `
  run --build --rm restore $archiveName
```

Only after the restore command succeeds, apply any newer migrations and start the target:

```bash
docker compose -p "$project" --env-file "$restore_env" \
  -f infra/compose.yaml up -d --build --wait
docker compose -p "$project" --env-file "$restore_env" \
  -f infra/compose.yaml run --rm migrate migrate-status
```

PowerShell:

```powershell
docker compose -p $project --env-file $restoreEnv `
  -f infra\compose.yaml up -d --build --wait
docker compose -p $project --env-file $restoreEnv `
  -f infra\compose.yaml run --rm migrate migrate-status
```

Trust the target's local certificate as described in [local HTTPS](./local-https.md), then
sign in and verify the restored data. Reset the account password with
`docker compose ... run --rm admin reset-password` if the old password is unavailable;
that command also revokes all sessions. To invalidate sessions without changing the
password, run `admin revoke-sessions`.

If restore fails, do not retry into a database that may have been modified. Discard only the
failed, isolated target project and its volumes, then use a different fresh project name.
Never use `down --volumes` against the live project. The restore script refuses non-empty
targets and runs PostgreSQL restoration transactionally, but the operator should still treat
any failed target as disposable.

## Recovery checklist

1. Locate a backup and its sidecar, then verify the checksum.
2. Locate the matching private age identity from its separate protected storage.
3. Prepare a new project name, unused HTTPS port and separate restore configuration.
4. Restore to that fresh project; do not stop, overwrite or remove the original project.
5. Start the recovered app, verify health, sign in and inspect representative diary data.
6. Confirm old sessions are invalid. Reset the password if it is unknown or may be exposed.
7. Keep the original deployment and backup until recovery is validated and the retention
   policy permits removal.

## Automated restore drill

`pnpm test:restore` creates uniquely named source and target Compose projects with synthetic
data, runs a real encrypted backup and restore, and removes only its own projects, volumes
and uniquely tagged images. It tests API/dashboard equivalence, exact decimal and repeated
DST-hour preservation, session invalidation, wrong/missing keys, corrupt archives and
non-empty-target refusal. It requires a working Docker Engine and never uses the operator's
live project or credentials. The source starts with the byte-for-byte pre-milestone roles
script from git commit `c43b356`, committed as
[`infra/postgres/test-fixtures/c43b356-10-ownhealth-roles.sh`](../../infra/postgres/test-fixtures/c43b356-10-ownhealth-roles.sh).
The drill checks its pinned SHA-256 before creating resources; it does not require git
history, so a shallow checkout works. It applies the existing migrations, checks missing/empty upgrade
passwords fail without changes, then runs the documented upgrade twice. It verifies
existing-table reads and denied writes/DDL, takes a real backup, applies a disposable
later migration as `ownhealth_migrator`, and verifies read-only table/sequence access.
The later table's synthetic data must survive the next backup and restore. The target
still uses the current fresh-install init script.

Failing Compose commands print their command, exit code and stderr with generated secrets
redacted. The missing/empty-password, denied-write, missing-key, wrong-key, corrupt-archive
and non-empty-target checks deliberately produce these diagnostics during a successful
drill; the final result must still be
`Restore drill passed` with exit code zero. If cleanup also fails, its error is reported
alongside, not instead of, the original failure.
