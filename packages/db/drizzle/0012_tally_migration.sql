-- 0012: TallyPrime 1:1 migration — inventory masters, voucher detail, staging, reconciliation.
-- Forward-only. Adds tenant policies for kernel tables that previously had FORCE RLS with no policy
-- (default-deny even for the app role was masking the gap; the app role now gets an explicit tenant policy).

-- ---------------------------------------------------------------------------
-- 1. Existing tables: Tally identity + fields Tally actually exports
-- ---------------------------------------------------------------------------

ALTER TABLE "account_group"
  ADD COLUMN IF NOT EXISTS "tally_guid" text,
  ADD COLUMN IF NOT EXISTS "parent_name" text,
  ADD COLUMN IF NOT EXISTS "alias" text,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "is_predefined" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_primary" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "normal_balance" text,
  ADD COLUMN IF NOT EXISTS "sort_order" integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "import_job_id" uuid;

ALTER TABLE "account"
  ADD COLUMN IF NOT EXISTS "tally_guid" text,
  ADD COLUMN IF NOT EXISTS "parent_group_name" text,
  ADD COLUMN IF NOT EXISTS "alias" text,
  ADD COLUMN IF NOT EXISTS "is_predefined" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_party" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "party_type" text,
  ADD COLUMN IF NOT EXISTS "gstin" text,
  ADD COLUMN IF NOT EXISTS "pan" text,
  ADD COLUMN IF NOT EXISTS "state_code" text,
  ADD COLUMN IF NOT EXISTS "gst_registration_type" text,
  ADD COLUMN IF NOT EXISTS "bill_wise_enabled" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "credit_period_days" integer,
  ADD COLUMN IF NOT EXISTS "credit_limit" numeric(18,2),
  ADD COLUMN IF NOT EXISTS "address" text,
  ADD COLUMN IF NOT EXISTS "email" text,
  ADD COLUMN IF NOT EXISTS "phone" text,
  ADD COLUMN IF NOT EXISTS "contact_person" text,
  ADD COLUMN IF NOT EXISTS "bank_name" text,
  ADD COLUMN IF NOT EXISTS "bank_account_number" text,
  ADD COLUMN IF NOT EXISTS "bank_ifsc" text,
  ADD COLUMN IF NOT EXISTS "bank_branch" text,
  ADD COLUMN IF NOT EXISTS "closing_balance_source" numeric(18,2),
  ADD COLUMN IF NOT EXISTS "currency_name" text,
  ADD COLUMN IF NOT EXISTS "description" text,
  ADD COLUMN IF NOT EXISTS "import_job_id" uuid;

ALTER TABLE "voucher"
  ADD COLUMN IF NOT EXISTS "source_guid" text,
  ADD COLUMN IF NOT EXISTS "voucher_type_name" text,
  ADD COLUMN IF NOT EXISTS "voucher_subtype" text,
  ADD COLUMN IF NOT EXISTS "party_name" text,
  ADD COLUMN IF NOT EXISTS "party_gstin" text,
  ADD COLUMN IF NOT EXISTS "place_of_supply" text,
  ADD COLUMN IF NOT EXISTS "effective_date" date,
  ADD COLUMN IF NOT EXISTS "reference_no" text,
  ADD COLUMN IF NOT EXISTS "reference_date" date,
  ADD COLUMN IF NOT EXISTS "total_amount" numeric(18,2) NOT NULL DEFAULT '0.00',
  ADD COLUMN IF NOT EXISTS "round_off" numeric(18,2) NOT NULL DEFAULT '0.00',
  ADD COLUMN IF NOT EXISTS "is_invoice" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_cancelled" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_optional" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_post_dated" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "source" text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS "import_job_id" uuid;

ALTER TABLE "voucher_line"
  ADD COLUMN IF NOT EXISTS "ledger_name" text,
  ADD COLUMN IF NOT EXISTS "is_party" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_deemed_positive" boolean,
  ADD COLUMN IF NOT EXISTS "gst_rate" numeric(5,2),
  ADD COLUMN IF NOT EXISTS "tax_amount" numeric(18,2),
  ADD COLUMN IF NOT EXISTS "cost_centre_name" text;

ALTER TABLE "import_job"
  ADD COLUMN IF NOT EXISTS "source_company" text,
  ADD COLUMN IF NOT EXISTS "stage" text NOT NULL DEFAULT 'awaiting_data',
  ADD COLUMN IF NOT EXISTS "tally_meta" jsonb,
  ADD COLUMN IF NOT EXISTS "started_at" timestamp,
  ADD COLUMN IF NOT EXISTS "finished_at" timestamp,
  ADD COLUMN IF NOT EXISTS "last_error" text;

