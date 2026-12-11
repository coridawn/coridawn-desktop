-- Map Corner: store geocode precision tier (ROOFTOP, RANGE_INTERPOLATED, GEOMETRIC_CENTER, APPROXIMATE, PLACE_ID)
BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

ALTER TABLE "account"
  ADD COLUMN IF NOT EXISTS "geocode_precision" text;

ALTER TABLE "godown"
  ADD COLUMN IF NOT EXISTS "geocode_precision" text;

COMMIT;
