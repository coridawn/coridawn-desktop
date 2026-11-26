-- M6: Sidekick Pal metadata-only assist log + per-user assist preferences
-- Strictly NO raw field content stored in ai_assist_log (input_hash SHA-256 only).

CREATE TABLE IF NOT EXISTS "ai_assist_log" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "field_key" text NOT NULL,
  "input_hash" text NOT NULL,
  "mode" text NOT NULL CHECK ("mode" IN ('local', 'hosted')),
  "tokens_used" integer NOT NULL DEFAULT 0,
  "latency_ms" integer NOT NULL DEFAULT 0,
  "outcome" text NOT NULL CHECK ("outcome" IN ('shown', 'accepted', 'dismissed', 'muted', 'undone', 'error', 'skipped')),
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_ai_assist_log_company_created"
  ON "ai_assist_log" ("company_id", "created_at" DESC);

ALTER TABLE "ai_assist_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_assist_log" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ai_assist_log_isolation" ON "ai_assist_log";
CREATE POLICY "ai_assist_log_isolation"
  ON "ai_assist_log"
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_assist_log" TO "app";

CREATE TABLE IF NOT EXISTS "user_assist_pref" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "assist_level" text NOT NULL DEFAULT 'quiet' CHECK ("assist_level" IN ('off', 'quiet', 'helpful')),
  "muted_keys" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "uq_user_assist_pref_company_user" UNIQUE ("company_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "idx_user_assist_pref_company_user"
  ON "user_assist_pref" ("company_id", "user_id");

ALTER TABLE "user_assist_pref" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_assist_pref" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_assist_pref_isolation" ON "user_assist_pref";
CREATE POLICY "user_assist_pref_isolation"
  ON "user_assist_pref"
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "user_assist_pref" TO "app";
