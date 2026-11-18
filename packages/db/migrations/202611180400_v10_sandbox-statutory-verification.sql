BEGIN;

-- 1. Persistent statutory verification cache (tenant-scoped with FORCE RLS)
CREATE TABLE IF NOT EXISTS "statutory_verification_cache" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "entity_type" text NOT NULL
    CHECK ("entity_type" IN ('gstin', 'gstr_track', 'pan', 'udyam', 'ifsc', 'bank_account')),
  "identifier" text NOT NULL,
  "status" text NOT NULL DEFAULT 'unknown',
  "provider" text NOT NULL DEFAULT 'sandbox',
  "is_mock" boolean NOT NULL DEFAULT false,
  "normalized_payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "raw_response" jsonb,
  "verified_at" timestamp NOT NULL DEFAULT NOW(),
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS "statutory_verification_cache_company_type_id_uq"
  ON "statutory_verification_cache" ("company_id", "entity_type", "identifier");

CREATE INDEX IF NOT EXISTS "statutory_verification_cache_company_verified_idx"
  ON "statutory_verification_cache" ("company_id", "entity_type", "verified_at" DESC);

-- 2. Enrich account with Sandbox statutory verification fields
ALTER TABLE "account"
  ADD COLUMN IF NOT EXISTS "gst_taxpayer_type" text,
  ADD COLUMN IF NOT EXISTS "gst_constitution" text,
  ADD COLUMN IF NOT EXISTS "gst_return_status" jsonb,
  ADD COLUMN IF NOT EXISTS "pan_verified_at" timestamp,
  ADD COLUMN IF NOT EXISTS "pan_status" text,
  ADD COLUMN IF NOT EXISTS "aadhaar_seeding_status" text,
  ADD COLUMN IF NOT EXISTS "msme_verified_at" timestamp,
  ADD COLUMN IF NOT EXISTS "bank_account_verified_at" timestamp,
  ADD COLUMN IF NOT EXISTS "bank_beneficiary_name" text;

-- 3. Extend gst_settings for per-tenant NIC IRP / E-Way GSP credentials via Sandbox
ALTER TABLE "gst_settings"
  ADD COLUMN IF NOT EXISTS "irp_username" text,
  ADD COLUMN IF NOT EXISTS "irp_password_enc" text,
  ADD COLUMN IF NOT EXISTS "irp_gstin" text,
  ADD COLUMN IF NOT EXISTS "eway_username" text,
  ADD COLUMN IF NOT EXISTS "eway_password_enc" text,
  ADD COLUMN IF NOT EXISTS "sandbox_mode" text NOT NULL DEFAULT 'auto';

-- 4. Forced RLS + tenant_isolation + app role grants
DO $$
BEGIN
  ALTER TABLE "statutory_verification_cache" ENABLE ROW LEVEL SECURITY;
  ALTER TABLE "statutory_verification_cache" FORCE ROW LEVEL SECURITY;
  DROP POLICY IF EXISTS tenant_isolation ON "statutory_verification_cache";
  CREATE POLICY tenant_isolation ON "statutory_verification_cache"
    USING (company_id::text = current_setting('app.company_id', true))
    WITH CHECK (company_id::text = current_setting('app.company_id', true));
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "statutory_verification_cache" TO "app";
  END IF;
END $$;

COMMIT;
