-- 0010: Onboarding draft, import job, bridge pair code tables

-- Onboarding draft (user-scoped, RLS on user_id)
CREATE TABLE IF NOT EXISTS "onboarding_draft" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  "current_step" text NOT NULL DEFAULT 'how_to_start',
  "source_path" text,
  "data" jsonb NOT NULL DEFAULT '{}',
  "expires_at" timestamp NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Import job
CREATE TABLE IF NOT EXISTS "import_job" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" text NOT NULL,
  "company_id" uuid REFERENCES "company"("id") ON DELETE SET NULL,
  "source_type" text NOT NULL,
  "status" text NOT NULL DEFAULT 'pending',
  "total_masters" text NOT NULL DEFAULT '0',
  "imported_masters" text NOT NULL DEFAULT '0',
  "total_vouchers" text NOT NULL DEFAULT '0',
  "imported_vouchers" text NOT NULL DEFAULT '0',
  "error_message" text,
  "resume_token" text,
  "source_hash" text,
  "company_profile" jsonb,
  "expires_at" timestamp NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- Bridge pair codes
CREATE TABLE IF NOT EXISTS "bridge_pair_code" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" text NOT NULL,
  "code" text NOT NULL UNIQUE,
  "job_id" uuid,
  "is_used" boolean NOT NULL DEFAULT false,
  "expires_at" timestamp NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS "idx_onboarding_draft_user_id" ON "onboarding_draft"("user_id");
CREATE INDEX IF NOT EXISTS "idx_onboarding_draft_expires" ON "onboarding_draft"("expires_at");
CREATE INDEX IF NOT EXISTS "idx_import_job_user_id" ON "import_job"("user_id");
CREATE INDEX IF NOT EXISTS "idx_import_job_company_id" ON "import_job"("company_id");
CREATE INDEX IF NOT EXISTS "idx_import_job_status" ON "import_job"("status");
CREATE INDEX IF NOT EXISTS "idx_bridge_pair_code_code" ON "bridge_pair_code"("code");
CREATE INDEX IF NOT EXISTS "idx_bridge_pair_code_user" ON "bridge_pair_code"("user_id");

-- RLS
ALTER TABLE "onboarding_draft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "onboarding_draft" FORCE ROW LEVEL SECURITY;
ALTER TABLE "import_job" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_job" FORCE ROW LEVEL SECURITY;
ALTER TABLE "bridge_pair_code" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bridge_pair_code" FORCE ROW LEVEL SECURITY;

CREATE POLICY "onboarding_draft_user" ON "onboarding_draft"
  FOR ALL USING (
    current_setting('app.user_id', true) IS NOT NULL
    AND user_id = current_setting('app.user_id', true)
  );

CREATE POLICY "import_job_user" ON "import_job"
  FOR ALL USING (
    current_setting('app.user_id', true) IS NOT NULL
    AND user_id = current_setting('app.user_id', true)
  );

CREATE POLICY "bridge_pair_code_user" ON "bridge_pair_code"
  FOR ALL USING (
    current_setting('app.user_id', true) IS NOT NULL
    AND user_id = current_setting('app.user_id', true)
  );

-- Grant to app role
GRANT SELECT, INSERT, UPDATE, DELETE ON "onboarding_draft" TO app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "import_job" TO app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "bridge_pair_code" TO app;
