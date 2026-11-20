-- CPC Phase 1: Cost Centres, Profit Centres & Management Accounting Schema

-- 1. Company feature flag & CPC configuration columns
ALTER TABLE company
  ADD COLUMN IF NOT EXISTS cost_profit_centres_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS track_cost_centres BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS track_profit_centres BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS track_cost_categories BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cpc_apply_from_date DATE,
  ADD COLUMN IF NOT EXISTS default_profit_centre_id UUID,
  ADD COLUMN IF NOT EXISTS allow_multi_centre_splits BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS budget_control_mode TEXT NOT NULL DEFAULT 'off',
  ADD COLUMN IF NOT EXISTS cpc_derivation_order JSONB,
  ADD COLUMN IF NOT EXISTS cpc_split_rounding_rule TEXT NOT NULL DEFAULT 'largest_remainder';

-- 2. Cost Categories
CREATE TABLE IF NOT EXISTS cost_category (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  tally_guid TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cost_category_company_code
  ON cost_category (company_id, code);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cost_category_company_name
  ON cost_category (company_id, name);

-- 3. Extend Cost Centre table in-place
ALTER TABLE cost_centre
  ADD COLUMN IF NOT EXISTS category_id UUID REFERENCES cost_category(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS parent_id UUID REFERENCES cost_centre(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS code TEXT,
  ADD COLUMN IF NOT EXISTS type TEXT NOT NULL DEFAULT 'other',
  ADD COLUMN IF NOT EXISTS owner_user_id TEXT,
  ADD COLUMN IF NOT EXISTS default_profit_centre_id UUID,
  ADD COLUMN IF NOT EXISTS valid_from DATE,
  ADD COLUMN IF NOT EXISTS valid_to DATE,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS path TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS depth INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS budget_control_mode TEXT,
  ADD COLUMN IF NOT EXISTS notes TEXT;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cost_centre_type_check') THEN
    ALTER TABLE cost_centre
      ADD CONSTRAINT cost_centre_type_check
      CHECK (type IN ('production', 'service', 'administration', 'selling', 'project', 'other'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cost_centre_status_check') THEN
    ALTER TABLE cost_centre
      ADD CONSTRAINT cost_centre_status_check
      CHECK (status IN ('active', 'blocked', 'closed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'cost_centre_depth_check') THEN
    ALTER TABLE cost_centre
      ADD CONSTRAINT cost_centre_depth_check
      CHECK (depth >= 1 AND depth <= 6);
  END IF;
END $$;

-- 4. Reporting Segments (Ind AS 108 / AS 17 lookup)
CREATE TABLE IF NOT EXISTS reporting_segment (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_reporting_segment_company_code
  ON reporting_segment (company_id, code);

-- 5. Profit Centres
CREATE TABLE IF NOT EXISTS profit_centre (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  parent_id UUID REFERENCES profit_centre(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  segment_id UUID REFERENCES reporting_segment(id) ON DELETE SET NULL,
  owner_user_id TEXT,
  gstin TEXT,
  godown_id UUID REFERENCES godown(id) ON DELETE SET NULL,
  valid_from DATE,
  valid_to DATE,
  status TEXT NOT NULL DEFAULT 'active',
  is_system BOOLEAN NOT NULL DEFAULT false,
  path TEXT NOT NULL DEFAULT '',
  depth INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  budget_control_mode TEXT,
  notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  CONSTRAINT profit_centre_status_check CHECK (status IN ('active', 'blocked', 'closed')),
  CONSTRAINT profit_centre_depth_check CHECK (depth >= 1 AND depth <= 6)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_profit_centre_company_code
  ON profit_centre (company_id, code);
CREATE INDEX IF NOT EXISTS idx_profit_centre_company_parent
  ON profit_centre (company_id, parent_id);
CREATE INDEX IF NOT EXISTS idx_profit_centre_company_path
  ON profit_centre (company_id, path text_pattern_ops);

-- 6. Extend Account Groups, Accounts, Inventory Masters, Procurement, Vouchers & Allocations
ALTER TABLE account_group
  ADD COLUMN IF NOT EXISTS cost_centre_mode TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS profit_centre_mode TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS default_cost_centre_id UUID REFERENCES cost_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS default_profit_centre_id UUID REFERENCES profit_centre(id) ON DELETE SET NULL;

ALTER TABLE account
  ADD COLUMN IF NOT EXISTS cost_centre_mode_override TEXT,
  ADD COLUMN IF NOT EXISTS profit_centre_mode_override TEXT,
  ADD COLUMN IF NOT EXISTS default_cost_centre_id UUID REFERENCES cost_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS default_profit_centre_id UUID REFERENCES profit_centre(id) ON DELETE SET NULL;

ALTER TABLE stock_group
  ADD COLUMN IF NOT EXISTS default_cost_centre_id UUID REFERENCES cost_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS default_profit_centre_id UUID REFERENCES profit_centre(id) ON DELETE SET NULL;

ALTER TABLE stock_item
  ADD COLUMN IF NOT EXISTS default_cost_centre_id UUID REFERENCES cost_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS default_profit_centre_id UUID REFERENCES profit_centre(id) ON DELETE SET NULL;

ALTER TABLE godown
  ADD COLUMN IF NOT EXISTS default_cost_centre_id UUID REFERENCES cost_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS default_profit_centre_id UUID REFERENCES profit_centre(id) ON DELETE SET NULL;

ALTER TABLE purchase_order
  ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES cost_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS profit_centre_id UUID REFERENCES profit_centre(id) ON DELETE SET NULL;

ALTER TABLE purchase_order_line
  ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES cost_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS profit_centre_id UUID REFERENCES profit_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS allocations_json JSONB;

ALTER TABLE goods_receipt_note
  ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES cost_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS profit_centre_id UUID REFERENCES profit_centre(id) ON DELETE SET NULL;

ALTER TABLE grn_line
  ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES cost_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS profit_centre_id UUID REFERENCES profit_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS allocations_json JSONB;

ALTER TABLE voucher
  ADD COLUMN IF NOT EXISTS default_cost_centre_id UUID REFERENCES cost_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS default_profit_centre_id UUID REFERENCES profit_centre(id) ON DELETE SET NULL;

ALTER TABLE voucher_line
  ADD COLUMN IF NOT EXISTS profit_centre_id UUID REFERENCES profit_centre(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS profit_centre_source TEXT;

ALTER TABLE cost_centre_allocation
  ADD COLUMN IF NOT EXISTS cost_category_id UUID REFERENCES cost_category(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS amount_paise BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS share_percent NUMERIC(9, 4),
  ADD COLUMN IF NOT EXISTS share_basis TEXT NOT NULL DEFAULT 'amount',
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'user',
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS superseded_by UUID,
  ADD COLUMN IF NOT EXISTS reclassify_reason TEXT,
  ADD COLUMN IF NOT EXISTS created_by TEXT;

-- Compatibility view matching specification naming
CREATE OR REPLACE VIEW posting_cost_allocations AS
SELECT
  cca.id,
  cca.company_id AS tenant_id,
  cca.company_id,
  cca.voucher_id,
  cca.voucher_line_id AS posting_line_id,
  cca.cost_category_id,
  cca.cost_centre_id,
  cca.cost_centre_name,
  cca.amount,
  cca.amount_paise,
  cca.share_percent,
  cca.share_basis,
  cca.source,
  cca.version,
  cca.superseded_by,
  cca.reclassify_reason,
  cca.created_by,
  cca.created_at
FROM cost_centre_allocation cca;

-- 7. Allocation Templates
CREATE TABLE IF NOT EXISTS allocation_template (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  cost_category_id UUID REFERENCES cost_category(id) ON DELETE SET NULL,
  rows JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_allocation_template_company_name
  ON allocation_template (company_id, name);

-- 8. Statistical Key Figures & Values
CREATE TABLE IF NOT EXISTS statistical_key_figure (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_stat_key_figure_company_code
  ON statistical_key_figure (company_id, code);

CREATE TABLE IF NOT EXISTS statistical_key_value (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  key_figure_id UUID NOT NULL REFERENCES statistical_key_figure(id) ON DELETE CASCADE,
  cost_centre_id UUID NOT NULL REFERENCES cost_centre(id) ON DELETE CASCADE,
  period_month TEXT NOT NULL,
  value NUMERIC(18, 4) NOT NULL,
  created_by TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_stat_key_value_period
  ON statistical_key_value (company_id, key_figure_id, cost_centre_id, period_month);
CREATE INDEX IF NOT EXISTS idx_stat_key_value_lookup
  ON statistical_key_value (company_id, key_figure_id, period_month);

-- 9. Allocation Cycles, Runs & Cost Reclassifications
CREATE TABLE IF NOT EXISTS allocation_cycle (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  sender_cost_centre_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  sender_account_group_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  receivers JSONB NOT NULL DEFAULT '[]'::jsonb,
  valid_from DATE,
  valid_to DATE,
  display_as TEXT NOT NULL DEFAULT 'single_allocated_line',
  schedule TEXT NOT NULL DEFAULT 'monthly',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_allocation_cycle_company_name_ver
  ON allocation_cycle (company_id, name, version);

CREATE TABLE IF NOT EXISTS allocation_cycle_run (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  cycle_id UUID NOT NULL REFERENCES allocation_cycle(id) ON DELETE CASCADE,
  period_month TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'posted',
  total_allocated_paise BIGINT NOT NULL DEFAULT 0,
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  idempotency_key TEXT,
  run_by TEXT NOT NULL,
  reversed_by TEXT,
  reversed_at TIMESTAMP,
  reverse_reason TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_alloc_run_company_period
  ON allocation_cycle_run (company_id, period_month, status);
CREATE UNIQUE INDEX IF NOT EXISTS uq_alloc_run_idempotency
  ON allocation_cycle_run (company_id, idempotency_key);

CREATE TABLE IF NOT EXISTS cost_reclassification (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  run_id UUID NOT NULL REFERENCES allocation_cycle_run(id) ON DELETE CASCADE,
  from_cost_centre_id UUID NOT NULL REFERENCES cost_centre(id) ON DELETE RESTRICT,
  to_cost_centre_id UUID NOT NULL REFERENCES cost_centre(id) ON DELETE RESTRICT,
  source_account_group_id UUID REFERENCES account_group(id) ON DELETE SET NULL,
  amount_paise BIGINT NOT NULL,
  period_month TEXT NOT NULL,
  effective_date DATE NOT NULL,
  is_reversal BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cost_reclass_company_period
  ON cost_reclassification (company_id, period_month);
CREATE INDEX IF NOT EXISTS idx_cost_reclass_company_from
  ON cost_reclassification (company_id, from_cost_centre_id, effective_date);
CREATE INDEX IF NOT EXISTS idx_cost_reclass_company_to
  ON cost_reclassification (company_id, to_cost_centre_id, effective_date);
CREATE INDEX IF NOT EXISTS idx_cost_reclass_run
  ON cost_reclassification (company_id, run_id);

-- 10. Budgets & Budget Lines
CREATE TABLE IF NOT EXISTS budget (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  fiscal_year_name TEXT NOT NULL,
  name TEXT NOT NULL,
  dimension TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  version_label TEXT NOT NULL DEFAULT 'Original',
  status TEXT NOT NULL DEFAULT 'draft',
  approved_by TEXT,
  approved_at TIMESTAMP,
  created_by TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_budget_company_fy_dim_name_ver
  ON budget (company_id, fiscal_year_name, dimension, name, version);
CREATE INDEX IF NOT EXISTS idx_budget_company_fy_dim
  ON budget (company_id, fiscal_year_name, dimension);

CREATE TABLE IF NOT EXISTS budget_line (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  budget_id UUID NOT NULL REFERENCES budget(id) ON DELETE CASCADE,
  dimension_id UUID NOT NULL,
  account_id UUID REFERENCES account(id) ON DELETE CASCADE,
  account_group_id UUID REFERENCES account_group(id) ON DELETE CASCADE,
  m01_paise BIGINT NOT NULL DEFAULT 0,
  m02_paise BIGINT NOT NULL DEFAULT 0,
  m03_paise BIGINT NOT NULL DEFAULT 0,
  m04_paise BIGINT NOT NULL DEFAULT 0,
  m05_paise BIGINT NOT NULL DEFAULT 0,
  m06_paise BIGINT NOT NULL DEFAULT 0,
  m07_paise BIGINT NOT NULL DEFAULT 0,
  m08_paise BIGINT NOT NULL DEFAULT 0,
  m09_paise BIGINT NOT NULL DEFAULT 0,
  m10_paise BIGINT NOT NULL DEFAULT 0,
  m11_paise BIGINT NOT NULL DEFAULT 0,
  m12_paise BIGINT NOT NULL DEFAULT 0,
  total_paise BIGINT NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_budget_line_lookup
  ON budget_line (company_id, budget_id, dimension_id, account_group_id, account_id);

-- 11. User Analysis Access (Centre-Owner Scoping)
CREATE TABLE IF NOT EXISTS user_analysis_access (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  dimension TEXT NOT NULL,
  centre_id UUID NOT NULL,
  can_view BOOLEAN NOT NULL DEFAULT true,
  can_post BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_analysis_access
  ON user_analysis_access (company_id, user_id, dimension, centre_id);
CREATE INDEX IF NOT EXISTS idx_user_analysis_access_user
  ON user_analysis_access (company_id, user_id);

-- 12. Performance & Hierarchy Indexes on Extended Tables
CREATE INDEX IF NOT EXISTS idx_cost_centre_company_cat_parent
  ON cost_centre (company_id, category_id, parent_id);
CREATE INDEX IF NOT EXISTS idx_cost_centre_company_path
  ON cost_centre (company_id, path text_pattern_ops);
CREATE UNIQUE INDEX IF NOT EXISTS uq_cost_centre_company_cat_code
  ON cost_centre (company_id, category_id, code)
  WHERE code IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_voucher_line_company_pc
  ON voucher_line (company_id, profit_centre_id)
  WHERE profit_centre_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cost_alloc_company_cc_active
  ON cost_centre_allocation (company_id, cost_centre_id, voucher_line_id)
  WHERE superseded_by IS NULL;
CREATE INDEX IF NOT EXISTS idx_cost_alloc_voucher_line
  ON cost_centre_allocation (company_id, voucher_line_id, cost_category_id)
  WHERE superseded_by IS NULL;

-- 13. Safe Idempotent Backfills on Existing Data
-- 13a. Ensure every existing company has Primary Cost Category
INSERT INTO cost_category (company_id, code, name, is_primary, active, sort_order)
SELECT c.id, 'PRIMARY', 'Primary Cost Category', true, true, 1
FROM company c
WHERE NOT EXISTS (
  SELECT 1 FROM cost_category cc WHERE cc.company_id = c.id AND cc.is_primary = true
);

-- 13b. Ensure every existing company has System "Unassigned" Profit Centre
INSERT INTO profit_centre (company_id, code, name, is_system, status, depth, sort_order)
SELECT c.id, 'UNASSIGNED', 'Unassigned', true, 'active', 1, 9999
FROM company c
WHERE NOT EXISTS (
  SELECT 1 FROM profit_centre pc WHERE pc.company_id = c.id AND pc.is_system = true
);

UPDATE profit_centre
SET path = '/' || id::text || '/'
WHERE path = '';

UPDATE company c
SET default_profit_centre_id = (
  SELECT pc.id FROM profit_centre pc
  WHERE pc.company_id = c.id AND pc.is_system = true
  LIMIT 1
)
WHERE c.default_profit_centre_id IS NULL;

-- 13c. Backfill existing Tally-imported cost_centre rows
UPDATE cost_centre cc
SET
  category_id = COALESCE(
    cc.category_id,
    (SELECT cat.id FROM cost_category cat WHERE cat.company_id = cc.company_id AND cat.is_primary = true LIMIT 1)
  ),
  code = COALESCE(
    NULLIF(btrim(cc.code), ''),
    LEFT(UPPER(REGEXP_REPLACE(cc.name, '[^A-Za-z0-9]+', '_', 'g')), 20) || '_' || SUBSTR(cc.id::text, 1, 4)
  ),
  path = CASE WHEN cc.path = '' THEN '/' || cc.id::text || '/' ELSE cc.path END
WHERE cc.category_id IS NULL OR cc.code IS NULL OR cc.path = '';

-- 13d. Backfill amount_paise on existing cost_centre_allocation rows
UPDATE cost_centre_allocation
SET amount_paise = ROUND(amount * 100)::bigint
WHERE amount_paise = 0 AND amount <> 0;

-- 13e. Sensible defaults for account_group analysis modes by nature
UPDATE account_group
SET
  cost_centre_mode = CASE
    WHEN nature = 'expense' THEN 'optional'
    ELSE 'none'
  END,
  profit_centre_mode = CASE
    WHEN nature IN ('income', 'expense') THEN 'optional'
    ELSE 'none'
  END
WHERE cost_centre_mode = 'none'
  AND profit_centre_mode = 'none'
  AND nature IN ('income', 'expense');

-- 14. Database Triggers & Invariants
-- 14a. Keep amount and amount_paise synced on cost_centre_allocation
CREATE OR REPLACE FUNCTION fn_sync_cost_alloc_paise()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF (NEW.amount_paise IS NULL OR NEW.amount_paise = 0) AND COALESCE(NEW.amount, 0) <> 0 THEN
    NEW.amount_paise := ROUND(NEW.amount * 100)::bigint;
  ELSIF NEW.amount_paise IS NOT NULL AND NEW.amount_paise <> 0 AND COALESCE(NEW.amount, 0) = 0 THEN
    NEW.amount := (NEW.amount_paise::numeric / 100.0);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cost_centre_allocation_sync_paise ON cost_centre_allocation;
CREATE TRIGGER trg_cost_centre_allocation_sync_paise
  BEFORE INSERT OR UPDATE ON cost_centre_allocation
  FOR EACH ROW
  EXECUTE FUNCTION fn_sync_cost_alloc_paise();

-- 14b. Protect system "Unassigned" profit centre from delete/rename/block/close
CREATE OR REPLACE FUNCTION fn_protect_system_profit_centre()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_system AND EXISTS (SELECT 1 FROM company WHERE id = OLD.company_id) THEN
      RAISE EXCEPTION 'System profit centre "Unassigned" cannot be deleted.';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.is_system THEN
    IF NEW.status <> 'active' OR NEW.name <> OLD.name OR NEW.is_system = false THEN
      RAISE EXCEPTION 'System profit centre "Unassigned" cannot be renamed, blocked, or closed.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_system_profit_centre ON profit_centre;
CREATE TRIGGER trg_protect_system_profit_centre
  BEFORE UPDATE OR DELETE ON profit_centre
  FOR EACH ROW
  EXECUTE FUNCTION fn_protect_system_profit_centre();

-- 14c. Deferred constraint trigger: for active category-tracked allocations on a line,
-- sum of amount_paise per category MUST equal line amount_paise exactly.
CREATE OR REPLACE FUNCTION fn_validate_cost_allocation_sum()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_line_id UUID;
  v_cat_id UUID;
  v_line_paise BIGINT;
  v_alloc_paise BIGINT;
  v_line_exists BOOLEAN;
BEGIN
  v_line_id := COALESCE(NEW.voucher_line_id, OLD.voucher_line_id);
  v_cat_id := COALESCE(NEW.cost_category_id, OLD.cost_category_id);

  IF v_line_id IS NULL OR v_cat_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    EXISTS(SELECT 1 FROM voucher_line WHERE id = v_line_id),
    COALESCE((SELECT ROUND(GREATEST(debit, credit) * 100)::bigint FROM voucher_line WHERE id = v_line_id), 0)
  INTO v_line_exists, v_line_paise;

  IF NOT v_line_exists THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(amount_paise), 0)::bigint
  INTO v_alloc_paise
  FROM cost_centre_allocation
  WHERE voucher_line_id = v_line_id
    AND cost_category_id = v_cat_id
    AND superseded_by IS NULL;

  IF v_alloc_paise > 0 AND v_alloc_paise <> v_line_paise THEN
    RAISE EXCEPTION 'Cost centre allocations (% paise) must equal voucher line amount (% paise) for line %',
      v_alloc_paise, v_line_paise, v_line_id;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_validate_cost_allocation_sum ON cost_centre_allocation;
CREATE CONSTRAINT TRIGGER trg_validate_cost_allocation_sum
  AFTER INSERT OR UPDATE OR DELETE ON cost_centre_allocation
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION fn_validate_cost_allocation_sum();

-- 15. Enable and FORCE Row Level Security on all new CPC tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'cost_category',
    'reporting_segment',
    'profit_centre',
    'allocation_template',
    'statistical_key_figure',
    'statistical_key_value',
    'allocation_cycle',
    'allocation_cycle_run',
    'cost_reclassification',
    'budget',
    'budget_line',
    'user_analysis_access'
  ]
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE tablename = tbl AND policyname = tbl || '_tenant'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON %I USING (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid)',
        tbl || '_tenant',
        tbl
      );
    END IF;
  END LOOP;
END $$;
