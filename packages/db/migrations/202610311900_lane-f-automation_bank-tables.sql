-- Lane F: scheduled jobs, reminders, notifications and bank statement import.
--
-- Every table is company-scoped and gets the same default-deny tenant policy
-- as the rest of the product (202610302114). Money stays numeric(18,2).
--
-- job_run.dedupe_key (job + due date) and bank_statement_row.row_hash make a
-- re-run and a re-import idempotent. A reminder is a message_draft row: this
-- migration adds dedupe_key plus the one-time approval stamp so the same
-- overdue invoice cannot produce the same reminder twice.

BEGIN;

CREATE TABLE IF NOT EXISTS "scheduled_job" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "kind" text NOT NULL CHECK ("kind" IN ('recurring_entry', 'reminder_sweep')),
  "schedule" jsonb NOT NULL,
  "template" jsonb NOT NULL,
  "mode" text NOT NULL DEFAULT 'draft' CHECK ("mode" IN ('draft', 'post')),
  "status" text NOT NULL DEFAULT 'active' CHECK ("status" IN ('active', 'paused')),
  "next_run_at" timestamp NOT NULL,
  "last_run_at" timestamp,
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "scheduled_job_name" UNIQUE ("company_id", "name")
);

CREATE INDEX IF NOT EXISTS "scheduled_job_due"
  ON "scheduled_job" ("status", "next_run_at");

CREATE TABLE IF NOT EXISTS "job_run" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "job_id" uuid NOT NULL REFERENCES "scheduled_job"("id") ON DELETE CASCADE,
  "due_on" date NOT NULL,
  "attempt" integer NOT NULL DEFAULT 1,
  "status" text NOT NULL CHECK ("status" IN ('running', 'success', 'failed', 'dead')),
  "dedupe_key" text NOT NULL,
  "voucher_id" uuid REFERENCES "voucher"("id"),
  "detail" jsonb,
  "error" text,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "finished_at" timestamp,
  CONSTRAINT "job_run_dedupe" UNIQUE ("company_id", "dedupe_key")
);

CREATE INDEX IF NOT EXISTS "job_run_history"
  ON "job_run" ("company_id", "job_id", "created_at");

CREATE TABLE IF NOT EXISTS "reminder_rule" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "days_after_due" integer NOT NULL DEFAULT 7,
  "channel" text NOT NULL DEFAULT 'email'
    CHECK ("channel" IN ('email', 'whatsapp')),
  "subject" text,
  "body" text NOT NULL,
  "party_account_id" uuid REFERENCES "account"("id") ON DELETE CASCADE,
  "is_active" boolean NOT NULL DEFAULT true,
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "reminder_rule_days" CHECK ("days_after_due" >= 0)
);

CREATE INDEX IF NOT EXISTS "reminder_rule_lookup"
  ON "reminder_rule" ("company_id", "is_active");

CREATE TABLE IF NOT EXISTS "notification" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "title" text NOT NULL,
  "body" text,
  "link" text,
  "dedupe_key" text NOT NULL,
  "read_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "notification_dedupe" UNIQUE ("company_id", "dedupe_key")
);

CREATE INDEX IF NOT EXISTS "notification_feed"
  ON "notification" ("company_id", "created_at");

CREATE TABLE IF NOT EXISTS "message_template" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "channel" text NOT NULL DEFAULT 'email' CHECK ("channel" IN ('email', 'whatsapp')),
  "subject" text,
  "body" text NOT NULL,
  "approved_at" timestamp,
  "approved_by" text,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "message_template_name" UNIQUE ("company_id", "name")
);

ALTER TABLE "message_draft" ADD COLUMN IF NOT EXISTS "dedupe_key" text;
ALTER TABLE "message_draft" ADD COLUMN IF NOT EXISTS "rule_id" uuid
  REFERENCES "reminder_rule"("id") ON DELETE SET NULL;
ALTER TABLE "message_draft" ADD COLUMN IF NOT EXISTS "approved_at" timestamp;
ALTER TABLE "message_draft" ADD COLUMN IF NOT EXISTS "approved_by" text;
CREATE UNIQUE INDEX IF NOT EXISTS "message_draft_dedupe"
  ON "message_draft" ("company_id", "dedupe_key")
  WHERE "dedupe_key" IS NOT NULL;

