BEGIN;

ALTER TABLE "account"
  ADD COLUMN IF NOT EXISTS "msme_number" text,
  ADD COLUMN IF NOT EXISTS "msme_category" text
    CHECK ("msme_category" IS NULL OR "msme_category" IN ('micro', 'small', 'medium'));

COMMIT;
