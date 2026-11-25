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
    exec node node_modules/prisma/build/index.js migrate deploy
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
