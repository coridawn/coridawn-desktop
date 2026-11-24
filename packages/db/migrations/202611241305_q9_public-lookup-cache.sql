BEGIN;

-- 1. Global public statutory/directory lookup cache (non-tenant reference data)
-- Shared across apps/accounts pre-company onboarding and apps/app workspaces:
-- GSTIN (30-day TTL), Razorpay IFSC (90-day TTL), India Post PIN (90-day TTL).
CREATE TABLE IF NOT EXISTS "public_lookup_cache" (
  "entity_type" text NOT NULL
    CHECK ("entity_type" IN ('gstin', 'ifsc', 'pincode')),
  "identifier" text NOT NULL,
  "status" text NOT NULL DEFAULT 'unknown',
  "provider" text NOT NULL DEFAULT 'manual',
  "is_mock" boolean NOT NULL DEFAULT false,
  "normalized_payload" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "raw_response" jsonb,
  "fetched_at" timestamp NOT NULL DEFAULT NOW(),
  "expires_at" timestamp NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  PRIMARY KEY ("entity_type", "identifier")
);

CREATE INDEX IF NOT EXISTS "public_lookup_cache_expires_idx"
  ON "public_lookup_cache" ("entity_type", "expires_at");

-- 2. Persistent Sandbox JWT token cache keyed by sha256(baseUrl + apiKeyPrefix)
CREATE TABLE IF NOT EXISTS "sandbox_token_cache" (
  "cache_key" text PRIMARY KEY,
  "access_token" text NOT NULL,
  "expires_at" timestamp NOT NULL,
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- 3. Grant app role access to public directory cache (non-tenant data)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "public_lookup_cache" TO "app";
  END IF;
END $$;

COMMIT;
