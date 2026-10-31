-- Lane B: stock movements, the company's stock settings, and reminder drafts.
--
-- CAS-007 (AI-verified) fixes the numeric shapes used here: quantities
-- numeric(18,4), rates numeric(18,4), values numeric(18,2). Nothing in this
-- file stores a money or quantity value as float.
--
-- `stock_movement` is the immutable history the weighted-average valuation
-- folds over, so it is append-only for the application role exactly like
-- audit_log (migration 0013): a movement is corrected by a later movement,
-- never by editing the old one.
--
-- RLS: every company-scoped table gets the same default-deny tenant policy the
-- W0 pass established (202610302114). The app role is granted only what the
-- product needs.

BEGIN;

CREATE TABLE IF NOT EXISTS "stock_movement" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "stock_item_id" uuid NOT NULL REFERENCES "stock_item"("id"),
  "godown_id" uuid REFERENCES "godown"("id"),
  "direction" text NOT NULL CHECK ("direction" IN ('in', 'out')),
  "kind" text NOT NULL CHECK ("kind" IN ('document', 'opening', 'transfer', 'count')),
  "quantity" numeric(18, 4) NOT NULL,
  "rate" numeric(18, 4) NOT NULL DEFAULT 0,
  "value" numeric(18, 2) NOT NULL DEFAULT 0,
  "occurred_on" date NOT NULL,
  "voucher_id" uuid REFERENCES "voucher"("id") ON DELETE CASCADE,
  "idempotency_key" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "stock_movement_idempotent" UNIQUE ("company_id", "idempotency_key")
);

CREATE INDEX IF NOT EXISTS "stock_movement_item_date"
  ON "stock_movement" ("company_id", "stock_item_id", "occurred_on");
CREATE INDEX IF NOT EXISTS "stock_movement_date"
  ON "stock_movement" ("company_id", "occurred_on");
CREATE INDEX IF NOT EXISTS "stock_movement_godown"
  ON "stock_movement" ("company_id", "godown_id");

CREATE TABLE IF NOT EXISTS "stock_config" (
  "company_id" uuid PRIMARY KEY REFERENCES "company"("id") ON DELETE CASCADE,
  "inventory_enabled" boolean NOT NULL DEFAULT true,
  "negative_stock" text NOT NULL DEFAULT 'warn'
    CHECK ("negative_stock" IN ('block', 'warn', 'allow')),
  "valuation" text NOT NULL DEFAULT 'weighted_average'
    CHECK ("valuation" = 'weighted_average'),
  "stock_account_id" uuid REFERENCES "account"("id"),
  "cogs_account_id" uuid REFERENCES "account"("id"),
  "opening_account_id" uuid REFERENCES "account"("id"),
  "difference_account_id" uuid REFERENCES "account"("id"),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "message_draft" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "party_account_id" uuid REFERENCES "account"("id") ON DELETE CASCADE,
  "channel" text NOT NULL DEFAULT 'whatsapp'
    CHECK ("channel" IN ('whatsapp', 'email', 'sms')),
  "subject" text,
  "body" text NOT NULL,
  "amount_due" numeric(18, 2),
  "status" text NOT NULL DEFAULT 'draft'
    CHECK ("status" IN ('draft', 'discarded', 'sent')),
  "created_by" text NOT NULL,
  "sent_at" timestamp,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "message_draft_party"
  ON "message_draft" ("company_id", "party_account_id");

ALTER TABLE "stock_movement" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_movement" FORCE ROW LEVEL SECURITY;
ALTER TABLE "stock_config" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_config" FORCE ROW LEVEL SECURITY;
ALTER TABLE "message_draft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "message_draft" FORCE ROW LEVEL SECURITY;

CREATE POLICY "tenant_isolation" ON "stock_movement"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "stock_config"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));
CREATE POLICY "tenant_isolation" ON "message_draft"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

GRANT SELECT, INSERT ON TABLE "stock_movement" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "stock_config" TO "app";
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "message_draft" TO "app";

COMMIT;