CREATE TABLE IF NOT EXISTS "bank_account" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "bank_name" text,
  "account_last4" text,
  "ifsc" text,
  "ledger_account_id" uuid REFERENCES "account"("id"),
  "opening_balance" numeric(18, 2) NOT NULL DEFAULT 0,
  "opening_on" date,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "bank_account_name" UNIQUE ("company_id", "name")
);

CREATE TABLE IF NOT EXISTS "bank_column_mapping" (
  "bank_account_id" uuid PRIMARY KEY REFERENCES "bank_account"("id") ON DELETE CASCADE,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "mapping" jsonb NOT NULL,
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "bank_statement_row" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "bank_account_id" uuid NOT NULL REFERENCES "bank_account"("id") ON DELETE CASCADE,
  "txn_date" date NOT NULL,
  "description" text NOT NULL DEFAULT '',
  "reference" text,
  "debit" numeric(18, 2) NOT NULL DEFAULT 0,
  "credit" numeric(18, 2) NOT NULL DEFAULT 0,
  "balance" numeric(18, 2),
  "row_hash" text NOT NULL,
  "status" text NOT NULL DEFAULT 'unmatched'
    CHECK ("status" IN ('unmatched', 'matched', 'ignored')),
  "voucher_id" uuid REFERENCES "voucher"("id"),
  "category_account_id" uuid REFERENCES "account"("id"),
  "imported_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "bank_row_idempotent" UNIQUE ("company_id", "bank_account_id", "row_hash")
);

CREATE INDEX IF NOT EXISTS "bank_row_feed"
  ON "bank_statement_row" ("company_id", "bank_account_id", "txn_date");

CREATE TABLE IF NOT EXISTS "bank_rule" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "pattern" text NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "account"("id"),
  "created_by" text NOT NULL,
  "hit_count" integer NOT NULL DEFAULT 0,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "bank_rule_lookup"
  ON "bank_rule" ("company_id", "created_at");

CREATE TABLE IF NOT EXISTS "bank_match" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "row_id" uuid NOT NULL REFERENCES "bank_statement_row"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
  "reason" text NOT NULL,
  "state" text NOT NULL DEFAULT 'suggested'
    CHECK ("state" IN ('suggested', 'confirmed', 'rejected')),
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "bank_match_pair" UNIQUE ("company_id", "row_id", "voucher_id")
);

CREATE INDEX IF NOT EXISTS "bank_match_row"
  ON "bank_match" ("company_id", "row_id");

ALTER TABLE "scheduled_job" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "scheduled_job" FORCE ROW LEVEL SECURITY;
ALTER TABLE "job_run" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "job_run" FORCE ROW LEVEL SECURITY;
ALTER TABLE "reminder_rule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "reminder_rule" FORCE ROW LEVEL SECURITY;
ALTER TABLE "notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notification" FORCE ROW LEVEL SECURITY;
ALTER TABLE "message_template" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "message_template" FORCE ROW LEVEL SECURITY;
ALTER TABLE "bank_account" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bank_account" FORCE ROW LEVEL SECURITY;
ALTER TABLE "bank_column_mapping" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bank_column_mapping" FORCE ROW LEVEL SECURITY;
ALTER TABLE "bank_statement_row" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bank_statement_row" FORCE ROW LEVEL SECURITY;
ALTER TABLE "bank_rule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bank_rule" FORCE ROW LEVEL SECURITY;
ALTER TABLE "bank_match" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "bank_match" FORCE ROW LEVEL SECURITY;

CREATE POLICY "tenant_isolation" ON "scheduled_job"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "job_run"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "reminder_rule"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "notification"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "message_template"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "bank_account"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "bank_column_mapping"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "bank_statement_row"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "bank_rule"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "bank_match"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "scheduled_job" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "job_run" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "reminder_rule" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "notification" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "message_template" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "bank_account" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "bank_column_mapping" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "bank_statement_row" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "bank_rule" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "bank_match" TO "app";

COMMIT;
