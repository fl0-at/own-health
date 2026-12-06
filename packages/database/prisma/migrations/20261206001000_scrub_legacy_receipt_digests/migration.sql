-- Unkeyed hashes disclose low-entropy deleted values. Preserve mutation IDs
-- and outcomes but fail closed on retries of all pre-upgrade receipts.
BEGIN;
UPDATE mutation_receipts SET request_digest = repeat('0', 64);
UPDATE tracker_mutation_receipts SET request_digest = repeat('0', 64);
COMMIT;
