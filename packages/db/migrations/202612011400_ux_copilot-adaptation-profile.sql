-- Track 3: Privacy-Safe Background Learning & Adaptation Profile
-- Strictly additive, idempotent, FORCE RLS protected.

CREATE TABLE IF NOT EXISTS "ai_adaptation_setting" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "learning_enabled" boolean NOT NULL DEFAULT true,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_ai_adaptation_setting_company_user"
  ON "ai_adaptation_setting" ("company_id", "user_id");

CREATE TABLE IF NOT EXISTS "ai_adaptation_signal" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "signal_kind" text NOT NULL CHECK ("signal_kind" IN (
    'party_default', 'item_pattern', 'workflow_habit', 'suggestion_feedback'
  )),
  "subject_key" text NOT NULL,
  "feature_key" text NOT NULL,
  "candidate_value" text NOT NULL,
  "candidate_label" text NOT NULL,
  "outcome" text NOT NULL CHECK ("outcome" IN (
    'observed', 'accepted', 'edited', 'dismissed'
  )),
  "weight" double precision NOT NULL DEFAULT 1.0,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_ai_adaptation_signal_lookup"
  ON "ai_adaptation_signal" ("company_id", "user_id", "subject_key", "feature_key", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "ai_adaptation_profile" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "signal_kind" text NOT NULL CHECK ("signal_kind" IN (
    'party_default', 'item_pattern', 'workflow_habit', 'suggestion_feedback'
  )),
  "subject_key" text NOT NULL,
  "feature_key" text NOT NULL,
  "candidate_value" text NOT NULL,
  "candidate_label" text NOT NULL,
  "accept_count" integer NOT NULL DEFAULT 0,
  "edit_count" integer NOT NULL DEFAULT 0,
  "dismiss_count" integer NOT NULL DEFAULT 0,
  "observe_count" integer NOT NULL DEFAULT 0,
  "score" double precision NOT NULL DEFAULT 0,
  "confidence" double precision NOT NULL DEFAULT 0.5,
  "last_seen_at" timestamptz NOT NULL DEFAULT now(),
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_ai_adaptation_profile_key"
  ON "ai_adaptation_profile" ("company_id", "user_id", "signal_kind", "subject_key", "feature_key", "candidate_value");

CREATE INDEX IF NOT EXISTS "idx_ai_adaptation_profile_rank"
  ON "ai_adaptation_profile" ("company_id", "user_id", "score" DESC);

ALTER TABLE "ai_adaptation_setting" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_adaptation_setting" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_adaptation_signal" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_adaptation_signal" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_adaptation_profile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_adaptation_profile" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_adaptation_setting_tenant_isolation" ON "ai_adaptation_setting";
CREATE POLICY "ai_adaptation_setting_tenant_isolation"
  ON "ai_adaptation_setting"
  FOR ALL
  USING ("company_id"::text = current_setting('app.company_id', true))
  WITH CHECK ("company_id"::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS "ai_adaptation_signal_tenant_isolation" ON "ai_adaptation_signal";
CREATE POLICY "ai_adaptation_signal_tenant_isolation"
  ON "ai_adaptation_signal"
  FOR ALL
  USING ("company_id"::text = current_setting('app.company_id', true))
  WITH CHECK ("company_id"::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS "ai_adaptation_profile_tenant_isolation" ON "ai_adaptation_profile";
CREATE POLICY "ai_adaptation_profile_tenant_isolation"
  ON "ai_adaptation_profile"
  FOR ALL
  USING ("company_id"::text = current_setting('app.company_id', true))
  WITH CHECK ("company_id"::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_adaptation_setting" TO "app";
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_adaptation_signal" TO "app";
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_adaptation_profile" TO "app";
  END IF;
END $$;
