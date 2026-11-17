BEGIN;

-- 1. Bilingual UI & Indi AI language preferences on company
ALTER TABLE "company"
  ADD COLUMN IF NOT EXISTS "ui_locale" text NOT NULL DEFAULT 'en',
  ADD COLUMN IF NOT EXISTS "ai_language" text NOT NULL DEFAULT 'en';

-- 2. Party / account GSTIN verification status tracking (conditional per schema deployment)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'party') THEN
    ALTER TABLE "party"
      ADD COLUMN IF NOT EXISTS "gstin_verified_at" timestamp,
      ADD COLUMN IF NOT EXISTS "gstin_status" text;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'account') THEN
    ALTER TABLE "account"
      ADD COLUMN IF NOT EXISTS "gstin_verified_at" timestamp,
      ADD COLUMN IF NOT EXISTS "gstin_status" text;
  END IF;
END $$;

-- 3. GSTIN Lookup Cache (24h TTL per tenant, audit-logged)
CREATE TABLE IF NOT EXISTS "gstin_lookup_cache" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "gstin" text NOT NULL,
  "legal_name" text,
  "trade_name" text,
  "status" text NOT NULL DEFAULT 'unknown',
  "taxpayer_type" text,
  "state_code" text,
  "state_name" text,
  "pan" text,
  "entity_type" text,
  "registration_date" text,
  "address_json" jsonb,
  "provider" text NOT NULL DEFAULT 'manual',
  "is_mock" boolean NOT NULL DEFAULT false,
  "raw_payload" jsonb,
  "fetched_at" timestamp NOT NULL DEFAULT NOW(),
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS "gstin_lookup_cache_company_gstin_uq"
  ON "gstin_lookup_cache" ("company_id", "gstin");

-- 4. GSTR-2B Reconciliation Runs & Lines
CREATE TABLE IF NOT EXISTS "gstr2b_reconciliation_run" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "return_period" text NOT NULL,
  "gstin" text,
  "file_name" text,
  "total_records" integer NOT NULL DEFAULT 0,
  "matched_count" integer NOT NULL DEFAULT 0,
  "mismatch_count" integer NOT NULL DEFAULT 0,
  "missing_in_books_count" integer NOT NULL DEFAULT 0,
  "missing_in_2b_count" integer NOT NULL DEFAULT 0,
  "eligible_itc" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "at_risk_itc" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "summary_json" jsonb,
  "created_by" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "gstr2b_run_company_period_idx"
  ON "gstr2b_reconciliation_run" ("company_id", "return_period", "created_at" DESC);

CREATE TABLE IF NOT EXISTS "gstr2b_reconciliation_line" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "run_id" uuid NOT NULL REFERENCES "gstr2b_reconciliation_run"("id") ON DELETE CASCADE,
  "supplier_gstin" text NOT NULL,
  "supplier_name" text,
  "invoice_no" text NOT NULL,
  "invoice_date" text,
  "taxable_value" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "igst" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "cgst" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "sgst" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "cess" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "books_taxable_value" numeric(18, 2),
  "books_tax_total" numeric(18, 2),
  "difference_amount" numeric(18, 2) NOT NULL DEFAULT 0.00,
  "match_status" text NOT NULL
    CHECK ("match_status" IN ('matched', 'value_mismatch', 'missing_in_books', 'missing_in_2b')),
  "matched_voucher_id" uuid REFERENCES "voucher"("id") ON DELETE SET NULL,
  "notes" text,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "gstr2b_line_run_idx"
  ON "gstr2b_reconciliation_line" ("company_id", "run_id", "match_status");

-- 5. Forced RLS + tenant_isolation + app role grants
DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'gstin_lookup_cache',
    'gstr2b_reconciliation_run',
    'gstr2b_reconciliation_line'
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
