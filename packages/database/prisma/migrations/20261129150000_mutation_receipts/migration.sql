-- Tombstones retain identity, ownership, kind, schema and concurrency metadata,
-- but no measurement time, values, context or note.
BEGIN;
ALTER TABLE "entries"
  ALTER COLUMN "occurred_at" DROP NOT NULL,
  ALTER COLUMN "original_timezone" DROP NOT NULL,
  ALTER COLUMN "original_utc_offset_minutes" DROP NOT NULL;

ALTER TABLE "entries" DROP CONSTRAINT "entries_value_shape_check";

UPDATE "entries"
SET "occurred_at" = NULL,
    "original_timezone" = NULL,
    "original_utc_offset_minutes" = NULL,
    "systolic_mmhg" = NULL,
    "diastolic_mmhg" = NULL,
    "pulse_bpm" = NULL,
    "arm" = NULL,
    "posture" = NULL,
    "numeric_value" = NULL,
    "count_value" = NULL,
    "duration_seconds" = NULL,
    "note" = NULL,
    "measurement_session_id" = NULL
WHERE "deleted_at" IS NOT NULL;

ALTER TABLE "entries" ADD CONSTRAINT "entries_value_shape_check" CHECK (
  (
    "deleted_at" IS NOT NULL
    AND "occurred_at" IS NULL AND "original_timezone" IS NULL
    AND "original_utc_offset_minutes" IS NULL
    AND "systolic_mmhg" IS NULL AND "diastolic_mmhg" IS NULL
    AND "pulse_bpm" IS NULL AND "arm" IS NULL AND "posture" IS NULL
    AND "numeric_value" IS NULL AND "count_value" IS NULL
    AND "duration_seconds" IS NULL AND "note" IS NULL
    AND "measurement_session_id" IS NULL
  )
  OR (
    "deleted_at" IS NULL
    AND "occurred_at" IS NOT NULL AND "original_timezone" IS NOT NULL
    AND "original_utc_offset_minutes" IS NOT NULL
    AND (
      ("kind" = 'blood_pressure'
        AND "systolic_mmhg" IS NOT NULL AND "diastolic_mmhg" IS NOT NULL
        AND "numeric_value" IS NULL AND "count_value" IS NULL AND "duration_seconds" IS NULL)
      OR ("kind" = 'numeric' AND "numeric_value" IS NOT NULL
        AND "systolic_mmhg" IS NULL AND "diastolic_mmhg" IS NULL AND "pulse_bpm" IS NULL
        AND "arm" IS NULL AND "posture" IS NULL AND "count_value" IS NULL AND "duration_seconds" IS NULL)
      OR ("kind" = 'count' AND "count_value" IS NOT NULL
        AND "systolic_mmhg" IS NULL AND "diastolic_mmhg" IS NULL AND "pulse_bpm" IS NULL
        AND "arm" IS NULL AND "posture" IS NULL AND "numeric_value" IS NULL AND "duration_seconds" IS NULL)
      OR ("kind" = 'duration' AND "duration_seconds" IS NOT NULL
        AND "systolic_mmhg" IS NULL AND "diastolic_mmhg" IS NULL AND "pulse_bpm" IS NULL
        AND "arm" IS NULL AND "posture" IS NULL AND "numeric_value" IS NULL AND "count_value" IS NULL)
    )
  )
);

CREATE UNIQUE INDEX "entries_id_owner_id_key" ON "entries"("id", "owner_id");
CREATE UNIQUE INDEX "trackers_id_owner_id_key" ON "trackers"("id", "owner_id");