-- ---------------------------------------------------------------------------
-- 2. Inventory + supporting masters
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "unit" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "symbol" text,
  "original_name" text,
  "is_simple" boolean NOT NULL DEFAULT true,
  "decimal_places" integer NOT NULL DEFAULT 0,
  "base_unit" text,
  "additional_unit" text,
  "conversion" numeric(18,6),
  "tally_guid" text,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "stock_group" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "parent_id" uuid,
  "parent_name" text,
  "alias" text,
  "tally_guid" text,
  "is_primary" boolean NOT NULL DEFAULT false,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "stock_category" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "parent_name" text,
  "alias" text,
  "tally_guid" text,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "godown" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "parent_name" text,
  "alias" text,
  "tally_guid" text,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "stock_item" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "alias" text,
  "description" text,
  "stock_group_id" uuid REFERENCES "stock_group"("id"),
  "stock_group_name" text,
  "stock_category_id" uuid REFERENCES "stock_category"("id"),
  "stock_category_name" text,
  "unit_id" uuid REFERENCES "unit"("id"),
  "base_unit" text,
  "alt_unit" text,
  "alt_conversion" numeric(18,6),
  "hsn_sac" text,
  "gst_rate" numeric(5,2),
  "gst_supply_type" text,
  "mrp" numeric(18,2),
  "reorder_level" numeric(18,4),
  "minimum_order_qty" numeric(18,4),
  "opening_quantity" numeric(18,4) NOT NULL DEFAULT '0.0000',
  "opening_rate" numeric(18,2) NOT NULL DEFAULT '0.00',
  "opening_value" numeric(18,2) NOT NULL DEFAULT '0.00',
  "is_batch_wise" boolean NOT NULL DEFAULT false,
  "is_serial_wise" boolean NOT NULL DEFAULT false,
  "is_active" boolean NOT NULL DEFAULT true,
  "standard_cost" numeric(18,2),
  "standard_selling_price" numeric(18,2),
  "tally_guid" text,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "stock_opening" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "stock_item_id" uuid NOT NULL REFERENCES "stock_item"("id") ON DELETE CASCADE,
  "godown_id" uuid REFERENCES "godown"("id"),
  "godown_name" text,
  "batch_name" text,
  "serial_number" text,
  "quantity" numeric(18,4) NOT NULL DEFAULT '0.0000',
  "rate" numeric(18,2) NOT NULL DEFAULT '0.00',
  "value" numeric(18,2) NOT NULL DEFAULT '0.00',
  "manufacturing_date" date,
  "expiry_date" date,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "price_list" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "applicable_from" date,
  "is_active" boolean NOT NULL DEFAULT true,
  "tally_guid" text,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "price_list_line" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "price_list_id" uuid NOT NULL REFERENCES "price_list"("id") ON DELETE CASCADE,
  "stock_item_id" uuid REFERENCES "stock_item"("id") ON DELETE CASCADE,
  "stock_item_name" text,
  "rate" numeric(18,2) NOT NULL DEFAULT '0.00',
  "discount_percent" numeric(9,2),
  "applicable_from" date,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "cost_centre" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "parent_name" text,
  "alias" text,
  "tally_guid" text,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "currency_master" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "symbol" text,
  "formal_name" text,
  "decimal_places" integer NOT NULL DEFAULT 2,
  "is_base" boolean NOT NULL DEFAULT false,
  "tally_guid" text,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "voucher_type" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "parent_name" text,
  "base_type" text,
  "is_active" boolean NOT NULL DEFAULT true,
  "is_predefined" boolean NOT NULL DEFAULT false,
  "numbering_prefix" text,
  "numbering_suffix" text,
  "numbering_start" integer,
  "numbering_padding" integer,
  "tally_guid" text,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 3. Bill-wise, cost centre, stock and tax detail
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "account_opening_bill" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "account_id" uuid NOT NULL REFERENCES "account"("id") ON DELETE CASCADE,
  "bill_name" text NOT NULL,
  "bill_type" text,
  "amount" numeric(18,2) NOT NULL DEFAULT '0.00',
  "balance_type" text NOT NULL DEFAULT 'Dr',
  "due_date" date,
  "credit_period_days" integer,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "bill_allocation" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
  "voucher_line_id" uuid REFERENCES "voucher_line"("id") ON DELETE CASCADE,
  "account_id" uuid REFERENCES "account"("id"),
  "bill_name" text NOT NULL,
  "bill_type" text,
  "amount" numeric(18,2) NOT NULL DEFAULT '0.00',
  "due_date" date,
  "credit_period_days" integer,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "cost_centre_allocation" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
  "voucher_line_id" uuid REFERENCES "voucher_line"("id") ON DELETE CASCADE,
  "cost_centre_id" uuid REFERENCES "cost_centre"("id"),
  "cost_centre_name" text,
  "amount" numeric(18,2) NOT NULL DEFAULT '0.00',
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "voucher_stock_line" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
  "stock_item_id" uuid REFERENCES "stock_item"("id"),
  "stock_item_name" text NOT NULL,
  "godown_id" uuid REFERENCES "godown"("id"),
  "godown_name" text,
  "batch_name" text,
  "serial_number" text,
  "quantity" numeric(18,4) NOT NULL DEFAULT '0.0000',
  "billed_quantity" numeric(18,4) NOT NULL DEFAULT '0.0000',
  "unit_symbol" text,
  "rate" numeric(18,2) NOT NULL DEFAULT '0.00',
  "amount" numeric(18,2) NOT NULL DEFAULT '0.00',
  "discount" numeric(18,2) NOT NULL DEFAULT '0.00',
  "hsn_sac" text,
  "gst_rate" numeric(5,2),
  "is_deemed_positive" boolean,
  "narration" text,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "voucher_tax_line" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "voucher_id" uuid NOT NULL REFERENCES "voucher"("id") ON DELETE CASCADE,
  "ledger_name" text NOT NULL,
  "tax_type" text,
  "rate" numeric(5,2),
  "taxable_value" numeric(18,2) NOT NULL DEFAULT '0.00',
  "amount" numeric(18,2) NOT NULL DEFAULT '0.00',
  "is_deemed_positive" boolean,
  "import_job_id" uuid,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 4. Staging, progress, reconciliation, raw artifacts
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS "import_artifact" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "job_id" uuid NOT NULL REFERENCES "import_job"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "entity" text NOT NULL,
  "sequence" integer NOT NULL DEFAULT 0,
  "content" text NOT NULL,
  "byte_length" integer NOT NULL,
  "content_hash" text NOT NULL,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_import_artifact_content"
  ON "import_artifact"("job_id", "entity", "sequence", "content_hash");

