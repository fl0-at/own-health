\set ON_ERROR_STOP on
\set ECHO none
\set VERBOSITY terse
\set SHOW_CONTEXT never

-- Suppress statement/error logging before reading or interpolating the password.
SET log_statement = 'none';
SET log_min_error_statement = 'panic';
SET log_duration = off;
SET log_min_duration_statement = -1;
SET log_min_duration_sample = -1;
SET log_transaction_sample_rate = 0;

\getenv backup_password OWNHEALTH_DB_BACKUP_PASSWORD
\if :{?backup_password}
SELECT length(:'backup_password') > 0 AS has_backup_password \gset
\else
\set has_backup_password false
\endif
\if :has_backup_password
\else
DO $$ BEGIN
  RAISE EXCEPTION 'OWNHEALTH_DB_BACKUP_PASSWORD must be set and non-empty; no role changes made.';
END $$;
\endif

BEGIN;
SELECT 'CREATE ROLE ownhealth_backup'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'ownhealth_backup') \gexec
ALTER ROLE ownhealth_backup LOGIN
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
SELECT format('ALTER ROLE ownhealth_backup PASSWORD %L', :'backup_password') \gexec
\unset backup_password
GRANT CONNECT ON DATABASE ownhealth TO ownhealth_backup;
GRANT USAGE ON SCHEMA public TO ownhealth_backup;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO ownhealth_backup;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ownhealth_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE ownhealth_migrator IN SCHEMA public
  GRANT SELECT ON TABLES TO ownhealth_backup;
ALTER DEFAULT PRIVILEGES FOR ROLE ownhealth_migrator IN SCHEMA public
  GRANT SELECT ON SEQUENCES TO ownhealth_backup;
COMMIT;
