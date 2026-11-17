-- v9 Step 2: Ledger-Backed Additional Charges, Statutory TDS/TCS, Service Vouchers & Landed Cost
BEGIN;

-- 1. Party TDS/TCS defaults & entity status on account
ALTER TABLE "account"
  ADD COLUMN IF NOT EXISTS "default_tds_section" text,
  ADD COLUMN IF NOT EXISTS "default_tcs_section" text,
  ADD COLUMN IF NOT EXISTS "entity_status" text
    CHECK ("entity_status" IS NULL OR "entity_status" IN ('individual_huf', 'company_firm_other'));

-- 2. Optional item weight for weight-based landed cost allocation
ALTER TABLE "stock_item"
  ADD COLUMN IF NOT EXISTS "unit_weight" numeric(12, 4);

-- 3. Service voucher & RCM metadata on voucher
ALTER TABLE "voucher"
  ADD COLUMN IF NOT EXISTS "is_service_voucher" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_reverse_charge" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "service_billing_mode" text
    CHECK ("service_billing_mode" IS NULL OR "service_billing_mode" IN ('one_time', 'recurring', 'milestone')),
  ADD COLUMN IF NOT EXISTS "service_milestone_label" text;

-- 4. Additional Charge Master (ledger-backed charges such as Freight, Packing, Insurance, Courier)
CREATE TABLE IF NOT EXISTS "charge_master" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "normalized_name" text NOT NULL,
  "direction" text NOT NULL DEFAULT 'both'
    CHECK ("direction" IN ('sale', 'purchase', 'both')),
  "account_id" uuid NOT NULL REFERENCES "account"("id"),
  "gst_handling" text NOT NULL DEFAULT 'follow_principal'
    CHECK ("gst_handling" IN ('follow_principal', 'sac_rate', 'none')),
  "sac_code" text,
  "gst_rate" numeric(5, 2) NOT NULL DEFAULT 0.00,
  "affects_landed_cost" boolean NOT NULL DEFAULT false,
  "landed_cost_basis" text NOT NULL DEFAULT 'value'
    CHECK ("landed_cost_basis" IN ('value', 'qty', 'weight')),
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_charge_master_company_norm"
  ON "charge_master" ("company_id", "normalized_name");

CREATE INDEX IF NOT EXISTS "charge_master_company_idx"
  ON "charge_master" ("company_id", "is_active");

-- 5. Posted / Saved Additional Charge Lines per Voucher
CREATE TABLE IF NOT EXISTS "voucher_charge_line" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
  "charge_master_id" uuid REFERENCES "charge_master"("id") ON DELETE SET NULL,
  "label" text NOT NULL,
  "account_id" uuid NOT NULL REFERENCES "account"("id"),
  "amount" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "gst_handling" text NOT NULL DEFAULT 'follow_principal'
    CHECK ("gst_handling" IN ('follow_principal', 'sac_rate', 'none')),
  "sac_code" text,
  "gst_rate" numeric(5, 2) NOT NULL DEFAULT 0.00,
  "cgst" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "sgst" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "igst" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "affects_landed_cost" boolean NOT NULL DEFAULT false,
  "landed_cost_basis" text NOT NULL DEFAULT 'value'
    CHECK ("landed_cost_basis" IN ('value', 'qty', 'weight')),
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "voucher_charge_line_voucher_idx"
  ON "voucher_charge_line" ("company_id", "voucher_id");

-- 6. Statutory TDS / TCS Lines per Voucher
CREATE TABLE IF NOT EXISTS "voucher_tds_tcs_line" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
  "kind" text NOT NULL CHECK ("kind" IN ('tds', 'tcs')),
  "direction" text NOT NULL CHECK ("direction" IN ('payable', 'receivable')),
  "section_code" text NOT NULL,
  "statutory_ref" text NOT NULL,
  "base_amount" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "rate" numeric(5, 2) NOT NULL DEFAULT 0.00,
  "tax_amount" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "pan_missing" boolean NOT NULL DEFAULT false,
  "party_pan" text,
  "account_id" uuid NOT NULL REFERENCES "account"("id"),
  "is_rcm" boolean NOT NULL DEFAULT false,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "voucher_tds_tcs_voucher_idx"
  ON "voucher_tds_tcs_line" ("company_id", "voucher_id");

