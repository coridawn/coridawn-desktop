-- Integration Pass 2 (Lane C UI/Hybrid + Lane D Controlling)
-- Sequential additive migration strictly after 202612232340_pass1_connectors-and-ai-capture.sql.
-- All tenant tables enforce ENABLE + FORCE ROW LEVEL SECURITY with app.company_id isolation.

-- ============================================================================
-- Lane C — Shared Team DataGrid Presets (P8-01)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "saved_grid_views" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "grid_key" text NOT NULL,
  "name" text NOT NULL,
  "scope" text DEFAULT 'team' NOT NULL,
  "owner_user_id" text NOT NULL,
  "state_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "is_default" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "saved_grid_views_company_grid_idx"
  ON "saved_grid_views" ("company_id", "grid_key");

-- ============================================================================
-- Lane D — Manufacturing BOM & Runs (P4-02)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "bom_header" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "name" text NOT NULL,
  "finished_good_item_id" uuid NOT NULL REFERENCES "stock_item"("id"),
  "base_output_qty" numeric(18, 6) DEFAULT 1.000000 NOT NULL,
  "standard_yield_pct" numeric(9, 4) DEFAULT 100.0000 NOT NULL,
  "overhead_per_unit" numeric(18, 6) DEFAULT 0.000000 NOT NULL,
  "overhead_account_id" uuid REFERENCES "account"("id"),
  "usage_variance_account_id" uuid REFERENCES "account"("id"),
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "bom_header_company_code_unique" UNIQUE ("company_id", "code")
);

CREATE TABLE IF NOT EXISTS "bom_component" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "bom_id" uuid NOT NULL REFERENCES "bom_header"("id") ON DELETE CASCADE,
  "stock_item_id" uuid NOT NULL REFERENCES "stock_item"("id"),
  "standard_qty_per_batch" numeric(18, 6) NOT NULL,
  "scrap_pct" numeric(9, 4) DEFAULT 0.0000 NOT NULL,
  "raw_material_account_id" uuid REFERENCES "account"("id")
);

CREATE INDEX IF NOT EXISTS "bom_component_company_bom_idx"
  ON "bom_component" ("company_id", "bom_id");

CREATE TABLE IF NOT EXISTS "bom_by_product" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "bom_id" uuid NOT NULL REFERENCES "bom_header"("id") ON DELETE CASCADE,
  "stock_item_id" uuid NOT NULL REFERENCES "stock_item"("id"),
  "expected_qty_per_batch" numeric(18, 6) NOT NULL,
  "recovery_unit_rate" numeric(18, 6) DEFAULT 0.000000 NOT NULL,
  "recovery_account_id" uuid REFERENCES "account"("id")
);

CREATE INDEX IF NOT EXISTS "bom_by_product_company_bom_idx"
  ON "bom_by_product" ("company_id", "bom_id");

CREATE TABLE IF NOT EXISTS "manufacturing_run" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "bom_id" uuid NOT NULL REFERENCES "bom_header"("id"),
  "run_date" date NOT NULL,
  "batch_reference" text,
  "planned_output_qty" numeric(18, 6) NOT NULL,
  "actual_output_qty" numeric(18, 6) NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "voucher_id" uuid REFERENCES "voucher"("id") ON DELETE SET NULL,
  "summary_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "manufacturing_run_company_date_status_idx"
  ON "manufacturing_run" ("company_id", "run_date", "status");

-- ============================================================================
-- Lane D — Extended 3-Way Match Tax Variance (P4-02)
-- ============================================================================

ALTER TABLE "purchase_bill_match"
  ADD COLUMN IF NOT EXISTS "po_tax_amount" numeric(18, 2) DEFAULT 0.00 NOT NULL,
  ADD COLUMN IF NOT EXISTS "invoice_tax_amount" numeric(18, 2) DEFAULT 0.00 NOT NULL,
  ADD COLUMN IF NOT EXISTS "tax_variance" numeric(18, 2) DEFAULT 0.00 NOT NULL,
  ADD COLUMN IF NOT EXISTS "flags_json" jsonb DEFAULT '[]'::jsonb NOT NULL;

-- ============================================================================
-- Lane D — Banking AA Consent & Draft Recon (P6-02)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "aa_consent" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "provider_name" text NOT NULL,
  "customer_aa_id" text NOT NULL,
  "consent_handle" text NOT NULL,
  "consent_id" text,
  "status" text DEFAULT 'pending' NOT NULL,
  "fi_types_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "data_from" date,
  "data_to" date,
  "expires_at" timestamp with time zone,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "aa_consent_company_handle_unique" UNIQUE ("company_id", "consent_handle")
);

CREATE TABLE IF NOT EXISTS "bank_recon_draft" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "bank_statement_row_id" uuid NOT NULL REFERENCES "bank_statement_row"("id") ON DELETE CASCADE,
  "kind" text NOT NULL,
  "confidence" numeric(5, 4) DEFAULT 0.0000 NOT NULL,
  "matched_invoice_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "tds_section_code" text,
  "tds_amount" numeric(18, 2) DEFAULT 0.00 NOT NULL,
  "rationale" text,
  "draft_lines_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "status" text DEFAULT 'suggested' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "bank_recon_draft_company_status_row_idx"
  ON "bank_recon_draft" ("company_id", "status", "bank_statement_row_id");

