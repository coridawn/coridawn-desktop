-- Integration Pass 1 (Lane E Connectors + Lane B AI Capture)
-- Sequential additive migration after 202612232225_p0-00_voucher-source-voucher-id.sql.
-- All tenant tables enforce ENABLE + FORCE ROW LEVEL SECURITY with app.company_id isolation.

-- ============================================================================
-- Lane E — Connectors & Integrations Ecosystem (P9-01 to P9-06)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "connector_connection" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "status" text DEFAULT 'disconnected' NOT NULL,
  "direction" text DEFAULT 'pull' NOT NULL,
  "config" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "connector_connection_company_kind_idx"
  ON "connector_connection" ("company_id", "kind");

CREATE TABLE IF NOT EXISTS "connector_webhook_event" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "source_connector" text NOT NULL,
  "external_event_id" text NOT NULL,
  "idempotency_key" text NOT NULL,
  "entity_hint" text NOT NULL,
  "payload" jsonb NOT NULL,
  "media_object_key" text,
  "status" text DEFAULT 'received' NOT NULL,
  "staged_change_id" uuid REFERENCES "ai_staged_changes"("id") ON DELETE SET NULL,
  "received_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "connector_webhook_event_idemp_uidx"
  ON "connector_webhook_event" ("idempotency_key");
CREATE INDEX IF NOT EXISTS "connector_webhook_event_company_source_idx"
  ON "connector_webhook_event" ("company_id", "source_connector", "received_at");

CREATE TABLE IF NOT EXISTS "connector_sync_log" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "connection_id" uuid NOT NULL REFERENCES "connector_connection"("id") ON DELETE CASCADE,
  "direction" text NOT NULL,
  "transport" text,
  "pulled_count" integer DEFAULT 0 NOT NULL,
  "pushed_count" integer DEFAULT 0 NOT NULL,
  "conflict_count" integer DEFAULT 0 NOT NULL,
  "parity_report" jsonb,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "completed_at" timestamp with time zone
);

CREATE INDEX IF NOT EXISTS "connector_sync_log_company_conn_idx"
  ON "connector_sync_log" ("company_id", "connection_id", "started_at");

CREATE TABLE IF NOT EXISTS "erp_migration_batch" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "source" text NOT NULL,
  "status" text DEFAULT 'staged' NOT NULL,
  "totals" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "parity_report" jsonb,
  "warnings" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "erp_migration_batch_company_source_idx"
  ON "erp_migration_batch" ("company_id", "source", "created_at");

CREATE TABLE IF NOT EXISTS "connector_approval_callback" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "platform" text NOT NULL,
  "approval_id" text NOT NULL,
  "action" text NOT NULL,
  "actor_external_id" text NOT NULL,
  "idempotency_key" text NOT NULL,
  "received_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "connector_approval_callback_idemp_uidx"
  ON "connector_approval_callback" ("idempotency_key");
CREATE INDEX IF NOT EXISTS "connector_approval_callback_company_approval_idx"
  ON "connector_approval_callback" ("company_id", "approval_id");

CREATE TABLE IF NOT EXISTS "outbound_webhook_subscription" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "target_url" text NOT NULL,
  "event_types" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "secret_ref" text NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "outbound_webhook_subscription_company_active_idx"
  ON "outbound_webhook_subscription" ("company_id", "is_active");

CREATE TABLE IF NOT EXISTS "outbound_webhook_delivery" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "subscription_id" uuid NOT NULL REFERENCES "outbound_webhook_subscription"("id") ON DELETE CASCADE,
  "delivery_id" text NOT NULL,
  "event_type" text NOT NULL,
  "attempt" integer DEFAULT 0 NOT NULL,
  "next_retry_at" timestamp with time zone,
  "http_status" integer,
  "status" text DEFAULT 'pending' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "outbound_webhook_delivery_id_uidx"
  ON "outbound_webhook_delivery" ("delivery_id");
CREATE INDEX IF NOT EXISTS "outbound_webhook_delivery_company_status_idx"
  ON "outbound_webhook_delivery" ("company_id", "status", "next_retry_at");