CREATE TABLE IF NOT EXISTS "import_staging" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "job_id" uuid NOT NULL REFERENCES "import_job"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "company_id" uuid,
  "entity" text NOT NULL,
  "source_key" text NOT NULL,
  "source_guid" text,
  "source_name" text,
  "payload" jsonb NOT NULL,
  "payload_hash" text NOT NULL,
  "status" text NOT NULL DEFAULT 'staged',
  "reason_code" text,
  "reason_detail" text,
  "canonical_id" uuid,
  "attempts" integer NOT NULL DEFAULT 0,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "uq_import_staging_key" UNIQUE ("job_id", "entity", "source_key")
);

CREATE TABLE IF NOT EXISTS "import_stage_progress" (
  "job_id" uuid NOT NULL REFERENCES "import_job"("id") ON DELETE CASCADE,
  "entity" text NOT NULL,
  "source_total" integer NOT NULL DEFAULT 0,
  "staged" integer NOT NULL DEFAULT 0,
  "committed" integer NOT NULL DEFAULT 0,
  "quarantined" integer NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'pending',
  "last_error" text,
  "started_at" timestamp,
  "finished_at" timestamp,
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "pk_import_stage_progress" PRIMARY KEY ("job_id", "entity")
);

CREATE TABLE IF NOT EXISTS "import_reconciliation" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "job_id" uuid NOT NULL REFERENCES "import_job"("id") ON DELETE CASCADE,
  "company_id" uuid,
  "name" text NOT NULL,
  "kind" text NOT NULL,
  "source_value" numeric(18,2) NOT NULL DEFAULT '0.00',
  "imported_value" numeric(18,2) NOT NULL DEFAULT '0.00',
  "difference" numeric(18,2) NOT NULL DEFAULT '0.00',
  "status" text NOT NULL DEFAULT 'pending',
  "detail" jsonb,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "uq_import_reconciliation_name" UNIQUE ("job_id", "name")
);

