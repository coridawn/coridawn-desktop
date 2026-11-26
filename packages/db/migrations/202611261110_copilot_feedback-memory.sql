-- Copilot Phase 5: Feedback-to-Memory Loop & Eval Candidates
-- Strictly additive, idempotent, FORCE RLS protected.

CREATE TABLE IF NOT EXISTS "ai_message_feedback" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "conversation_id" uuid,
  "message_id" text,
  "rating" text NOT NULL CHECK ("rating" IN ('up', 'down')),
  "reason_code" text CHECK ("reason_code" IS NULL OR "reason_code" IN (
    'inaccurate_numbers', 'wrong_action', 'misunderstood', 'too_wordy', 'slow', 'helpful', 'other'
  )),
  "comment" text,
  "trace_snapshot_json" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_ai_msg_feedback_company_user"
  ON "ai_message_feedback" ("company_id", "user_id");

CREATE TABLE IF NOT EXISTS "ai_user_preference_memory" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "key" text NOT NULL,
  "value" text NOT NULL,
  "source_feedback_id" uuid REFERENCES "ai_message_feedback"("id") ON DELETE SET NULL,
  "is_active" boolean NOT NULL DEFAULT true,
  "updated_at" timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS "idx_ai_user_pref_memory_unique_key"
  ON "ai_user_preference_memory" ("company_id", "user_id", "key");

CREATE INDEX IF NOT EXISTS "idx_ai_user_pref_memory_company_user"
  ON "ai_user_preference_memory" ("company_id", "user_id", "is_active");

CREATE TABLE IF NOT EXISTS "ai_eval_candidate" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "feedback_id" uuid REFERENCES "ai_message_feedback"("id") ON DELETE SET NULL,
  "question" text NOT NULL,
  "expected_behavior" text,
  "trace_snapshot_json" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_ai_eval_candidate_company"
  ON "ai_eval_candidate" ("company_id");

ALTER TABLE "ai_message_feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_message_feedback" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_user_preference_memory" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_user_preference_memory" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_eval_candidate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_eval_candidate" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_message_feedback_tenant_isolation" ON "ai_message_feedback";
CREATE POLICY "ai_message_feedback_tenant_isolation"
  ON "ai_message_feedback"
  FOR ALL
  USING ("company_id"::text = current_setting('app.company_id', true))
  WITH CHECK ("company_id"::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS "ai_user_preference_memory_tenant_isolation" ON "ai_user_preference_memory";
CREATE POLICY "ai_user_preference_memory_tenant_isolation"
  ON "ai_user_preference_memory"
  FOR ALL
  USING ("company_id"::text = current_setting('app.company_id', true))
  WITH CHECK ("company_id"::text = current_setting('app.company_id', true));

DROP POLICY IF EXISTS "ai_eval_candidate_tenant_isolation" ON "ai_eval_candidate";
CREATE POLICY "ai_eval_candidate_tenant_isolation"
  ON "ai_eval_candidate"
  FOR ALL
  USING ("company_id"::text = current_setting('app.company_id', true))
  WITH CHECK ("company_id"::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_message_feedback" TO "app";
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_user_preference_memory" TO "app";
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_eval_candidate" TO "app";
  END IF;
END $$;
