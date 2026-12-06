\set ON_ERROR_STOP on
\set ECHO none
\set VERBOSITY terse
\set SHOW_CONTEXT never

DO $$
BEGIN
  IF to_regrole('ownhealth_migrator') IS NULL
    OR to_regrole('ownhealth_app') IS NULL THEN
    RAISE EXCEPTION 'OwnHealth roles are missing; role privileges were not applied.';
  END IF;
END
$$;

REVOKE ALL ON DATABASE ownhealth FROM PUBLIC;
GRANT CONNECT ON DATABASE ownhealth TO ownhealth_migrator, ownhealth_app;
DO $$
BEGIN
  IF to_regrole('ownhealth_backup') IS NOT NULL THEN
    EXECUTE 'GRANT CONNECT ON DATABASE ownhealth TO ownhealth_backup';
  END IF;
END
$$;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ownhealth_app;
DO $$
BEGIN
  IF to_regrole('ownhealth_backup') IS NOT NULL THEN
    EXECUTE 'GRANT USAGE ON SCHEMA public TO ownhealth_backup';
  END IF;
END
$$;

ALTER DEFAULT PRIVILEGES FOR ROLE ownhealth_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ownhealth_app;
ALTER DEFAULT PRIVILEGES FOR ROLE ownhealth_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO ownhealth_app;
DO $$
BEGIN
  IF to_regrole('ownhealth_backup') IS NOT NULL THEN
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ownhealth_migrator IN SCHEMA public
      GRANT SELECT ON TABLES TO ownhealth_backup';
    EXECUTE 'ALTER DEFAULT PRIVILEGES FOR ROLE ownhealth_migrator IN SCHEMA public
      GRANT SELECT ON SEQUENCES TO ownhealth_backup';
  END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ownhealth_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ownhealth_app;
DO $$
BEGIN
  IF to_regrole('ownhealth_backup') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT ON ALL TABLES IN SCHEMA public TO ownhealth_backup';
    EXECUTE 'GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO ownhealth_backup';
  END IF;
END
$$;

DO $$
DECLARE
  table_name text;
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON TABLE public."_prisma_migrations" FROM ownhealth_app;
  END IF;

  FOREACH table_name IN ARRAY ARRAY[
    'mutation_identities',
    'mutation_receipts',
    'tracker_mutation_receipts'
  ]
  LOOP
    IF to_regclass(format('public.%I', table_name)) IS NOT NULL THEN
      EXECUTE format('GRANT SELECT, INSERT ON TABLE public.%I TO ownhealth_app', table_name);
      EXECUTE format(
        'REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM ownhealth_app',
        table_name
      );
    END IF;
  END LOOP;
END
$$;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['user_settings', 'user_profiles']
  LOOP
    IF to_regclass(format('public.%I', table_name)) IS NOT NULL THEN
      EXECUTE format(
        'REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE public.%I FROM ownhealth_app',
        table_name
      );
    END IF;
  END LOOP;
END
$$;
