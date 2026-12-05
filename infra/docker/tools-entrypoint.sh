#!/bin/sh
# Entry point of the tools image.
#
#   migrate            apply committed migrations (prisma migrate deploy)
#   migrate-status     show the migration status
#   admin <args...>    administrative CLI: create-user, reset-password, revoke-sessions
set -eu

command="${1:-}"
[ "$#" -gt 0 ] && shift

case "$command" in
  migrate)
    cd /repo/packages/database
    node node_modules/prisma/build/index.js migrate deploy
    : "${MIGRATION_DATABASE_URL:?MIGRATION_DATABASE_URL must be set}"
    exec psql "$MIGRATION_DATABASE_URL" --no-psqlrc --set ON_ERROR_STOP=1 \
      --file /repo/infra/postgres/initdb/20-ownhealth-role-privileges.sql
    ;;
  migrate-status)
    cd /repo/packages/database
    exec node node_modules/prisma/build/index.js migrate status
    ;;
  admin)
    cd /repo/apps/web
    exec node node_modules/tsx/dist/cli.mjs --conditions=react-server src/cli/admin.ts "$@"
    ;;
  *)
    echo "Usage: migrate | migrate-status | admin <args...>" >&2
    exit 64
    ;;
esac
