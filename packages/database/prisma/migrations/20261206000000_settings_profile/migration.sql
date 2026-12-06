BEGIN;

CREATE TABLE "user_settings" (
  "owner_id" UUID PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "settings_schema_version" SMALLINT NOT NULL DEFAULT 1 CHECK ("settings_schema_version" = 1),
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" >= 1),
  "time_zone" TEXT NOT NULL DEFAULT 'Europe/Vienna'
    CHECK (length("time_zone") BETWEEN 1 AND 64 AND
      "time_zone" ~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)*$'),
  "weight_unit" TEXT NOT NULL DEFAULT 'kg' CHECK ("weight_unit" IN ('kg', 'lb')),
  "height_unit" TEXT NOT NULL DEFAULT 'cm' CHECK ("height_unit" IN ('cm', 'ft_in')),
  "units_source" TEXT NOT NULL DEFAULT 'default'
    CHECK ("units_source" IN ('default', 'inferred', 'user')),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "user_profiles" (
  "owner_id" UUID PRIMARY KEY REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "profile_schema_version" SMALLINT NOT NULL DEFAULT 1 CHECK ("profile_schema_version" = 1),
  "version" INTEGER NOT NULL DEFAULT 1 CHECK ("version" >= 1),
  "height_cm" NUMERIC(6, 3) CHECK ("height_cm" > 0 AND "height_cm" <> 'NaN'::numeric),
  "sex" TEXT CHECK ("sex" IN ('female', 'male', 'diverse', 'prefer_not_to_say')),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON "user_settings", "user_profiles" FROM ownhealth_app;

CREATE FUNCTION ownhealth_ensure_owner_settings(owner_uuid UUID) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "user_settings" ("owner_id") VALUES (owner_uuid) ON CONFLICT DO NOTHING;
  INSERT INTO "user_profiles" ("owner_id") VALUES (owner_uuid) ON CONFLICT DO NOTHING;
END
$$;

CREATE FUNCTION ownhealth_provision_owner_settings() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM ownhealth_ensure_owner_settings(NEW."id");
  RETURN NEW;
END
$$;

CREATE TRIGGER "users_provision_settings"
AFTER INSERT ON "users" FOR EACH ROW EXECUTE FUNCTION ownhealth_provision_owner_settings();

SELECT ownhealth_ensure_owner_settings("id") FROM "users";
COMMIT;
