-- Lane D: user-confirmed business notes ("What the assistant knows") and
-- per-business thumbs up/down feedback with tool traces.
--
-- RLS: default-deny tenant policy matching 202610311500_lane-d-ai_chat-tables.sql.

BEGIN;

CREATE TABLE IF NOT EXISTS "company_ai_notes" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "text" text NOT NULL,
  "source_message" text,
  "confirmed_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "ai_feedback" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "message_id" uuid,
  "question" text NOT NULL,
  "sentiment" text NOT NULL CHECK ("sentiment" IN ('up', 'down')),
  "tool_trace" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "company_ai_notes_company"
  ON "company_ai_notes" ("company_id", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "ai_feedback_company"
  ON "ai_feedback" ("company_id", "created_at" DESC);

ALTER TABLE "company_ai_notes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_feedback" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "company_ai_notes" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_feedback" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'company_ai_notes' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY "tenant_isolation" ON "company_ai_notes"
      USING (company_id::text = current_setting('app.company_id', true))
      WITH CHECK (company_id::text = current_setting('app.company_id', true));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'ai_feedback' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY "tenant_isolation" ON "ai_feedback"
      USING (company_id::text = current_setting('app.company_id', true))
      WITH CHECK (company_id::text = current_setting('app.company_id', true));
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "company_ai_notes" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_feedback" TO "app";

COMMIT;
