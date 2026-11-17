BEGIN;

-- 1. Company lifecycle (30-day soft-delete grace + custom domain verification)
ALTER TABLE "company"
  ADD COLUMN IF NOT EXISTS "deleted_at" timestamp,
  ADD COLUMN IF NOT EXISTS "purge_after" timestamp,
  ADD COLUMN IF NOT EXISTS "delete_requested_by" text,
  ADD COLUMN IF NOT EXISTS "custom_domain" text,
  ADD COLUMN IF NOT EXISTS "domain_verify_token" text,
  ADD COLUMN IF NOT EXISTS "domain_verified_at" timestamp;

-- 2. Import job rollback tracking
ALTER TABLE "import_job"
  ADD COLUMN IF NOT EXISTS "rolled_back_at" timestamp,
  ADD COLUMN IF NOT EXISTS "rolled_back_by" text;

COMMIT;
