-- Integration Pass 3 (Lane A Auth/Billing/Maker-Checker + Lane F Demo)
-- Sequential additive migration strictly after 202612232355_pass2_ui-and-controlling.sql.
-- NOTE: ai_credit_ledger already exists from Pass 1 (202612232340_pass1_connectors-and-ai-capture.sql).

-- ============================================================================
-- 1. billing_webhook_event (P1-04 Cashfree Idempotency & Audit Log)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "billing_webhook_event" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "idempotency_key" text NOT NULL,
  "provider" text DEFAULT 'cashfree' NOT NULL,
  "event_type" text NOT NULL,
  "provider_event_id" text NOT NULL,
  "order_id" text,
  "company_id" uuid REFERENCES "company"("id") ON DELETE SET NULL,
  "signature_verified" boolean NOT NULL,
  "payload_hash" text NOT NULL,
  "raw_payload" text NOT NULL,
  "status" text NOT NULL CHECK ("status" IN ('received', 'processed', 'ignored', 'failed')),
  "received_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "billing_webhook_event_idemp_uidx"
  ON "billing_webhook_event" ("idempotency_key");
CREATE INDEX IF NOT EXISTS "idx_billing_webhook_event_company_received"
  ON "billing_webhook_event" ("company_id", "received_at");
CREATE INDEX IF NOT EXISTS "idx_billing_webhook_event_order_id"
  ON "billing_webhook_event" ("order_id");
CREATE INDEX IF NOT EXISTS "idx_billing_webhook_event_status"
  ON "billing_webhook_event" ("status");

ALTER TABLE "billing_webhook_event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "billing_webhook_event" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_isolation" ON "billing_webhook_event";
CREATE POLICY "tenant_isolation" ON "billing_webhook_event"
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

-- ============================================================================
-- 2. approval_policy (P6-05 Maker-Checker Rules)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "approval_policy" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "priority" integer DEFAULT 0 NOT NULL,
  "voucher_types" jsonb,
  "min_amount_inr" numeric(18, 2),
  "backdated_days_threshold" integer,
  "require_on_credit_debit_notes" boolean DEFAULT false NOT NULL,
  "require_on_bank_or_cashfree_payments" boolean DEFAULT false NOT NULL,
  "steps" jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_approval_policy_company_enabled"
  ON "approval_policy" ("company_id", "enabled", "priority");

ALTER TABLE "approval_policy" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "approval_policy" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_isolation" ON "approval_policy";
CREATE POLICY "tenant_isolation" ON "approval_policy"
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

-- ============================================================================
-- 3. approval_request (P6-05 Approval Inbox State Machine)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "approval_request" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL,
  "voucher_type" text NOT NULL,
  "amount_inr" numeric(18, 2) NOT NULL,
  "maker_user_id" text NOT NULL,
  "status" text NOT NULL CHECK ("status" IN ('pending', 'approved', 'rejected', 'changes_requested', 'escalated')),
  "current_level" integer DEFAULT 1 NOT NULL,
  "steps" jsonb NOT NULL,
  "matched_policy_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "reasons" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_approval_request_company_status"
  ON "approval_request" ("company_id", "status", "updated_at");
CREATE INDEX IF NOT EXISTS "idx_approval_request_voucher"
  ON "approval_request" ("company_id", "voucher_id");

ALTER TABLE "approval_request" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "approval_request" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_isolation" ON "approval_request";
CREATE POLICY "tenant_isolation" ON "approval_request"
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

-- ============================================================================
-- 4. approval_action_log (P6-05 Append-Only Immutable Audit Trail)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "approval_action_log" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "event_id" text NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "request_id" uuid NOT NULL REFERENCES "approval_request"("id") ON DELETE RESTRICT,
  "voucher_id" uuid NOT NULL,
  "action" text NOT NULL CHECK ("action" IN ('approve', 'reject', 'request_changes', 'escalate')),
  "from_status" text NOT NULL,
  "to_status" text NOT NULL,
  "level" integer NOT NULL,
  "actor_user_id" text NOT NULL,
  "actor_role" text NOT NULL,
  "maker_user_id" text NOT NULL,
  "comment" text,
  "payload_hash" text NOT NULL,
  "occurred_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "approval_action_log_event_uidx"
  ON "approval_action_log" ("event_id");
CREATE INDEX IF NOT EXISTS "idx_approval_action_log_company_request"
  ON "approval_action_log" ("company_id", "request_id", "occurred_at");

ALTER TABLE "approval_action_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "approval_action_log" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "approval_action_log_tenant_read" ON "approval_action_log";
DROP POLICY IF EXISTS "approval_action_log_tenant_insert" ON "approval_action_log";
CREATE POLICY "approval_action_log_tenant_read" ON "approval_action_log"
  FOR SELECT
  USING ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);
CREATE POLICY "approval_action_log_tenant_insert" ON "approval_action_log"
  FOR INSERT
  WITH CHECK ("company_id" = NULLIF(current_setting('app.company_id', true), '')::uuid);

-- ============================================================================
-- Role Grants (append-only SELECT/INSERT on approval_action_log)
-- ============================================================================

DO $$
DECLARE
  app_role text;
BEGIN
  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "billing_webhook_event", "approval_policy", "approval_request" TO %I',
        app_role
      );
      EXECUTE format(
        'GRANT SELECT, INSERT ON TABLE "approval_action_log" TO %I',
        app_role
      );
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') THEN
    GRANT SELECT ON TABLE "billing_webhook_event", "approval_policy", "approval_request", "approval_action_log" TO report_reader;
  END IF;
END $$;
