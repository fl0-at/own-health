-- Settings schema version 2: UI language (ADR 0012, SPEC Amendment A 17.4).
-- `locale` is meaningful only when `locale_source` is not 'default'. The CHECK accepts any
-- well-formed tag; the application additionally requires a shipped catalogue, because
-- languages are added by catalogue files, not by migrations.
BEGIN;

ALTER TABLE "user_settings"
  ADD COLUMN "locale" TEXT NOT NULL DEFAULT 'en'
    CONSTRAINT "user_settings_locale_check"
    CHECK (length("locale") BETWEEN 2 AND 35 AND "locale" ~ '^[a-z]{2,3}(-[A-Za-z0-9]{1,8})*$'),
  ADD COLUMN "locale_source" TEXT NOT NULL DEFAULT 'default'
    CONSTRAINT "user_settings_locale_source_check"
    CHECK ("locale_source" IN ('default', 'inferred', 'user'));

ALTER TABLE "user_settings" DROP CONSTRAINT "user_settings_settings_schema_version_check";
UPDATE "user_settings" SET "settings_schema_version" = 2;
ALTER TABLE "user_settings"
  ALTER COLUMN "settings_schema_version" SET DEFAULT 2,
  ADD CONSTRAINT "user_settings_settings_schema_version_check"
    CHECK ("settings_schema_version" = 2);

COMMIT;
