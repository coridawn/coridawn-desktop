-- Lane D: the assistant's own tables — chats, the answers it gave, the tools it
-- ran, saved reports, the per-company glossary and its provider settings.
--
-- Nothing here holds a money value in a numeric column: a tool result is stored
-- as JSON with decimal strings inside, exactly as the answer envelope carries
-- them, so the database cannot round what the books already decided.
--
-- RLS: the same default-deny tenant policy as every other company table
-- (202610302114), plus the owner of the conversation. A chat in "all my
-- companies" scope still belongs to the company that was active when it was
-- started; the scope only decides which companies the tools read, and each of
-- those runs inside its own tenant transaction. RLS is never widened.

BEGIN;

CREATE TABLE IF NOT EXISTS "ai_chat" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "scope" text NOT NULL DEFAULT 'company' CHECK ("scope" IN ('company', 'all')),
  "title" text NOT NULL DEFAULT 'New conversation',
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "ai_message" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "chat_id" uuid NOT NULL REFERENCES "ai_chat"("id") ON DELETE CASCADE,
  "role" text NOT NULL CHECK ("role" IN ('user', 'assistant')),
  "content" text NOT NULL,
  "mode" text NOT NULL DEFAULT 'rule' CHECK ("mode" IN ('rule', 'local', 'hosted')),
  "outcome" text NOT NULL DEFAULT 'exact' CHECK ("outcome" IN ('exact', 'template', 'refused')),
  "envelope" jsonb,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "ai_tool_call" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "message_id" uuid NOT NULL REFERENCES "ai_message"("id") ON DELETE CASCADE,
  "tool" text NOT NULL,
  "input" jsonb NOT NULL,
  "status" text NOT NULL CHECK ("status" IN ('ok', 'failed', 'refused')),
  "output" jsonb,
  "error" text,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "ai_report" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "name" text NOT NULL,
  "template" text,
  "period_from" date NOT NULL,
  "period_to" date NOT NULL,
  "share_token" text,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "ai_report_block" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "report_id" uuid NOT NULL REFERENCES "ai_report"("id") ON DELETE CASCADE,
  "position" integer NOT NULL,
  "kind" text NOT NULL CHECK ("kind" IN ('heading', 'text', 'insight', 'takeaways')),
  "text" text,
  "tool" text,
  "tool_input" jsonb,
  "output" jsonb,
  CONSTRAINT "ai_report_block_position" UNIQUE ("report_id", "position")
);

CREATE TABLE IF NOT EXISTS "ai_glossary" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "kind" text NOT NULL CHECK ("kind" IN ('party', 'item', 'category')),
  "term" text NOT NULL,
  "label" text NOT NULL,
  "target_id" uuid NOT NULL,
  "created_by" text,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "ai_glossary_term" UNIQUE ("company_id", "kind", "term")
);

CREATE TABLE IF NOT EXISTS "ai_config" (
  "company_id" uuid PRIMARY KEY REFERENCES "company"("id") ON DELETE CASCADE,
  "hosted_enabled" boolean NOT NULL DEFAULT false,
  "hosted_daily_cap" integer NOT NULL DEFAULT 20,
  "local_model" text,
  "consent_at" timestamp,
  "consent_by" text,
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS "ai_report_share_token"
  ON "ai_report" ("share_token") WHERE "share_token" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "ai_chat_owner"
  ON "ai_chat" ("company_id", "user_id", "updated_at");
CREATE INDEX IF NOT EXISTS "ai_message_chat"
  ON "ai_message" ("company_id", "chat_id", "created_at");
CREATE INDEX IF NOT EXISTS "ai_tool_call_message"
  ON "ai_tool_call" ("company_id", "message_id");
CREATE INDEX IF NOT EXISTS "ai_glossary_lookup"
  ON "ai_glossary" ("company_id", "kind", "term");

ALTER TABLE "ai_chat" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_message" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_tool_call" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_report" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_report_block" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_glossary" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_config" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "ai_chat" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_message" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_tool_call" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_report" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_report_block" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_glossary" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_config" FORCE ROW LEVEL SECURITY;

CREATE POLICY "tenant_isolation" ON "ai_chat"
  USING (company_id::text = current_setting('app.company_id', true)
         AND user_id = current_setting('app.user_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true)
              AND user_id = current_setting('app.user_id', true));
CREATE POLICY "tenant_isolation" ON "ai_message"
  USING (company_id::text = current_setting('app.company_id', true)
         AND user_id = current_setting('app.user_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true)
              AND user_id = current_setting('app.user_id', true));
CREATE POLICY "tenant_isolation" ON "ai_tool_call"
  USING (company_id::text = current_setting('app.company_id', true)
         AND user_id = current_setting('app.user_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true)
              AND user_id = current_setting('app.user_id', true));
CREATE POLICY "tenant_isolation" ON "ai_report"
  USING (company_id::text = current_setting('app.company_id', true)
         AND user_id = current_setting('app.user_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true)
              AND user_id = current_setting('app.user_id', true));
CREATE POLICY "tenant_isolation" ON "ai_report_block"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "ai_glossary"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "ai_config"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_chat" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_message" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_tool_call" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_report" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_report_block" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_glossary" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_config" TO "app";

COMMIT;