CREATE TABLE IF NOT EXISTS "cashflow_forecast_assumption" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "category" text NOT NULL,
  "label" text NOT NULL,
  "due_date" date NOT NULL,
  "amount" numeric(18, 2) NOT NULL,
  "is_recurring" boolean DEFAULT false NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "cashflow_forecast_assumption_company_due_idx"
  ON "cashflow_forecast_assumption" ("company_id", "due_date");

-- ============================================================================
-- Lane D — Prepaid / Deferred Amortization (P6-03)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "amortization_schedule" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "label" text NOT NULL,
  "kind" text NOT NULL,
  "method" text DEFAULT 'straight_line' NOT NULL,
  "total_amount" numeric(18, 2) NOT NULL,
  "start_date" date NOT NULL,
  "periods" integer NOT NULL,
  "deferral_account_id" uuid REFERENCES "account"("id"),
  "pnl_account_id" uuid REFERENCES "account"("id"),
  "cost_centre_id" uuid REFERENCES "cost_centre"("id"),
  "profit_centre_id" uuid REFERENCES "profit_centre"("id"),
  "status" text DEFAULT 'draft' NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "amortization_period_line" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "schedule_id" uuid NOT NULL REFERENCES "amortization_schedule"("id") ON DELETE CASCADE,
  "period_number" integer NOT NULL,
  "period_month" text NOT NULL,
  "posting_date" date NOT NULL,
  "amount" numeric(18, 2) NOT NULL,
  "closing_balance" numeric(18, 2) NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "voucher_id" uuid REFERENCES "voucher"("id") ON DELETE SET NULL,
  CONSTRAINT "amortization_period_line_unique" UNIQUE ("company_id", "schedule_id", "period_number")
);

-- ============================================================================
-- Lane D — Fixed Asset Register & Tax Depreciation Blocks (P6-03)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "tax_depreciation_block" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "block_name" text NOT NULL,
  "block_rate_pct" numeric(9, 4) NOT NULL,
  "half_year_multiplier" numeric(5, 4) DEFAULT 0.5000 NOT NULL,
  "opening_wdv" numeric(18, 2) DEFAULT 0.00 NOT NULL,
  "fiscal_year_name" text NOT NULL
);

CREATE TABLE IF NOT EXISTS "fixed_asset" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "asset_code" text NOT NULL,
  "asset_name" text NOT NULL,
  "book_method" text DEFAULT 'slm' NOT NULL,
  "original_cost" numeric(18, 2) NOT NULL,
  "salvage_value" numeric(18, 2) DEFAULT 0.00 NOT NULL,
  "opening_wdv" numeric(18, 2) DEFAULT 0.00 NOT NULL,
  "useful_life_years" numeric(9, 4),
  "annual_rate_pct" numeric(9, 4),
  "put_to_use_date" date NOT NULL,
  "tax_block_id" uuid REFERENCES "tax_depreciation_block"("id"),
  "depreciation_expense_account_id" uuid REFERENCES "account"("id"),
  "accumulated_depreciation_account_id" uuid REFERENCES "account"("id"),
  "cost_centre_id" uuid REFERENCES "cost_centre"("id"),
  "profit_centre_id" uuid REFERENCES "profit_centre"("id"),
  "status" text DEFAULT 'active' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "fixed_asset_company_code_unique" UNIQUE ("company_id", "asset_code")
);

CREATE TABLE IF NOT EXISTS "depreciation_run" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "fiscal_year_name" text NOT NULL,
  "run_type" text NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "total_depreciation" numeric(18, 2) DEFAULT 0.00 NOT NULL,
  "summary_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- ============================================================================
-- Lane D — Multi-Entity Consolidation (P6-01)
-- ============================================================================

CREATE TABLE IF NOT EXISTS "consolidation_group" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "name" text NOT NULL,
  "reporting_currency" text DEFAULT 'INR' NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "consolidation_entity_member" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "group_id" uuid NOT NULL REFERENCES "consolidation_group"("id") ON DELETE CASCADE,
  "member_company_id" uuid NOT NULL,
  "gstin" text,
  "ownership_pct" numeric(7, 4) DEFAULT 100.0000 NOT NULL,
  "is_parent" boolean DEFAULT false NOT NULL,
  CONSTRAINT "consolidation_entity_member_unique" UNIQUE ("company_id", "group_id", "member_company_id")
);

CREATE TABLE IF NOT EXISTS "ic_elimination_draft" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "group_id" uuid NOT NULL REFERENCES "consolidation_group"("id") ON DELETE CASCADE,
  "as_of_date" date NOT NULL,
  "category" text NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "total_amount" numeric(18, 2) DEFAULT 0.00 NOT NULL,
  "draft_lines_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "mismatches_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

-- ============================================================================
-- ENABLE + FORCE ROW LEVEL SECURITY + Tenant Policies + Role Grants
-- ============================================================================

DO $$
DECLARE
  t text;
  app_role text;
  tables text[] := ARRAY[
    'saved_grid_views',
    'bom_header',
    'bom_component',
    'bom_by_product',
    'manufacturing_run',
    'aa_consent',
    'bank_recon_draft',
    'cashflow_forecast_assumption',
    'amortization_schedule',
    'amortization_period_line',
    'tax_depreciation_block',
    'fixed_asset',
    'depreciation_run',
    'consolidation_group',
    'consolidation_entity_member',
    'ic_elimination_draft'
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