CREATE INDEX IF NOT EXISTS "voucher_tds_tcs_section_idx"
  ON "voucher_tds_tcs_line" ("company_id", "kind", "section_code");

-- 7. Seed missing statutory & charge ledgers for existing companies
INSERT INTO "account" ("company_id", "account_group_id", "name", "code", "opening_balance", "opening_balance_type", "is_system", "is_party")
SELECT c.id, g.id, 'TCS Receivable', 'TCS_REC', '0.00', 'Dr', true, false
FROM "company" c
JOIN "account_group" g ON g.company_id = c.id AND g.reserved_key = 'current_assets'
WHERE NOT EXISTS (
  SELECT 1 FROM "account" a
  WHERE a.company_id = c.id AND LOWER(a.name) = 'tcs receivable'
);

INSERT INTO "account" ("company_id", "account_group_id", "name", "code", "opening_balance", "opening_balance_type", "is_system", "is_party")
SELECT c.id, g.id, 'Packing & Handling', 'PACKING', '0.00', 'Dr', false, false
FROM "company" c
JOIN "account_group" g ON g.company_id = c.id AND g.reserved_key = 'direct_expenses'
WHERE NOT EXISTS (
  SELECT 1 FROM "account" a
  WHERE a.company_id = c.id AND LOWER(a.name) = 'packing & handling'
);

INSERT INTO "account" ("company_id", "account_group_id", "name", "code", "opening_balance", "opening_balance_type", "is_system", "is_party")
SELECT c.id, g.id, 'Other Service Charges', 'SVC_CHG', '0.00', 'Cr', false, false
FROM "company" c
JOIN "account_group" g ON g.company_id = c.id AND g.reserved_key = 'indirect_incomes'
WHERE NOT EXISTS (
  SELECT 1 FROM "account" a
  WHERE a.company_id = c.id AND LOWER(a.name) = 'other service charges'
);

-- 8. Seed starter charge_master templates per company where Freight Charges / Packing & Handling exist
INSERT INTO "charge_master" (
  "company_id", "name", "normalized_name", "direction", "account_id",
  "gst_handling", "sac_code", "gst_rate", "affects_landed_cost", "landed_cost_basis"
)
SELECT c.id, 'Freight & Forwarding', 'freightforwarding', 'both', a.id,
       'follow_principal', '996511', 18.00, true, 'value'
FROM "company" c
JOIN "account" a ON a.company_id = c.id AND LOWER(a.name) = 'freight charges'
ON CONFLICT ("company_id", "normalized_name") DO NOTHING;

INSERT INTO "charge_master" (
  "company_id", "name", "normalized_name", "direction", "account_id",
  "gst_handling", "sac_code", "gst_rate", "affects_landed_cost", "landed_cost_basis"
)
SELECT c.id, 'Packing & Handling', 'packinghandling', 'both', a.id,
       'follow_principal', '998549', 18.00, true, 'qty'
FROM "company" c
JOIN "account" a ON a.company_id = c.id AND LOWER(a.name) = 'packing & handling'
ON CONFLICT ("company_id", "normalized_name") DO NOTHING;

INSERT INTO "charge_master" (
  "company_id", "name", "normalized_name", "direction", "account_id",
  "gst_handling", "sac_code", "gst_rate", "affects_landed_cost", "landed_cost_basis"
)
SELECT c.id, 'Other Service Charges', 'otherservicecharges', 'sale', a.id,
       'sac_rate', '999799', 18.00, false, 'value'
FROM "company" c
JOIN "account" a ON a.company_id = c.id AND LOWER(a.name) = 'other service charges'
ON CONFLICT ("company_id", "normalized_name") DO NOTHING;

-- 9. Forced RLS & app grants on new charge / statutory tax tables
DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'charge_master',
    'voucher_charge_line',
    'voucher_tds_tcs_line'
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
