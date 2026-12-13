-- Wave 2: Enterprise Mastery & Beyond-SAP Expansion for Cost & Profit Centres
-- Additive & idempotent migration with ENABLE + FORCE RLS on all new tenant tables.

-- 1. Module 1: Lifecycle States, Granular Posting Lock Matrix, Branch Scope & Custom Attributes
ALTER TABLE cost_centre
  ADD COLUMN IF NOT EXISTS lifecycle_state text NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS lock_actual_primary_costs boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lock_actual_secondary_allocations boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lock_actual_revenues boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lock_plan_budgets boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lock_po_commitments boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS branch_scope text,
  ADD COLUMN IF NOT EXISTS custom_attributes_json jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE profit_centre
  ADD COLUMN IF NOT EXISTS lifecycle_state text NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS lock_actual_primary_costs boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lock_actual_secondary_allocations boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lock_actual_revenues boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lock_plan_budgets boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lock_po_commitments boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS branch_scope text,
  ADD COLUMN IF NOT EXISTS custom_attributes_json jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE IF NOT EXISTS cc_pc_master_version (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  dimension text NOT NULL CHECK (dimension IN ('cost_centre', 'profit_centre')),
  centre_id uuid NOT NULL,
  effective_from date NOT NULL,
  effective_to date,
  parent_id uuid,
  category_id uuid,
  default_profit_centre_id uuid,
  segment_id uuid,
  responsible_person_id text,
  snapshot_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by text,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cc_pc_master_version_lookup
  ON cc_pc_master_version (company_id, dimension, centre_id, effective_from);

ALTER TABLE cc_pc_master_version ENABLE ROW LEVEL SECURITY;
ALTER TABLE cc_pc_master_version FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cc_pc_master_version_tenant_isolation ON cc_pc_master_version;
CREATE POLICY cc_pc_master_version_tenant_isolation ON cc_pc_master_version
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS cc_pc_master_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  dimension text NOT NULL CHECK (dimension IN ('cost_centre', 'profit_centre')),
  centre_id uuid NOT NULL,
  field_name text NOT NULL,
  old_value text,
  new_value text,
  effective_date date,
  changed_by text NOT NULL,
  changed_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cc_pc_master_audit_lookup
  ON cc_pc_master_audit_log (company_id, dimension, centre_id, changed_at DESC);

ALTER TABLE cc_pc_master_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE cc_pc_master_audit_log FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cc_pc_master_audit_log_tenant_isolation ON cc_pc_master_audit_log;
CREATE POLICY cc_pc_master_audit_log_tenant_isolation ON cc_pc_master_audit_log
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

-- 2. Module 2: Alternative Hierarchies, Flexible Hierarchies, Cost Category Rules & Custom Attributes
CREATE TABLE IF NOT EXISTS cpc_alt_hierarchy (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  dimension text NOT NULL CHECK (dimension IN ('cost_centre', 'profit_centre')),
  name text NOT NULL,
  hierarchy_type text NOT NULL DEFAULT 'manual' CHECK (hierarchy_type IN ('manual', 'flexible')),
  group_by_attribute text,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_by text,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cpc_alt_hierarchy_name
  ON cpc_alt_hierarchy (company_id, dimension, name);

ALTER TABLE cpc_alt_hierarchy ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_alt_hierarchy FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_alt_hierarchy_tenant_isolation ON cpc_alt_hierarchy;
CREATE POLICY cpc_alt_hierarchy_tenant_isolation ON cpc_alt_hierarchy
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS cpc_alt_hierarchy_node (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  hierarchy_id uuid NOT NULL REFERENCES cpc_alt_hierarchy(id) ON DELETE CASCADE,
  parent_node_id uuid,
  name text NOT NULL,
  centre_id uuid,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cpc_alt_hierarchy_node_lookup
  ON cpc_alt_hierarchy_node (company_id, hierarchy_id, parent_node_id);

ALTER TABLE cpc_alt_hierarchy_node ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_alt_hierarchy_node FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_alt_hierarchy_node_tenant_isolation ON cpc_alt_hierarchy_node;
CREATE POLICY cpc_alt_hierarchy_node_tenant_isolation ON cpc_alt_hierarchy_node
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS cpc_custom_attribute_def (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  dimension text NOT NULL CHECK (dimension IN ('cost_centre', 'profit_centre')),
  attr_key text NOT NULL,
  label text NOT NULL,
  field_type text NOT NULL DEFAULT 'text' CHECK (field_type IN ('text', 'select', 'number', 'date')),
  options_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cpc_custom_attr_key
  ON cpc_custom_attribute_def (company_id, dimension, attr_key);

ALTER TABLE cpc_custom_attribute_def ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_custom_attribute_def FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_custom_attribute_def_tenant_isolation ON cpc_custom_attribute_def;
CREATE POLICY cpc_custom_attribute_def_tenant_isolation ON cpc_custom_attribute_def
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS cost_category_group_rule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  cost_category_id uuid NOT NULL REFERENCES cost_category(id) ON DELETE CASCADE,
  account_group_id uuid NOT NULL REFERENCES account_group(id) ON DELETE CASCADE,
  validation_mode text NOT NULL DEFAULT 'optional' CHECK (validation_mode IN ('required', 'optional', 'disabled')),
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cost_cat_group_rule
  ON cost_category_group_rule (company_id, cost_category_id, account_group_id);

ALTER TABLE cost_category_group_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE cost_category_group_rule FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cost_category_group_rule_tenant_isolation ON cost_category_group_rule;
CREATE POLICY cost_category_group_rule_tenant_isolation ON cost_category_group_rule
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

-- 3. Module 3 & 4: Document Splitting, Zero-Balance Clearing & Inter-PC Transfer Pricing
ALTER TABLE voucher_line
  ADD COLUMN IF NOT EXISTS is_split_generated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS split_source_line_id uuid,
  ADD COLUMN IF NOT EXISTS is_inter_pc_transfer boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS transfer_pricing_mode text;

CREATE INDEX IF NOT EXISTS idx_voucher_line_inter_pc
  ON voucher_line (company_id, is_inter_pc_transfer)
  WHERE is_inter_pc_transfer = true;

CREATE TABLE IF NOT EXISTS inter_pc_transfer_rule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  from_profit_centre_id uuid NOT NULL REFERENCES profit_centre(id) ON DELETE CASCADE,
  to_profit_centre_id uuid NOT NULL REFERENCES profit_centre(id) ON DELETE CASCADE,
  pricing_mode text NOT NULL DEFAULT 'actual_cost' CHECK (pricing_mode IN ('actual_cost', 'standard_cost', 'cost_plus_pct', 'market_price')),
  markup_percent numeric(9, 4) NOT NULL DEFAULT 0.0000,
  standard_rate numeric(18, 2),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inter_pc_transfer_rule_lookup
  ON inter_pc_transfer_rule (company_id, from_profit_centre_id, to_profit_centre_id);

ALTER TABLE inter_pc_transfer_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE inter_pc_transfer_rule FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS inter_pc_transfer_rule_tenant_isolation ON inter_pc_transfer_rule;
CREATE POLICY inter_pc_transfer_rule_tenant_isolation ON inter_pc_transfer_rule
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

-- 4. Module 5: SKF fixed/total, Activity Types & Internal Orders / Temporary Cost Collectors
ALTER TABLE statistical_key_figure
  ADD COLUMN IF NOT EXISTS skf_type text NOT NULL DEFAULT 'fixed';

ALTER TABLE statistical_key_value
  ADD COLUMN IF NOT EXISTS profit_centre_id uuid;

CREATE TABLE IF NOT EXISTS cpc_activity_type (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  cost_centre_id uuid NOT NULL REFERENCES cost_centre(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  uom text NOT NULL DEFAULT 'Hours',
  planned_rate_paise bigint NOT NULL DEFAULT 0,
  actual_rate_paise bigint,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cpc_activity_type_code
  ON cpc_activity_type (company_id, cost_centre_id, code);

ALTER TABLE cpc_activity_type ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_activity_type FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_activity_type_tenant_isolation ON cpc_activity_type;
CREATE POLICY cpc_activity_type_tenant_isolation ON cpc_activity_type
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS cpc_activity_output (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  activity_type_id uuid NOT NULL REFERENCES cpc_activity_type(id) ON DELETE CASCADE,
  period_month text NOT NULL,
  planned_qty numeric(18, 4) NOT NULL DEFAULT 0,
  actual_qty numeric(18, 4) NOT NULL DEFAULT 0,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cpc_activity_output_period
  ON cpc_activity_output (company_id, activity_type_id, period_month);

ALTER TABLE cpc_activity_output ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_activity_output FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_activity_output_tenant_isolation ON cpc_activity_output;
CREATE POLICY cpc_activity_output_tenant_isolation ON cpc_activity_output
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS cpc_internal_order (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  code text NOT NULL,
  name text NOT NULL,
  order_type text NOT NULL DEFAULT 'project' CHECK (order_type IN ('expo', 'overhaul', 'project', 'cwip', 'other')),
  valid_from date,
  valid_to date,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('DRAFT', 'ACTIVE', 'SETTLED', 'CLOSED')),
  budget_paise bigint NOT NULL DEFAULT 0,
  accumulated_cost_paise bigint NOT NULL DEFAULT 0,
  settlement_rules_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by text,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cpc_internal_order_code
  ON cpc_internal_order (company_id, code);

ALTER TABLE cpc_internal_order ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_internal_order FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_internal_order_tenant_isolation ON cpc_internal_order;
CREATE POLICY cpc_internal_order_tenant_isolation ON cpc_internal_order
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS cpc_internal_order_settlement (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES cpc_internal_order(id) ON DELETE CASCADE,
  period_month text NOT NULL,
  total_settled_paise bigint NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  settlement_lines_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  reversed_at timestamp,
  created_by text,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cpc_io_settlement_order
  ON cpc_internal_order_settlement (company_id, order_id, status);

ALTER TABLE cpc_internal_order_settlement ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_internal_order_settlement FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_internal_order_settlement_tenant_isolation ON cpc_internal_order_settlement;
CREATE POLICY cpc_internal_order_settlement_tenant_isolation ON cpc_internal_order_settlement
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

-- 5. Module 6 & 7: No-Code Validation/Substitution Rules & 3-Tier Progressive Activation
CREATE TABLE IF NOT EXISTS cpc_rule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  rule_kind text NOT NULL CHECK (rule_kind IN ('substitution', 'validation')),
  name text NOT NULL,
  priority integer NOT NULL DEFAULT 100,
  conditions_json jsonb NOT NULL DEFAULT '[]'::jsonb,
  actions_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  severity text NOT NULL DEFAULT 'warn' CHECK (severity IN ('warn', 'require_reason', 'block')),
  is_active boolean NOT NULL DEFAULT true,
  created_by text,
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cpc_rule_lookup
  ON cpc_rule (company_id, rule_kind, is_active, priority);

ALTER TABLE cpc_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_rule FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_rule_tenant_isolation ON cpc_rule;
CREATE POLICY cpc_rule_tenant_isolation ON cpc_rule
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

ALTER TABLE company
  ADD COLUMN IF NOT EXISTS cpc_tier text NOT NULL DEFAULT 'essentials',
  ADD COLUMN IF NOT EXISTS cpc_budget_warn_pct numeric(5, 2) NOT NULL DEFAULT 80.00,
  ADD COLUMN IF NOT EXISTS cpc_doc_split_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cpc_enabled_modules_json jsonb NOT NULL DEFAULT '{}'::jsonb;
