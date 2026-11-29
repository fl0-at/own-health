#!/bin/sh
set -eu
umask 077

: "${OWNHEALTH_DB_MIGRATOR_PASSWORD:?OWNHEALTH_DB_MIGRATOR_PASSWORD is required}"
: "${OWNHEALTH_RESTORE_TARGET_PROJECT:?OWNHEALTH_RESTORE_TARGET_PROJECT is required}"
: "${OWNHEALTH_RESTORE_ACTUAL_PROJECT:?OWNHEALTH_RESTORE_ACTUAL_PROJECT is required}"
: "${OWNHEALTH_RESTORE_CONFIRMATION:?OWNHEALTH_RESTORE_CONFIRMATION is required}"

case "$OWNHEALTH_RESTORE_TARGET_PROJECT" in
  ownhealth-restore-*) ;;
  *)
    echo "Restore target must use a new ownhealth-restore-* Compose project name." >&2
    exit 64
    ;;
esac

if [ "$OWNHEALTH_RESTORE_ACTUAL_PROJECT" != "$OWNHEALTH_RESTORE_TARGET_PROJECT" ]; then
  echo "Restore target does not match the active Compose project." >&2
  exit 64
fi

expected_confirmation="RESTORE ${OWNHEALTH_RESTORE_TARGET_PROJECT}"
if [ "$OWNHEALTH_RESTORE_CONFIRMATION" != "$expected_confirmation" ]; then
  echo "Restore confirmation does not match the target project." >&2
  exit 64
fi

name=${1:-}
case "$name" in
  ownhealth-*.dump.age) ;;
  *)
    echo "Pass the encrypted OwnHealth backup filename as the only argument." >&2
    exit 64
    ;;
esac
case "$name" in
  *..*|*/*|*\\*)
    echo "Backup filename contains an invalid path." >&2
    exit 64
    ;;
esac
if [ "$#" -ne 1 ]; then
  echo "Pass exactly one encrypted backup filename." >&2
  exit 64
fi

archive="/backups/${name}"
checksum="/backups/${name}.sha256"
if [ ! -f "$archive" ] || [ ! -f "$checksum" ] || [ ! -r /run/age/identity ]; then
  echo "Backup, checksum, or age identity is missing or unreadable." >&2
  exit 1
fi

checksum_line=$(cat "$checksum")
checksum_name=${checksum_line#*  }
checksum_digest=${checksum_line%%  *}
if [ "$checksum_name" != "$name" ] || [ "${#checksum_digest}" -ne 64 ]; then
  echo "Backup checksum manifest is invalid." >&2
  exit 1
fi
case "$checksum_digest" in
  *[!0123456789abcdef]*)
    echo "Backup checksum manifest is invalid." >&2
    exit 1
    ;;
esac
actual_line=$(sha256sum "$archive")
actual_digest=${actual_line%% *}
if [ "$checksum_digest" != "$actual_digest" ]; then
  echo "Encrypted backup checksum does not match." >&2
  exit 1
fi

dump=$(mktemp /tmp/ownhealth-restore-XXXXXX.dump)
pgpass=/tmp/pgpass
cleanup() {
  rm -f "$dump" "$pgpass" /tmp/archive.list /tmp/restore.list
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

printf 'db:5432:ownhealth:ownhealth_migrator:%s\n' "$OWNHEALTH_DB_MIGRATOR_PASSWORD" >"$pgpass"
chmod 0600 "$pgpass"
unset OWNHEALTH_DB_MIGRATOR_PASSWORD
export PGPASSFILE="$pgpass"

age --decrypt --identity /run/age/identity --output "$dump" "$archive"
pg_restore --list "$dump" >/tmp/archive.list
grep -Fq 'TABLE DATA public _prisma_migrations' /tmp/archive.list
grep -Fq 'TABLE public browser_sessions' /tmp/archive.list

existing_objects=$(
  psql --no-psqlrc --set ON_ERROR_STOP=1 --tuples-only --no-align \
    --host=db --port=5432 --username=ownhealth_migrator --no-password \
    --dbname=ownhealth \
    --command="SELECT count(*) FROM pg_catalog.pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p', 'v', 'm', 'S', 'f')"
)
if [ "$existing_objects" != "0" ]; then
  echo "Restore target is not empty; refusing to write to it." >&2
  exit 1
fi

grep -Fv 'TABLE DATA public browser_sessions' /tmp/archive.list >/tmp/restore.list
pg_restore \
  --use-list=/tmp/restore.list \
  --single-transaction \
  --exit-on-error \
  --no-owner \
  --no-acl \
  --role=ownhealth_migrator \
  --host=db \
  --port=5432 \
  --username=ownhealth_migrator \
  --no-password \
  --dbname=ownhealth \
  "$dump"

psql --no-psqlrc --set ON_ERROR_STOP=1 \
  --host=db --port=5432 --username=ownhealth_migrator --no-password \
  --dbname=ownhealth \
  --command='REVOKE ALL ON TABLE "_prisma_migrations" FROM ownhealth_app' \
  --command='GRANT SELECT ON ALL TABLES IN SCHEMA public TO ownhealth_backup' \
  --command='GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ownhealth_backup' \
  --command="DO \$\$ BEGIN
    IF to_regclass('public.mutation_identities') IS NOT NULL THEN
      REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.mutation_identities FROM ownhealth_app;
    END IF;
    IF to_regclass('public.mutation_receipts') IS NOT NULL THEN
      REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.mutation_receipts FROM ownhealth_app;
    END IF;
    IF to_regclass('public.tracker_mutation_receipts') IS NOT NULL THEN
      REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.tracker_mutation_receipts FROM ownhealth_app;
    END IF;
    IF to_regprocedure('public.ownhealth_ensure_blood_pressure_tracker(uuid)') IS NOT NULL THEN
      PERFORM public.ownhealth_ensure_blood_pressure_tracker(id) FROM public.users;
    END IF;
  END \$\$"

remaining_sessions=$(
  psql --no-psqlrc --set ON_ERROR_STOP=1 --tuples-only --no-align \
    --host=db --port=5432 --username=ownhealth_migrator --no-password \
    --dbname=ownhealth \
    --command='SELECT count(*) FROM browser_sessions'
)
applied_migrations=$(
  psql --no-psqlrc --set ON_ERROR_STOP=1 --tuples-only --no-align \
    --host=db --port=5432 --username=ownhealth_migrator --no-password \
    --dbname=ownhealth \
    --command='SELECT count(*) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL'
)
if [ "$remaining_sessions" != "0" ] || [ "$applied_migrations" = "0" ]; then
  echo "Restored database failed post-restore checks." >&2
  exit 1
fi

printf 'Restore completed in the isolated target; browser sessions were not restored.\n'