CREATE INDEX IF NOT EXISTS "idx_account_company_guid" ON "account"("company_id", "tally_guid");
CREATE INDEX IF NOT EXISTS "idx_account_company_name" ON "account"("company_id", "name");
CREATE INDEX IF NOT EXISTS "idx_account_group_company_guid" ON "account_group"("company_id", "tally_guid");
CREATE INDEX IF NOT EXISTS "idx_voucher_company_guid" ON "voucher"("company_id", "source_guid");
CREATE INDEX IF NOT EXISTS "idx_voucher_company_date" ON "voucher"("company_id", "date");
CREATE INDEX IF NOT EXISTS "idx_stock_item_company_guid" ON "stock_item"("company_id", "tally_guid");
CREATE INDEX IF NOT EXISTS "idx_stock_item_company_name" ON "stock_item"("company_id", "name");
CREATE INDEX IF NOT EXISTS "idx_import_staging_job_status" ON "import_staging"("job_id", "status");
CREATE INDEX IF NOT EXISTS "idx_import_staging_job_entity" ON "import_staging"("job_id", "entity");
CREATE INDEX IF NOT EXISTS "idx_import_artifact_job" ON "import_artifact"("job_id", "entity", "sequence");

-- ---------------------------------------------------------------------------
-- 5. Row level security
-- ---------------------------------------------------------------------------

-- Kernel tables: explicit tenant policy (previously default-deny under FORCE RLS).
DO $$
DECLARE
  t text;
  tables text[] := ARRAY[
    'account_group', 'account', 'numbering_sequence', 'period_lock',
    'voucher', 'voucher_line', 'account_balance',
    'unit', 'stock_group', 'stock_category', 'godown', 'stock_item', 'stock_opening',
    'price_list', 'price_list_line', 'cost_centre', 'currency_master', 'voucher_type',
    'account_opening_bill', 'bill_allocation', 'cost_centre_allocation',
    'voucher_stock_line', 'voucher_tax_line'
  ];
BEGIN
  FOREACH t IN ARRAY tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', t || '_tenant', t);
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR ALL USING (
         current_setting(''app.company_id'', true) IS NOT NULL
         AND company_id = current_setting(''app.company_id'', true)::uuid
       ) WITH CHECK (
         current_setting(''app.company_id'', true) IS NOT NULL
         AND company_id = current_setting(''app.company_id'', true)::uuid
       )', t || '_tenant', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO app', t);
  END LOOP;
END
$$;

-- Import staging tables: user-scoped (the bridge and the importer both run with app.user_id set).
ALTER TABLE "import_artifact" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_artifact" FORCE ROW LEVEL SECURITY;
ALTER TABLE "import_staging" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_staging" FORCE ROW LEVEL SECURITY;
ALTER TABLE "import_stage_progress" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_stage_progress" FORCE ROW LEVEL SECURITY;
ALTER TABLE "import_reconciliation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "import_reconciliation" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "import_artifact_user" ON "import_artifact";
CREATE POLICY "import_artifact_user" ON "import_artifact"
  FOR ALL USING (
    current_setting('app.user_id', true) IS NOT NULL
    AND user_id = current_setting('app.user_id', true)
  ) WITH CHECK (
    current_setting('app.user_id', true) IS NOT NULL
    AND user_id = current_setting('app.user_id', true)
  );

DROP POLICY IF EXISTS "import_staging_user" ON "import_staging";
CREATE POLICY "import_staging_user" ON "import_staging"
  FOR ALL USING (
    current_setting('app.user_id', true) IS NOT NULL
    AND user_id = current_setting('app.user_id', true)
  ) WITH CHECK (
    current_setting('app.user_id', true) IS NOT NULL
    AND user_id = current_setting('app.user_id', true)
  );

DROP POLICY IF EXISTS "import_stage_progress_user" ON "import_stage_progress";
CREATE POLICY "import_stage_progress_user" ON "import_stage_progress"
  FOR ALL USING (
    current_setting('app.user_id', true) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM import_job j
      WHERE j.id = import_stage_progress.job_id
        AND j.user_id = current_setting('app.user_id', true)
    )
  ) WITH CHECK (
    current_setting('app.user_id', true) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM import_job j
      WHERE j.id = import_stage_progress.job_id
        AND j.user_id = current_setting('app.user_id', true)
    )
  );

DROP POLICY IF EXISTS "import_reconciliation_user" ON "import_reconciliation";
CREATE POLICY "import_reconciliation_user" ON "import_reconciliation"
  FOR ALL USING (
    current_setting('app.user_id', true) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM import_job j
      WHERE j.id = import_reconciliation.job_id
        AND j.user_id = current_setting('app.user_id', true)
    )
  ) WITH CHECK (
    current_setting('app.user_id', true) IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM import_job j
      WHERE j.id = import_reconciliation.job_id
        AND j.user_id = current_setting('app.user_id', true)
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON "import_artifact" TO app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "import_staging" TO app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "import_stage_progress" TO app;
GRANT SELECT, INSERT, UPDATE, DELETE ON "import_reconciliation" TO app;
