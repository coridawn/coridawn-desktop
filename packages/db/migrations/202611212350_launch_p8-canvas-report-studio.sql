-- Phase 8: Home Canvas Layouts, Custom Cards, Visual & Guarded SQL Report Studio

CREATE TABLE IF NOT EXISTS dashboard_layout (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  preset_key text NOT NULL DEFAULT 'owner',
  cards_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_dashboard_layout_company_user UNIQUE (company_id, user_id)
);

CREATE TABLE IF NOT EXISTS dashboard_custom_card (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  created_by_user_id text NOT NULL,
  title text NOT NULL,
  metric_key text NOT NULL,
  aggregation text NOT NULL DEFAULT 'sum',
  group_by text NOT NULL DEFAULT 'month',
  chart_type text NOT NULL DEFAULT 'bar',
  comparison_mode text NOT NULL DEFAULT 'none',
  col_span integer NOT NULL DEFAULT 6,
  row_span integer NOT NULL DEFAULT 1,
  config_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dashboard_custom_card_company
  ON dashboard_custom_card (company_id, created_at DESC);

CREATE TABLE IF NOT EXISTS saved_report (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  created_by_user_id text NOT NULL,
  name text NOT NULL,
  description text,
  mode text NOT NULL CHECK (mode IN ('visual', 'sql')),
  dataset_key text,
  spec_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  sql_query text,
  is_shared boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_saved_report_company
  ON saved_report (company_id, mode, updated_at DESC);

CREATE TABLE IF NOT EXISTS report_studio_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('visual', 'sql', 'custom_card')),
  query_text text,
  row_count integer NOT NULL DEFAULT 0,
  duration_ms integer NOT NULL DEFAULT 0,
  status text NOT NULL CHECK (status IN ('ok', 'rejected', 'error')),
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_report_studio_audit_company_created
  ON report_studio_audit (company_id, created_at DESC);

CREATE SCHEMA IF NOT EXISTS reporting;

CREATE OR REPLACE VIEW reporting.rpt_vouchers AS
SELECT
  v.id,
  v.voucher_number,
  v.voucher_type,
  v.date AS voucher_date,
  v.status,
  v.party_name,
  v.party_gstin,
  v.place_of_supply,
  v.total_amount,
  v.is_invoice,
  v.is_cancelled,
  v.due_date,
  v.credit_days,
  v.default_cost_centre_id,
  v.default_profit_centre_id,
  v.narration,
  v.created_at
FROM voucher v
WHERE v.company_id = NULLIF(current_setting('app.company_id', true), '')::uuid;

CREATE OR REPLACE VIEW reporting.rpt_ledger_entries AS
SELECT
  vl.id AS entry_id,
  v.id AS voucher_id,
  v.voucher_number,
  v.voucher_type,
  v.date AS voucher_date,
  a.id AS account_id,
  a.name AS account_name,
  ag.name AS group_name,
  ag.nature,
  ag.reserved_key,
  vl.debit,
  vl.credit,
  vl.narration,
  vl.profit_centre_id
FROM voucher_line vl
JOIN voucher v ON v.id = vl.voucher_id
JOIN account a ON a.id = vl.account_id
JOIN account_group ag ON ag.id = a.account_group_id
WHERE v.company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
  AND v.status = 'posted'
  AND v.is_cancelled = false;

CREATE OR REPLACE VIEW reporting.rpt_invoices AS
SELECT
  v.id,
  v.voucher_number AS invoice_number,
  v.date AS invoice_date,
  v.due_date,
  v.party_name,
  v.party_gstin,
  v.place_of_supply,
  v.total_amount,
  v.status,
  v.narration
FROM voucher v
WHERE v.company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
  AND v.voucher_type = 'sales'
  AND v.status = 'posted'
  AND v.is_cancelled = false;

CREATE OR REPLACE VIEW reporting.rpt_bills AS
SELECT
  v.id,
  v.voucher_number AS bill_number,
  v.date AS bill_date,
  v.due_date,
  v.party_name,
  v.party_gstin,
  v.total_amount,
  v.status,
  v.purchase_order_id,
  v.grn_id,
  v.narration
FROM voucher v
WHERE v.company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
  AND v.voucher_type = 'purchase'
  AND v.status = 'posted'
  AND v.is_cancelled = false;

CREATE OR REPLACE VIEW reporting.rpt_parties AS
SELECT
  a.id,
  a.name,
  a.alias,
  a.ledger_kind,
  a.party_type,
  a.gstin,
  a.state_code,
  a.credit_period_days,
  a.credit_limit,
  a.opening_balance,
  a.opening_balance_type,
  a.is_archived
FROM account a
WHERE a.company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
  AND a.is_party = true;

CREATE OR REPLACE VIEW reporting.rpt_items_stock AS
SELECT
  si.id,
  si.name,
  si.alias,
  si.item_type,
  si.hsn_sac,
  si.gst_rate,
  si.taxability,
  si.opening_quantity,
  si.opening_rate,
  si.opening_value,
  si.standard_cost,
  si.standard_selling_price,
  si.reorder_level,
  si.is_active
FROM stock_item si
WHERE si.company_id = NULLIF(current_setting('app.company_id', true), '')::uuid;

CREATE OR REPLACE VIEW reporting.rpt_cost_centres AS
SELECT
  cc.id,
  cc.code,
  cc.name,
  cc.type,
  cc.status,
  cc.default_profit_centre_id,
  cc.budget_control_mode,
  cc.notes
FROM cost_centre cc
WHERE cc.company_id = NULLIF(current_setting('app.company_id', true), '')::uuid;

CREATE OR REPLACE VIEW reporting.rpt_budgets AS
SELECT
  b.id AS budget_id,
  b.fiscal_year_name,
  b.name AS budget_name,
  b.dimension,
  b.version,
  b.status,
  bl.id AS line_id,
  bl.dimension_id,
  bl.account_id,
  bl.account_group_id,
  ROUND(bl.total_paise::numeric / 100.0, 2) AS annual_budget_amount
FROM budget b
JOIN budget_line bl ON bl.budget_id = b.id
WHERE b.company_id = NULLIF(current_setting('app.company_id', true), '')::uuid;

DO $$
DECLARE
  tbl text;
  app_role text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['dashboard_custom_card', 'saved_report', 'report_studio_audit']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE tablename = tbl AND policyname = tbl || '_tenant_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON %I USING (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid)',
        tbl || '_tenant_isolation',
        tbl
      );
    END IF;
  END LOOP;

  ALTER TABLE dashboard_layout ENABLE ROW LEVEL SECURITY;
  ALTER TABLE dashboard_layout FORCE ROW LEVEL SECURITY;
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'dashboard_layout' AND policyname = 'dashboard_layout_user_isolation'
  ) THEN
    CREATE POLICY dashboard_layout_user_isolation ON dashboard_layout
      USING (
        company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
        AND (
          NULLIF(current_setting('app.user_id', true), '') IS NULL
          OR user_id = current_setting('app.user_id', true)
        )
      )
      WITH CHECK (
        company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
        AND (
          NULLIF(current_setting('app.user_id', true), '') IS NULL
          OR user_id = current_setting('app.user_id', true)
        )
      );
  END IF;

  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE dashboard_layout, dashboard_custom_card, saved_report, report_studio_audit TO %I', app_role);
      EXECUTE format('GRANT USAGE ON SCHEMA reporting TO %I', app_role);
      EXECUTE format('GRANT SELECT ON ALL TABLES IN SCHEMA reporting TO %I', app_role);
    END IF;
  END LOOP;
END $$;
