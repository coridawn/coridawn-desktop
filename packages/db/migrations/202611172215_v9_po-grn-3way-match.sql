-- v9 Step 1: Purchase Order, Goods Receipt Note (GRN), 3-Way Match, and Procurement Traceability
BEGIN;

-- 1. Procurement & 3-way match settings on company
ALTER TABLE "company"
  ADD COLUMN IF NOT EXISTS "po_approval_enabled" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "po_approval_threshold" numeric(18, 2) NOT NULL DEFAULT 50000.00,
  ADD COLUMN IF NOT EXISTS "grn_accrual_enabled" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "three_way_match_qty_tolerance_pct" numeric(5, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS "three_way_match_rate_tolerance_pct" numeric(5, 2) NOT NULL DEFAULT 0.00;

-- 2. Seed 'GRN Accrual' system ledger under Current Liabilities for companies missing it
INSERT INTO "account" ("company_id", "account_group_id", "name", "code", "opening_balance", "opening_balance_type", "is_system", "is_party")
SELECT c.id, g.id, 'GRN Accrual', 'GRNI01', '0.00', 'Cr', true, false
FROM "company" c
JOIN "account_group" g ON g.company_id = c.id AND g.reserved_key = 'current_liabilities'
WHERE NOT EXISTS (
  SELECT 1 FROM "account" a
  WHERE a.company_id = c.id AND LOWER(a.name) = 'grn accrual'
);

-- 3. Purchase Order header
CREATE TABLE IF NOT EXISTS "purchase_order" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "po_number" text NOT NULL,
  "po_date" date NOT NULL,
  "expected_delivery_date" date,
  "supplier_account_id" uuid NOT NULL REFERENCES "account"("id"),
  "supplier_name" text NOT NULL,
  "supplier_gstin" text,
  "place_of_supply" text,
  "reference_no" text,
  "delivery_godown_id" uuid REFERENCES "godown"("id"),
  "payment_terms" text,
  "notes" text,
  "status" text NOT NULL DEFAULT 'draft'
    CHECK ("status" IN ('draft', 'pending_approval', 'approved', 'partially_received', 'fully_received', 'closed', 'cancelled')),
  "approval_required" boolean NOT NULL DEFAULT false,
  "approved_by" text,
  "approved_at" timestamp,
  "cancelled_by" text,
  "cancelled_at" timestamp,
  "cancel_reason" text,
  "subtotal" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "tax_total" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "total_amount" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "voucher_id" uuid REFERENCES "voucher"("id"),
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_purchase_order_company_number_active"
  ON "purchase_order" ("company_id", "po_number")
  WHERE "status" <> 'cancelled';

CREATE INDEX IF NOT EXISTS "purchase_order_company_status_date_idx"
  ON "purchase_order" ("company_id", "status", "po_date" DESC);

CREATE INDEX IF NOT EXISTS "purchase_order_company_supplier_idx"
  ON "purchase_order" ("company_id", "supplier_account_id");

-- 4. Purchase Order lines
CREATE TABLE IF NOT EXISTS "purchase_order_line" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "purchase_order_id" uuid NOT NULL REFERENCES "purchase_order"("id") ON DELETE CASCADE,
  "line_no" integer NOT NULL,
  "stock_item_id" uuid REFERENCES "stock_item"("id"),
  "item_name" text NOT NULL,
  "hsn_sac" text,
  "unit_symbol" text,
  "ordered_qty" numeric(18, 4) NOT NULL CHECK ("ordered_qty" > 0),
  "received_qty" numeric(18, 4) NOT NULL DEFAULT 0.0000,
  "billed_qty" numeric(18, 4) NOT NULL DEFAULT 0.0000,
  "rate" numeric(18, 2) NOT NULL CHECK ("rate" >= 0),
  "discount" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "gst_rate" numeric(5, 2) NOT NULL DEFAULT 0.00,
  "tax_amount" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "line_total" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "godown_id" uuid REFERENCES "godown"("id"),
  "notes" text,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "purchase_order_line_po_idx"
  ON "purchase_order_line" ("company_id", "purchase_order_id", "line_no");

-- 5. Goods Receipt Note (GRN) header
CREATE TABLE IF NOT EXISTS "goods_receipt_note" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "grn_number" text NOT NULL,
  "grn_date" date NOT NULL,
  "purchase_order_id" uuid REFERENCES "purchase_order"("id"),
  "supplier_account_id" uuid NOT NULL REFERENCES "account"("id"),
  "supplier_name" text NOT NULL,
  "godown_id" uuid REFERENCES "godown"("id"),
  "supplier_challan_no" text,
  "supplier_challan_date" date,
  "eway_bill_no" text,
  "vehicle_no" text,
  "transporter_name" text,
  "notes" text,
  "status" text NOT NULL DEFAULT 'posted'
    CHECK ("status" IN ('draft', 'posted', 'partially_billed', 'fully_billed', 'cancelled')),
  "voucher_id" uuid REFERENCES "voucher"("id"),
  "subtotal" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "cancelled_by" text,
  "cancelled_at" timestamp,
  "cancel_reason" text,
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_grn_company_number_active"
  ON "goods_receipt_note" ("company_id", "grn_number")
  WHERE "status" <> 'cancelled';

CREATE INDEX IF NOT EXISTS "grn_company_status_date_idx"
  ON "goods_receipt_note" ("company_id", "status", "grn_date" DESC);

CREATE INDEX IF NOT EXISTS "grn_company_po_idx"
  ON "goods_receipt_note" ("company_id", "purchase_order_id");

CREATE INDEX IF NOT EXISTS "grn_company_supplier_idx"
  ON "goods_receipt_note" ("company_id", "supplier_account_id");

-- 6. GRN lines (tracks received, accepted, rejected + batch/serial/expiry + billed qty)
CREATE TABLE IF NOT EXISTS "grn_line" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "grn_id" uuid NOT NULL REFERENCES "goods_receipt_note"("id") ON DELETE CASCADE,
  "purchase_order_line_id" uuid REFERENCES "purchase_order_line"("id"),
  "line_no" integer NOT NULL,
  "stock_item_id" uuid REFERENCES "stock_item"("id"),
  "item_name" text NOT NULL,
  "unit_symbol" text,
  "godown_id" uuid REFERENCES "godown"("id"),
  "received_qty" numeric(18, 4) NOT NULL CHECK ("received_qty" > 0),
  "accepted_qty" numeric(18, 4) NOT NULL CHECK ("accepted_qty" >= 0),
  "rejected_qty" numeric(18, 4) NOT NULL DEFAULT 0.0000 CHECK ("rejected_qty" >= 0),
  "rejection_reason" text,
  "billed_qty" numeric(18, 4) NOT NULL DEFAULT 0.0000,
  "rate" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "batch_name" text,
  "serial_number" text,
  "expiry_date" date,
  "notes" text,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "grn_line_grn_idx"
  ON "grn_line" ("company_id", "grn_id", "line_no");

-- 7. 3-Way Match links between Purchase Bill, PO & GRN
CREATE TABLE IF NOT EXISTS "purchase_bill_match" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "purchase_voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
  "purchase_order_id" uuid REFERENCES "purchase_order"("id"),
  "purchase_order_line_id" uuid REFERENCES "purchase_order_line"("id"),
  "grn_id" uuid REFERENCES "goods_receipt_note"("id"),
  "grn_line_id" uuid REFERENCES "grn_line"("id"),
  "stock_item_id" uuid REFERENCES "stock_item"("id"),
  "ordered_qty" numeric(18, 4) NOT NULL DEFAULT 0.0000,
  "received_qty" numeric(18, 4) NOT NULL DEFAULT 0.0000,
  "billed_qty" numeric(18, 4) NOT NULL DEFAULT 0.0000,
  "po_rate" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "billed_rate" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "qty_variance" numeric(18, 4) NOT NULL DEFAULT 0.0000,
  "rate_variance" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "match_status" text NOT NULL DEFAULT 'matched'
    CHECK ("match_status" IN ('matched', 'variance_within_tolerance', 'variance_overridden', 'unlinked')),
  "override_reason" text,
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "purchase_bill_match_voucher_idx"
  ON "purchase_bill_match" ("company_id", "purchase_voucher_id");

-- 8. Traceability foreign keys on stock_movement, stock_item, and voucher
ALTER TABLE "stock_movement"
  ADD COLUMN IF NOT EXISTS "purchase_order_id" uuid REFERENCES "purchase_order"("id"),
  ADD COLUMN IF NOT EXISTS "grn_id" uuid REFERENCES "goods_receipt_note"("id"),
  ADD COLUMN IF NOT EXISTS "reference_note" text;

ALTER TABLE "stock_item"
  ADD COLUMN IF NOT EXISTS "opening_po_id" uuid REFERENCES "purchase_order"("id"),
  ADD COLUMN IF NOT EXISTS "opening_grn_id" uuid REFERENCES "goods_receipt_note"("id");

ALTER TABLE "voucher"
  ADD COLUMN IF NOT EXISTS "purchase_order_id" uuid REFERENCES "purchase_order"("id"),
  ADD COLUMN IF NOT EXISTS "grn_id" uuid REFERENCES "goods_receipt_note"("id");

-- 9. Forced RLS & app grants on all new procurement tables
DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'purchase_order',
    'purchase_order_line',
    'goods_receipt_note',
    'grn_line',
    'purchase_bill_match'
  ];
BEGIN
  FOREACH t IN ARRAY tables
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant_isolation ON %I', t);
    EXECUTE format(
      'CREATE POLICY tenant_isolation ON %I USING (company_id::text = current_setting(''app.company_id'', true)) WITH CHECK (company_id::text = current_setting(''app.company_id'', true))',
      t
    );
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE %I TO "app"', t);
    END IF;
  END LOOP;
END $$;

COMMIT;
