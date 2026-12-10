-- Built-in tracker names follow the UI language (ADR 0022, ADR 0012).
-- A NULL name means "the built-in name in the reader's language"; custom trackers
-- keep a required name. Built-in trackers still named exactly as the English
-- default they were created with are reset to NULL so that they localise; any
-- other stored name is the user's choice and is kept. Their version moves on,
-- because the tracker representation that clients see changes. A tracker already
-- at the INTEGER maximum cannot move on; it keeps its stored name rather than
-- failing the deployment.
BEGIN;

ALTER TABLE "trackers" ALTER COLUMN "name" DROP NOT NULL;
ALTER TABLE "trackers"
  ADD CONSTRAINT "trackers_name_required_check"
    CHECK ("name" IS NOT NULL OR "builtin_key" IS NOT NULL);

UPDATE "trackers"
SET "name" = NULL, "version" = "version" + 1, "updated_at" = CURRENT_TIMESTAMP
WHERE "version" < 2147483647
  AND (("builtin_key" = 'blood_pressure' AND "name" = 'Blood pressure')
    OR ("builtin_key" = 'cigarettes' AND "name" = 'Cigarettes')
    OR ("builtin_key" = 'weight' AND "name" = 'Weight')
    OR ("builtin_key" = 'sleep_duration' AND "name" = 'Sleep duration')
    OR ("builtin_key" = 'coffee' AND "name" = 'Coffee'));

-- Provision the built-in tracker without a stored name.
CREATE OR REPLACE FUNCTION ownhealth_ensure_blood_pressure_tracker(owner_uuid UUID) RETURNS void
LANGUAGE sql AS $$
  INSERT INTO "trackers" ("id", "owner_id", "kind", "builtin_key", "name", "unit")
  VALUES (gen_random_uuid(), owner_uuid, 'blood_pressure', 'blood_pressure', NULL, 'mmHg')
  ON CONFLICT ("owner_id", "builtin_key") DO NOTHING
$$;

COMMIT;
