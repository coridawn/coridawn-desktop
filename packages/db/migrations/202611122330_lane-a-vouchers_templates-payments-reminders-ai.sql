-- Lane A (Vouchers): layout templates, entry presets, Cashfree payment links,
-- per-voucher reminder schedules/jobs, and AI suggestion feedback.
--
-- RLS: default-deny tenant isolation policy + app role grants matching repo standard.

BEGIN;

CREATE TABLE IF NOT EXISTS "voucher_layout_template" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "base_template_id" text NOT NULL DEFAULT 'classic-gst-a4',
  "config" jsonb NOT NULL,
  "is_default" boolean NOT NULL DEFAULT false,
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "voucher_layout_template_name" UNIQUE ("company_id", "name")
);

CREATE INDEX IF NOT EXISTS "voucher_layout_template_company"
  ON "voucher_layout_template" ("company_id", "is_default");

CREATE TABLE IF NOT EXISTS "voucher_entry_preset" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "flow_id" text NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "payload" jsonb NOT NULL,
  "is_pinned" boolean NOT NULL DEFAULT false,
  "usage_count" integer NOT NULL DEFAULT 0,
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "voucher_entry_preset_name" UNIQUE ("company_id", "flow_id", "name")
);

CREATE INDEX IF NOT EXISTS "voucher_entry_preset_lookup"
  ON "voucher_entry_preset" ("company_id", "flow_id", "is_pinned");

CREATE TABLE IF NOT EXISTS "voucher_payment_link" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid,
  "voucher_number" text NOT NULL,
  "party_account_id" uuid,
  "provider" text NOT NULL DEFAULT 'cashfree',
  "external_link_id" text NOT NULL,
  "payment_url" text NOT NULL,
  "amount" numeric(18, 2) NOT NULL,
  "currency" text NOT NULL DEFAULT 'INR',
  "status" text NOT NULL DEFAULT 'active' CHECK ("status" IN ('active', 'paid', 'expired', 'cancelled')),
  "allow_upi" boolean NOT NULL DEFAULT true,
  "allow_cards" boolean NOT NULL DEFAULT true,
  "allow_netbanking" boolean NOT NULL DEFAULT true,
  "receipt_voucher_id" uuid,
  "paid_at" timestamp,
  "webhook_payload" jsonb,
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "voucher_payment_link_external" UNIQUE ("company_id", "external_link_id")
);

CREATE INDEX IF NOT EXISTS "voucher_payment_link_voucher"
  ON "voucher_payment_link" ("company_id", "voucher_id");

CREATE TABLE IF NOT EXISTS "voucher_reminder_schedule" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL,
  "enabled" boolean NOT NULL DEFAULT true,
  "auto_email_pdf_on_post" boolean NOT NULL DEFAULT false,
  "repeat_every_days" integer,
  "rules" jsonb NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "voucher_reminder_schedule_voucher" UNIQUE ("company_id", "voucher_id")
);

CREATE TABLE IF NOT EXISTS "voucher_reminder_job" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL,
  "rule_id" text NOT NULL,
  "channel" text NOT NULL DEFAULT 'email' CHECK ("channel" IN ('email', 'whatsapp')),
  "scheduled_for" timestamp NOT NULL,
  "status" text NOT NULL DEFAULT 'queued' CHECK ("status" IN ('queued', 'sent', 'failed', 'cancelled')),
  "recipient" text,
  "error" text,
  "sent_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "voucher_reminder_job_due"
  ON "voucher_reminder_job" ("status", "scheduled_for");
CREATE INDEX IF NOT EXISTS "voucher_reminder_job_voucher"
  ON "voucher_reminder_job" ("company_id", "voucher_id");

CREATE TABLE IF NOT EXISTS "ai_suggestion_feedback" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "flow_id" text NOT NULL,
  "suggestion_kind" text NOT NULL CHECK ("suggestion_kind" IN ('describe_lines', 'ghost_line', 'anomaly_check')),
  "sentiment" text NOT NULL CHECK ("sentiment" IN ('up', 'down')),
  "context" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "ai_suggestion_feedback_company"
  ON "ai_suggestion_feedback" ("company_id", "created_at" DESC);

ALTER TABLE "voucher_layout_template" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voucher_entry_preset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voucher_payment_link" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voucher_reminder_schedule" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voucher_reminder_job" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ai_suggestion_feedback" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "voucher_layout_template" FORCE ROW LEVEL SECURITY;
ALTER TABLE "voucher_entry_preset" FORCE ROW LEVEL SECURITY;
ALTER TABLE "voucher_payment_link" FORCE ROW LEVEL SECURITY;
ALTER TABLE "voucher_reminder_schedule" FORCE ROW LEVEL SECURITY;
ALTER TABLE "voucher_reminder_job" FORCE ROW LEVEL SECURITY;
ALTER TABLE "ai_suggestion_feedback" FORCE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'voucher_layout_template',
    'voucher_entry_preset',
    'voucher_payment_link',
    'voucher_reminder_schedule',
    'voucher_reminder_job',
    'ai_suggestion_feedback'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl AND policyname = 'tenant_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY "tenant_isolation" ON %I USING (company_id::text = current_setting(''app.company_id'', true)) WITH CHECK (company_id::text = current_setting(''app.company_id'', true))',
        tbl
      );
    END IF;
  END LOOP;
END $$;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "voucher_layout_template" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "voucher_entry_preset" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "voucher_payment_link" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "voucher_reminder_schedule" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "voucher_reminder_job" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "ai_suggestion_feedback" TO "app";

COMMIT;
