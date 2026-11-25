#!/bin/sh
set -eu
umask 077

: "${OWNHEALTH_DB_BACKUP_PASSWORD:?OWNHEALTH_DB_BACKUP_PASSWORD is required}"
: "${OWNHEALTH_AGE_RECIPIENT:?OWNHEALTH_AGE_RECIPIENT is required}"

backup_dir=/backups
if [ ! -d "$backup_dir" ] || [ ! -w "$backup_dir" ]; then
  echo "Backup directory is missing or not writable." >&2
  exit 1
fi

case "$OWNHEALTH_AGE_RECIPIENT" in
  age1*) ;;
  *)
    echo "OWNHEALTH_AGE_RECIPIENT is not a supported age recipient." >&2
    exit 64
    ;;
esac

stamp=$(date -u '+%Y%m%dT%H%M%S%NZ')
name="ownhealth-${stamp}.dump.age"
final="${backup_dir}/${name}"
partial="${backup_dir}/${name}.partial"
checksum="${backup_dir}/${name}.sha256"
checksum_partial="${checksum}.partial"
dump=$(mktemp /tmp/ownhealth-XXXXXX.dump)
pgpass=/tmp/pgpass
completed=0

cleanup() {
  rm -f "$dump" "$pgpass" /tmp/archive.list "$partial" "$checksum_partial"
  if [ "$completed" -ne 1 ]; then
    rm -f "$final" "$checksum"
  fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

if [ -e "$final" ] || [ -e "$checksum" ] || [ -e "$partial" ] || [ -e "$checksum_partial" ]; then
  echo "A backup with this name already exists; refusing to overwrite it." >&2
  exit 1
fi

printf 'db:5432:ownhealth:ownhealth_backup:%s\n' "$OWNHEALTH_DB_BACKUP_PASSWORD" >"$pgpass"
chmod 0600 "$pgpass"
unset OWNHEALTH_DB_BACKUP_PASSWORD
export PGPASSFILE="$pgpass"

pg_dump \
  --host=db \
  --port=5432 \
  --username=ownhealth_backup \
  --no-password \
  --format=custom \
  --no-owner \
  --no-acl \
  --file="$dump" \
  ownhealth

pg_restore --list "$dump" >/tmp/archive.list
grep -Fq 'TABLE DATA public browser_sessions' /tmp/archive.list
grep -Fq 'TABLE DATA public _prisma_migrations' /tmp/archive.list

age --encrypt --recipient "$OWNHEALTH_AGE_RECIPIENT" --output "$partial" "$dump"
chmod 0600 "$partial"

digest_line=$(sha256sum "$partial")
digest=${digest_line%% *}
printf '%s  %s\n' "$digest" "$partial" | sha256sum --check --status -
printf '%s  %s\n' "$digest" "$name" >"$checksum_partial"
mv "$partial" "$final"
mv "$checksum_partial" "$checksum"
chmod 0600 "$final" "$checksum"
(cd "$backup_dir" && sha256sum --check --status "$name.sha256")
completed=1

printf 'Encrypted backup created: %s\n' "$name"
