-- Indi v2: tenant-scoped attachments, monthly token/request usage ledger, and UIMessage persistence/feedback columns.
BEGIN;

ALTER TABLE "ai_message"
  ADD COLUMN IF NOT EXISTS "parts" jsonb,
  ADD COLUMN IF NOT EXISTS "feedback" text CHECK ("feedback" IN ('up', 'down')),
  ADD COLUMN IF NOT EXISTS "model_id" text,
  ADD COLUMN IF NOT EXISTS "ttft_ms" integer,
  ADD COLUMN IF NOT EXISTS "total_ms" integer;

CREATE TABLE IF NOT EXISTS "ai_attachment" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "chat_id" uuid REFERENCES "ai_chat"("id") ON DELETE SET NULL,
  "file_name" text NOT NULL,
  "mime_type" text NOT NULL,
  "byte_size" integer NOT NULL,
  "extracted_text" text,
  "storage_data_base64" text,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "ai_usage_monthly" (
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "month_key" text NOT NULL,
  "tokens_used" integer NOT NULL DEFAULT 0,
  "request_count" integer NOT NULL DEFAULT 0,
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  PRIMARY KEY ("company_id", "month_key")
);

CREATE INDEX IF NOT EXISTS "ai_attachment_company_idx"
  ON "ai_attachment" ("company_id", "created_at" DESC);

ALTER TABLE "ai_attachment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_attachment" FORCE ROW LEVEL SECURITY;

ALTER TABLE "ai_usage_monthly" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_usage_monthly" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'ai_attachment' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY "tenant_isolation" ON "ai_attachment"
      USING (company_id::text = current_setting('app.company_id', true))
      WITH CHECK (company_id::text = current_setting('app.company_id', true));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'ai_usage_monthly' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY "tenant_isolation" ON "ai_usage_monthly"
      USING (company_id::text = current_setting('app.company_id', true))
      WITH CHECK (company_id::text = current_setting('app.company_id', true));
  END IF;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_attachment" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_usage_monthly" TO "app";

COMMIT;
