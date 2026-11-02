BEGIN;

ALTER TABLE "bank_match"
  DROP CONSTRAINT IF EXISTS "bank_match_state_check";

ALTER TABLE "bank_match"
  ADD CONSTRAINT "bank_match_state_check"
  CHECK ("state" IN ('suggested', 'confirmed', 'rejected', 'reversed'));

COMMIT;
