-- OwnHealth initial schema.
--
-- Generated with:
--   prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script
-- then extended by hand with the section "Hand-written constraints" at the
-- end of this file (CHECK constraints and privileges cannot be expressed in
-- schema.prisma). The generated `CREATE SCHEMA IF NOT EXISTS "public"`
-- statement was removed: the schema always exists and the migration role
-- should not need to create schemas.

-- CreateEnum
CREATE TYPE "tracker_kind" AS ENUM ('blood_pressure', 'numeric', 'count', 'duration');

-- CreateEnum
CREATE TYPE "builtin_tracker" AS ENUM ('blood_pressure', 'cigarettes', 'weight', 'sleep_duration', 'coffee');

-- CreateEnum
CREATE TYPE "blood_pressure_arm" AS ENUM ('left', 'right');

-- CreateEnum
CREATE TYPE "blood_pressure_posture" AS ENUM ('sitting', 'standing', 'lying');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "browser_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "token" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "browser_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" TEXT NOT NULL,
    "provider_id" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "access_token" TEXT,
    "refresh_token" TEXT,
    "id_token" TEXT,
    "access_token_expires_at" TIMESTAMPTZ(3),
    "refresh_token_expires_at" TIMESTAMPTZ(3),
    "scope" TEXT,
    "password" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_verifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trackers" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "kind" "tracker_kind" NOT NULL,
    "builtin_key" "builtin_tracker",
    "name" TEXT NOT NULL,
    "unit" TEXT,
    "display_precision" SMALLINT,
    "input_min" DECIMAL(18,6),
    "input_max" DECIMAL(18,6),
    "config_schema_version" SMALLINT NOT NULL DEFAULT 1,
    "archived_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "trackers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "entries" (
    "id" UUID NOT NULL,
    "owner_id" UUID NOT NULL,
    "tracker_id" UUID NOT NULL,
    "kind" "tracker_kind" NOT NULL,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "original_timezone" TEXT NOT NULL,
    "original_utc_offset_minutes" SMALLINT NOT NULL,
    "value_schema_version" SMALLINT NOT NULL DEFAULT 1,
    "systolic_mmhg" SMALLINT,
    "diastolic_mmhg" SMALLINT,
    "pulse_bpm" SMALLINT,
    "arm" "blood_pressure_arm",
    "posture" "blood_pressure_posture",
    "numeric_value" DECIMAL(18,6),
    "count_value" INTEGER,
    "duration_seconds" INTEGER,
    "note" TEXT,
    "measurement_session_id" UUID,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "browser_sessions_token_key" ON "browser_sessions"("token");

-- CreateIndex
CREATE INDEX "browser_sessions_user_id_idx" ON "browser_sessions"("user_id");

-- CreateIndex
CREATE INDEX "browser_sessions_expires_at_idx" ON "browser_sessions"("expires_at");

-- CreateIndex
CREATE INDEX "auth_accounts_user_id_idx" ON "auth_accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_accounts_provider_id_account_id_key" ON "auth_accounts"("provider_id", "account_id");

-- CreateIndex
CREATE INDEX "auth_verifications_identifier_idx" ON "auth_verifications"("identifier");

-- CreateIndex
CREATE INDEX "trackers_owner_id_archived_at_idx" ON "trackers"("owner_id", "archived_at");

-- CreateIndex
CREATE UNIQUE INDEX "trackers_id_owner_id_kind_key" ON "trackers"("id", "owner_id", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "trackers_owner_id_builtin_key_key" ON "trackers"("owner_id", "builtin_key");

-- CreateIndex
CREATE INDEX "entries_owner_id_tracker_id_occurred_at_id_idx" ON "entries"("owner_id", "tracker_id", "occurred_at" DESC, "id");

-- CreateIndex
CREATE INDEX "entries_owner_id_occurred_at_id_idx" ON "entries"("owner_id", "occurred_at" DESC, "id");

-- CreateIndex
CREATE INDEX "entries_owner_id_measurement_session_id_idx" ON "entries"("owner_id", "measurement_session_id");

-- AddForeignKey
ALTER TABLE "browser_sessions" ADD CONSTRAINT "browser_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_accounts" ADD CONSTRAINT "auth_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trackers" ADD CONSTRAINT "trackers_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "entries" ADD CONSTRAINT "entries_tracker_id_owner_id_kind_fkey" FOREIGN KEY ("tracker_id", "owner_id", "kind") REFERENCES "trackers"("id", "owner_id", "kind") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ===========================================================================
-- Hand-written constraints (reviewed SQL, not generated by Prisma)
-- ===========================================================================

-- E-mail addresses are stored lower-cased so that the unique index is
-- effectively case-insensitive.
ALTER TABLE "users"
  ADD CONSTRAINT "users_email_lowercase_check" CHECK ("email" = lower("email")),
  ADD CONSTRAINT "users_email_length_check" CHECK (char_length("email") BETWEEN 3 AND 254),
  ADD CONSTRAINT "users_name_length_check" CHECK (char_length("name") BETWEEN 1 AND 200);

ALTER TABLE "trackers"
  ADD CONSTRAINT "trackers_name_length_check" CHECK (char_length("name") BETWEEN 1 AND 100),
  ADD CONSTRAINT "trackers_unit_length_check" CHECK ("unit" IS NULL OR char_length("unit") BETWEEN 1 AND 32),
  ADD CONSTRAINT "trackers_display_precision_check" CHECK ("display_precision" IS NULL OR "display_precision" BETWEEN 0 AND 6),
  ADD CONSTRAINT "trackers_input_bounds_check" CHECK ("input_min" IS NULL OR "input_max" IS NULL OR "input_min" <= "input_max"),
  ADD CONSTRAINT "trackers_version_check" CHECK ("version" >= 1),
  ADD CONSTRAINT "trackers_config_schema_version_check" CHECK ("config_schema_version" >= 1),
  -- A built-in tracker always has the value shape defined for it.
  ADD CONSTRAINT "trackers_builtin_kind_check" CHECK (
    "builtin_key" IS NULL
    OR ("builtin_key" = 'blood_pressure' AND "kind" = 'blood_pressure')
    OR ("builtin_key" IN ('cigarettes', 'coffee') AND "kind" = 'count')
    OR ("builtin_key" = 'weight' AND "kind" = 'numeric')
    OR ("builtin_key" = 'sleep_duration' AND "kind" = 'duration')
  ),
  -- Custom trackers are numeric, count or duration; blood pressure is built in.
  -- IS DISTINCT FROM, not <>: a NULL builtin_key must fail this check.
  ADD CONSTRAINT "trackers_blood_pressure_builtin_check" CHECK (
    "kind" <> 'blood_pressure' OR "builtin_key" IS NOT DISTINCT FROM 'blood_pressure'::"builtin_tracker"
  );

ALTER TABLE "entries"
  ADD CONSTRAINT "entries_original_timezone_length_check" CHECK (char_length("original_timezone") BETWEEN 1 AND 64),
  -- UTC-12:00 .. UTC+14:00
  ADD CONSTRAINT "entries_original_utc_offset_check" CHECK ("original_utc_offset_minutes" BETWEEN -720 AND 840),
  ADD CONSTRAINT "entries_note_length_check" CHECK ("note" IS NULL OR char_length("note") <= 4000),
  ADD CONSTRAINT "entries_version_check" CHECK ("version" >= 1),
  ADD CONSTRAINT "entries_value_schema_version_check" CHECK ("value_schema_version" >= 1),
  -- Storage sanity limits, not clinical ranges. Readings are never clamped.
  ADD CONSTRAINT "entries_vital_sign_range_check" CHECK (
    ("systolic_mmhg" IS NULL OR ("systolic_mmhg" > 0 AND "systolic_mmhg" < 1000))
    AND ("diastolic_mmhg" IS NULL OR ("diastolic_mmhg" > 0 AND "diastolic_mmhg" < 1000))
    AND ("pulse_bpm" IS NULL OR ("pulse_bpm" > 0 AND "pulse_bpm" < 1000))
  ),
  ADD CONSTRAINT "entries_count_value_check" CHECK ("count_value" IS NULL OR "count_value" >= 0),
  ADD CONSTRAINT "entries_duration_seconds_check" CHECK ("duration_seconds" IS NULL OR "duration_seconds" >= 0),
  -- Exactly the value columns of the entry's kind are set; all others are NULL.
  ADD CONSTRAINT "entries_value_shape_check" CHECK (
    (
      "kind" = 'blood_pressure'
      AND "systolic_mmhg" IS NOT NULL AND "diastolic_mmhg" IS NOT NULL
      AND "numeric_value" IS NULL AND "count_value" IS NULL AND "duration_seconds" IS NULL
    )
    OR (
      "kind" = 'numeric'
      AND "numeric_value" IS NOT NULL
      AND "systolic_mmhg" IS NULL AND "diastolic_mmhg" IS NULL AND "pulse_bpm" IS NULL
      AND "arm" IS NULL AND "posture" IS NULL
      AND "count_value" IS NULL AND "duration_seconds" IS NULL
    )
    OR (
      "kind" = 'count'
      AND "count_value" IS NOT NULL
      AND "systolic_mmhg" IS NULL AND "diastolic_mmhg" IS NULL AND "pulse_bpm" IS NULL
      AND "arm" IS NULL AND "posture" IS NULL
      AND "numeric_value" IS NULL AND "duration_seconds" IS NULL
    )
    OR (
      "kind" = 'duration'
      AND "duration_seconds" IS NOT NULL
      AND "systolic_mmhg" IS NULL AND "diastolic_mmhg" IS NULL AND "pulse_bpm" IS NULL
      AND "arm" IS NULL AND "posture" IS NULL
      AND "numeric_value" IS NULL AND "count_value" IS NULL
    )
  );

-- The runtime role receives DML on new tables through default privileges
-- (see infra/postgres/initdb). It must not be able to read or rewrite the
-- migration history. The role is created by the deployment, so this is a
-- no-op where it does not exist.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ownhealth_app') THEN
    REVOKE ALL ON TABLE "_prisma_migrations" FROM ownhealth_app;
  END IF;
END
$$;
