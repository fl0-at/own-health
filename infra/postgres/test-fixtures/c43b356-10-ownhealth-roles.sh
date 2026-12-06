#!/bin/sh
# Creates the two application roles on first initialisation of the data
# directory. The official postgres image runs (or sources) this file once,
# while the server only listens on a local socket.
#
#   ownhealth_migrator  owns the schema objects; used only by `prisma migrate
#                       deploy` in the one-shot migrate container.
#   ownhealth_app       least-privilege runtime role of the web application:
#                       DML on tables, no DDL.
#
# Passwords come from the environment and are passed to psql as variables, so
# they are quoted by psql and never interpolated into SQL by the shell.

ownhealth_init_roles() (
  set -eu

  : "${OWNHEALTH_DB_MIGRATOR_PASSWORD:?OWNHEALTH_DB_MIGRATOR_PASSWORD must be set}"
  : "${OWNHEALTH_DB_APP_PASSWORD:?OWNHEALTH_DB_APP_PASSWORD must be set}"

  if [ "$OWNHEALTH_DB_MIGRATOR_PASSWORD" = "$OWNHEALTH_DB_APP_PASSWORD" ]; then
    echo "ownhealth: the migrator and app passwords must differ" >&2
    exit 1
  fi

  psql -v ON_ERROR_STOP=1 --no-psqlrc \
    --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
    -v db="$POSTGRES_DB" \
    -v migrator_password="$OWNHEALTH_DB_MIGRATOR_PASSWORD" \
    -v app_password="$OWNHEALTH_DB_APP_PASSWORD" <<'EOSQL'
CREATE ROLE ownhealth_migrator LOGIN PASSWORD :'migrator_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
CREATE ROLE ownhealth_app LOGIN PASSWORD :'app_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

-- Only the two application roles may connect to the application database.
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO ownhealth_migrator, ownhealth_app;

-- The migration role owns the schema and everything it creates in it.
ALTER SCHEMA public OWNER TO ownhealth_migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ownhealth_app;

-- Tables and sequences created by future migrations become usable by the
-- runtime role automatically; it never receives DDL privileges.
ALTER DEFAULT PRIVILEGES FOR ROLE ownhealth_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ownhealth_app;
ALTER DEFAULT PRIVILEGES FOR ROLE ownhealth_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO ownhealth_app;
EOSQL
)

ownhealth_init_roles