CREATE TABLE "mutation_identities" (
  "owner_id" UUID NOT NULL,
  "mutation_id" UUID NOT NULL,
  "entity_kind" TEXT NOT NULL,
  CONSTRAINT "mutation_identities_pkey" PRIMARY KEY ("owner_id", "mutation_id"),
  CONSTRAINT "mutation_identities_kind_check" CHECK ("entity_kind" IN ('entry', 'tracker')),
  CONSTRAINT "mutation_identities_owner_id_fkey" FOREIGN KEY ("owner_id")
    REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "mutation_receipts" (
  "owner_id" UUID NOT NULL,
  "mutation_id" UUID NOT NULL,
  "entry_id" UUID NOT NULL,
  "resulting_version" INTEGER NOT NULL,
  "outcome" TEXT NOT NULL,
  "request_digest" CHAR(64) NOT NULL,
  CONSTRAINT "mutation_receipts_pkey" PRIMARY KEY ("owner_id", "mutation_id"),
  CONSTRAINT "mutation_receipts_owner_id_fkey" FOREIGN KEY ("owner_id")
    REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "mutation_receipts_entry_id_owner_id_fkey" FOREIGN KEY ("entry_id", "owner_id")
    REFERENCES "entries"("id", "owner_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "mutation_receipts_owner_id_mutation_id_fkey" FOREIGN KEY ("owner_id", "mutation_id")
    REFERENCES "mutation_identities"("owner_id", "mutation_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "mutation_receipts_version_check" CHECK ("resulting_version" >= 1),
  CONSTRAINT "mutation_receipts_outcome_check" CHECK ("outcome" IN ('created', 'updated', 'deleted')),
  CONSTRAINT "mutation_receipts_digest_check" CHECK ("request_digest" ~ '^[0-9a-f]{64}$')
);

CREATE TABLE "tracker_mutation_receipts" (
  "owner_id" UUID NOT NULL,
  "mutation_id" UUID NOT NULL,
  "tracker_id" UUID NOT NULL,
  "resulting_version" INTEGER NOT NULL,
  "outcome" TEXT NOT NULL,
  "request_digest" CHAR(64) NOT NULL,
  CONSTRAINT "tracker_mutation_receipts_pkey" PRIMARY KEY ("owner_id", "mutation_id"),
  CONSTRAINT "tracker_mutation_receipts_owner_id_fkey" FOREIGN KEY ("owner_id")
    REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "tracker_mutation_receipts_tracker_id_owner_id_fkey" FOREIGN KEY ("tracker_id", "owner_id")
    REFERENCES "trackers"("id", "owner_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "tracker_mutation_receipts_owner_id_mutation_id_fkey" FOREIGN KEY ("owner_id", "mutation_id")
    REFERENCES "mutation_identities"("owner_id", "mutation_id") ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT "tracker_mutation_receipts_version_check" CHECK ("resulting_version" >= 1),
  CONSTRAINT "tracker_mutation_receipts_outcome_check" CHECK ("outcome" IN ('created', 'updated')),
  CONSTRAINT "tracker_mutation_receipts_digest_check" CHECK ("request_digest" ~ '^[0-9a-f]{64}$')
);

-- Default privileges grant DML to the app; receipt data is append-only.
REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON
  "mutation_identities", "mutation_receipts", "tracker_mutation_receipts" FROM ownhealth_app;

CREATE FUNCTION ownhealth_check_receipt_kind() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "mutation_identities"
    WHERE "owner_id" = NEW."owner_id" AND "mutation_id" = NEW."mutation_id"
      AND "entity_kind" = TG_ARGV[0]
  ) THEN
    RAISE EXCEPTION 'Mutation identity has the wrong entity kind.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER "mutation_receipts_kind_check"
BEFORE INSERT ON "mutation_receipts" FOR EACH ROW
EXECUTE FUNCTION ownhealth_check_receipt_kind('entry');
CREATE TRIGGER "tracker_mutation_receipts_kind_check"
BEFORE INSERT ON "tracker_mutation_receipts" FOR EACH ROW
EXECUTE FUNCTION ownhealth_check_receipt_kind('tracker');

-- Provision the built-in tracker in the same transaction as account creation.
CREATE FUNCTION ownhealth_ensure_blood_pressure_tracker(owner_uuid UUID) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO "trackers" ("id", "owner_id", "kind", "builtin_key", "name", "unit")
  VALUES (gen_random_uuid(), owner_uuid, 'blood_pressure', 'blood_pressure', 'Blood pressure', 'mmHg')
  ON CONFLICT ("owner_id", "builtin_key") DO NOTHING
$$;
CREATE FUNCTION ownhealth_provision_blood_pressure_tracker() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM ownhealth_ensure_blood_pressure_tracker(NEW."id");
  RETURN NEW;
END
$$;
CREATE TRIGGER "users_provision_blood_pressure"
AFTER INSERT ON "users" FOR EACH ROW EXECUTE FUNCTION ownhealth_provision_blood_pressure_tracker();

SELECT ownhealth_ensure_blood_pressure_tracker(u."id") FROM "users" AS u;

CREATE FUNCTION ownhealth_immutable_tracker_kind() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."kind" IS DISTINCT FROM OLD."kind" THEN
    RAISE EXCEPTION 'A tracker kind cannot be changed.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER "trackers_immutable_kind"
BEFORE UPDATE OF "kind" ON "trackers"
FOR EACH ROW EXECUTE FUNCTION ownhealth_immutable_tracker_kind();
COMMIT;
