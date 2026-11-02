-- Track hosted model calls per company and India Standard Time calendar day.
BEGIN;

ALTER TABLE "ai_config"
  ADD COLUMN IF NOT EXISTS "hosted_daily_date" date,
  ADD COLUMN IF NOT EXISTS "hosted_daily_count" integer NOT NULL DEFAULT 0;

COMMIT;