-- ============================================================================
-- Lane B — Smart Capture, 4-Tier AI Cost Router & Playbooks (P7-01 to P7-04)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "user_action_preferences" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "action_id" text NOT NULL,
  "context_route" text DEFAULT '/' NOT NULL,
  "role_key" text DEFAULT 'member' NOT NULL,
  "usage_count" integer DEFAULT 0 NOT NULL CHECK ("usage_count" >= 0),
  "pinned" boolean DEFAULT false NOT NULL,
  "last_used_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "user_action_preferences_unique" UNIQUE ("company_id", "user_id", "action_id", "context_route")
);

CREATE INDEX IF NOT EXISTS "idx_user_action_prefs_lookup"
  ON "user_action_preferences" ("company_id", "user_id", "context_route", "last_used_at");

CREATE TABLE IF NOT EXISTS "ai_credit_ledger" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "idempotency_key" text NOT NULL,
  "entry_type" text NOT NULL CHECK ("entry_type" IN ('grant', 'debit_reservation', 'debit_settlement', 'refund')),
  "tier" smallint NOT NULL CHECK ("tier" BETWEEN 0 AND 3),
  "model_id" text NOT NULL,
  "amount_credits" numeric(18, 4) NOT NULL,
  "estimated_cost_inr" numeric(18, 4) DEFAULT 0.0000 NOT NULL,
  "reference_type" text,
  "reference_id" text,
  "reason" text,
  "created_by_user_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_credit_ledger_company_idemp_unique" UNIQUE ("company_id", "idempotency_key")
);

CREATE INDEX IF NOT EXISTS "idx_ai_credit_ledger_company_created"
  ON "ai_credit_ledger" ("company_id", "created_at");
CREATE INDEX IF NOT EXISTS "idx_ai_credit_ledger_tier"
  ON "ai_credit_ledger" ("company_id", "tier", "entry_type");

CREATE TABLE IF NOT EXISTS "erp_playbook_rule" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "rule_key" text NOT NULL,
  "name" text NOT NULL,
  "description" text,
  "enabled" boolean DEFAULT true NOT NULL,
  "trigger_event" text NOT NULL CHECK ("trigger_event" IN (
    'inventory.low_stock',
    'payable.msme_aging',
    'settlement.cashfree_received',
    'voucher.draft_created',
    'custom.event'
  )),
  "conditions_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "action_kind" text NOT NULL CHECK ("action_kind" IN (
    'purchase_order_draft',
    'msme_43bh_warning_draft',
    'receipt_voucher_draft',
    'payment_reminder_draft',
    'journal_review_draft'
  )),
  "action_title_template" text NOT NULL,
  "target_route" text NOT NULL,
  "severity" text DEFAULT 'info' NOT NULL CHECK ("severity" IN ('info', 'warning', 'critical')),
  "auto_post_allowed" boolean DEFAULT false NOT NULL CHECK ("auto_post_allowed" = false),
  "created_by_user_id" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "erp_playbook_rule_company_key_unique" UNIQUE ("company_id", "rule_key")
);

CREATE INDEX IF NOT EXISTS "idx_erp_playbook_rule_trigger"
  ON "erp_playbook_rule" ("company_id", "trigger_event", "enabled");

-- ============================================================================
-- ENABLE + FORCE ROW LEVEL SECURITY + Tenant Policies + Role Grants
-- ============================================================================

DO $$
DECLARE
  t text;
  app_role text;
  tables text[] := ARRAY[
    'connector_connection',
    'connector_webhook_event',
    'connector_sync_log',
    'erp_migration_batch',
    'connector_approval_callback',
    'outbound_webhook_subscription',
    'outbound_webhook_delivery',
    'user_action_preferences',
    'ai_credit_ledger',
    'erp_playbook_rule'
  ];
BEGIN
  FOREACH t IN ARRAY tables
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS "tenant_isolation" ON %I', t);
    EXECUTE format(
      'CREATE POLICY "tenant_isolation" ON %I
         USING ("company_id" = NULLIF(current_setting(''app.company_id'', true), '''')::uuid)
         WITH CHECK ("company_id" = NULLIF(current_setting(''app.company_id'', true), '''')::uuid)',
      t
    );
  END LOOP;

  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %s TO %I',
        array_to_string(ARRAY(SELECT format('%I', x) FROM unnest(tables) AS x), ', '),
        app_role
      );
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'report_reader') THEN
    EXECUTE format(
      'GRANT SELECT ON TABLE %s TO report_reader',
      array_to_string(ARRAY(SELECT format('%I', x) FROM unnest(tables) AS x), ', ')
    );
  END IF;
END $$;
