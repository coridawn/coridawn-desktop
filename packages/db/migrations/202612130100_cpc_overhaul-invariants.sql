-- Phase 1: Cost Centre & Profit Centre Engine Overhaul — Invariants, Applicability Matrix & AI Rule Cache
-- Additive & idempotent migration.

-- 1. Account Group & Account applicability columns
ALTER TABLE account_group
  ADD COLUMN IF NOT EXISTS cc_applicability text NOT NULL DEFAULT 'optional',
  ADD COLUMN IF NOT EXISTS pc_applicability text NOT NULL DEFAULT 'optional';

ALTER TABLE account
  ADD COLUMN IF NOT EXISTS cc_applicability_override text,
  ADD COLUMN IF NOT EXISTS pc_applicability_override text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_account_group_cc_applicability'
  ) THEN
    ALTER TABLE account_group
      ADD CONSTRAINT chk_account_group_cc_applicability
      CHECK (cc_applicability IN ('required', 'optional', 'not_applicable', 'excluded', 'inherited_strict'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_account_group_pc_applicability'
  ) THEN
    ALTER TABLE account_group
      ADD CONSTRAINT chk_account_group_pc_applicability
      CHECK (pc_applicability IN ('required', 'optional', 'not_applicable', 'excluded', 'inherited_strict'));
  END IF;
END $$;

-- 2. Backfill Indian Chart of Accounts applicability defaults (safe idempotent update)
-- Balance Sheet & Tax/Round-off control accounts -> EXCLUDED
UPDATE account_group
SET cc_applicability = 'excluded',
    pc_applicability = 'excluded',
    cost_centre_mode = 'none',
    profit_centre_mode = 'none'
WHERE nature IN ('asset', 'assets', 'liability', 'liabilities', 'equity')
   OR lower(coalesce(code, name)) ~ '(duties|tax|gst|cgst|sgst|igst|cess|tds|tcs|round.?off|grn|clearing|accrual|receivable|payable|bank|cash)';

-- Purchase of Stock-in-Trade / Inventory -> Cost Centre NOT_APPLICABLE, Profit Centre REQUIRED
UPDATE account_group
SET cc_applicability = 'not_applicable',
    pc_applicability = 'required',
    cost_centre_mode = 'none',
    profit_centre_mode = CASE WHEN profit_centre_mode = 'none' THEN 'mandatory' ELSE profit_centre_mode END
WHERE nature = 'expense'
  AND (
    lower(coalesce(code, '')) IN ('purchase_accounts', 'purchases')
    OR lower(name) ~ '^purchase'
  );

-- COGS -> INHERITED_STRICT from originating Sales
UPDATE account_group
SET cc_applicability = 'inherited_strict',
    pc_applicability = 'inherited_strict'
WHERE nature = 'expense'
  AND (
    lower(coalesce(code, '')) IN ('cost_of_goods_sold', 'cogs')
    OR lower(name) ~ '(cost of goods|cogs)'
  );

-- Sales / Direct Income -> Profit Centre REQUIRED, Cost Centre OPTIONAL
UPDATE account_group
SET cc_applicability = 'optional',
    pc_applicability = 'required'
WHERE nature = 'income';

-- Direct / Indirect Expenses (excluding purchases, COGS, taxes) -> Cost Centre REQUIRED, Profit Centre OPTIONAL
UPDATE account_group
SET cc_applicability = 'required',
    pc_applicability = 'optional'
WHERE nature = 'expense'
  AND cc_applicability = 'optional'
  AND NOT (lower(coalesce(code, name)) ~ '(duties|tax|gst|cgst|sgst|igst|cess|tds|tcs|round.?off|purchase|cost of goods|cogs)');

-- 3. Cost Centre & Profit Centre classification columns
ALTER TABLE cost_centre
  ADD COLUMN IF NOT EXISTS cc_category_class text NOT NULL DEFAULT 'operating';

ALTER TABLE profit_centre
  ADD COLUMN IF NOT EXISTS pc_type text NOT NULL DEFAULT 'vertical';

ALTER TABLE allocation_cycle
  ADD COLUMN IF NOT EXISTS allocation_method text NOT NULL DEFAULT 'direct',
  ADD COLUMN IF NOT EXISTS target_dimension text NOT NULL DEFAULT 'cost_centre';

-- 4. Cost Centre Allocation immutability, reversal lineage & REAL vs STATISTICAL scope
ALTER TABLE cost_centre_allocation
  ADD COLUMN IF NOT EXISTS posting_type text NOT NULL DEFAULT 'REAL',
  ADD COLUMN IF NOT EXISTS reversed_from_allocation_id uuid,
  ADD COLUMN IF NOT EXISTS reversed_from_voucher_id uuid,
  ADD COLUMN IF NOT EXISTS is_reversal boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS profit_centre_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_cost_alloc_posting_type'
  ) THEN
    ALTER TABLE cost_centre_allocation
      ADD CONSTRAINT chk_cost_alloc_posting_type
      CHECK (posting_type IN ('REAL', 'STATISTICAL'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_cost_alloc_posting_type
  ON cost_centre_allocation (company_id, posting_type)
  WHERE superseded_by IS NULL;

CREATE INDEX IF NOT EXISTS idx_cost_alloc_reversed_from
  ON cost_centre_allocation (company_id, reversed_from_voucher_id)
  WHERE reversed_from_voucher_id IS NOT NULL;

-- 5. Deduplicate any existing duplicate active allocations before creating partial unique index
WITH ranked AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      PARTITION BY
        voucher_line_id,
        COALESCE(cost_category_id, '00000000-0000-0000-0000-000000000000'::uuid),
        COALESCE(cost_centre_id, '00000000-0000-0000-0000-000000000000'::uuid),
        posting_type
      ORDER BY created_at ASC, id ASC
    ) AS rn
  FROM cost_centre_allocation
  WHERE superseded_by IS NULL
    AND voucher_line_id IS NOT NULL
)
DELETE FROM cost_centre_allocation
WHERE id IN (SELECT id FROM ranked WHERE rn > 1);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cost_alloc_active_line_centre
  ON cost_centre_allocation (
    voucher_line_id,
    COALESCE(cost_category_id, '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(cost_centre_id, '00000000-0000-0000-0000-000000000000'::uuid),
    posting_type
  )
  WHERE superseded_by IS NULL AND voucher_line_id IS NOT NULL;

-- 6. Upgrade allocation sum validation trigger (never bypass on NULL category; enforce per posting_type)
CREATE OR REPLACE FUNCTION fn_validate_cost_allocation_sum()
RETURNS TRIGGER AS $$
DECLARE
  v_line_id uuid;
  v_posting_type text;
  v_line_paise bigint;
  v_sum_paise bigint;
  v_cat_id uuid;
BEGIN
  v_line_id := COALESCE(NEW.voucher_line_id, OLD.voucher_line_id);
  IF v_line_id IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  v_posting_type := COALESCE(NEW.posting_type, OLD.posting_type, 'REAL');
  v_cat_id := COALESCE(NEW.cost_category_id, OLD.cost_category_id);

  SELECT GREATEST(ROUND(ABS(debit) * 100), ROUND(ABS(credit) * 100))::bigint
  INTO v_line_paise
  FROM voucher_line
  WHERE id = v_line_id;

  IF v_line_paise IS NULL THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF v_cat_id IS NOT NULL THEN
    SELECT COALESCE(SUM(COALESCE(amount_paise, ROUND(amount * 100)::bigint)), 0)
    INTO v_sum_paise
    FROM cost_centre_allocation
    WHERE voucher_line_id = v_line_id
      AND cost_category_id = v_cat_id
      AND posting_type = v_posting_type
      AND superseded_by IS NULL;
  ELSE
    SELECT COALESCE(SUM(COALESCE(amount_paise, ROUND(amount * 100)::bigint)), 0)
    INTO v_sum_paise
    FROM cost_centre_allocation
    WHERE voucher_line_id = v_line_id
      AND cost_category_id IS NULL
      AND posting_type = v_posting_type
      AND superseded_by IS NULL;
  END IF;

  IF v_sum_paise > v_line_paise THEN
    RAISE EXCEPTION 'Cost allocation sum (% paise) exceeds voucher line amount (% paise) for line % (%)',
      v_sum_paise, v_line_paise, v_line_id, v_posting_type;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_cost_allocation_sum ON cost_centre_allocation;
CREATE CONSTRAINT TRIGGER trg_validate_cost_allocation_sum
AFTER INSERT OR UPDATE ON cost_centre_allocation
DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW
EXECUTE FUNCTION fn_validate_cost_allocation_sum();

-- 7. Circular hierarchy guard for cost_centre and profit_centre
CREATE OR REPLACE FUNCTION fn_guard_cpc_no_cycle()
RETURNS TRIGGER AS $$
DECLARE
  v_cursor uuid;
  v_depth int := 0;
BEGIN
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'Circular parent reference detected on % (id=%)', TG_TABLE_NAME, NEW.id;
  END IF;

  v_cursor := NEW.parent_id;
  WHILE v_cursor IS NOT NULL AND v_depth < 32 LOOP
    IF v_cursor = NEW.id THEN
      RAISE EXCEPTION 'Circular parent hierarchy detected on % (id=%)', TG_TABLE_NAME, NEW.id;
    END IF;
    IF TG_TABLE_NAME = 'cost_centre' THEN
      SELECT parent_id INTO v_cursor FROM cost_centre WHERE id = v_cursor AND company_id = NEW.company_id;
    ELSE
      SELECT parent_id INTO v_cursor FROM profit_centre WHERE id = v_cursor AND company_id = NEW.company_id;
    END IF;
    v_depth := v_depth + 1;
  END LOOP;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_guard_cost_centre_cycle ON cost_centre;
CREATE TRIGGER trg_guard_cost_centre_cycle
BEFORE INSERT OR UPDATE OF parent_id ON cost_centre
FOR EACH ROW
EXECUTE FUNCTION fn_guard_cpc_no_cycle();

DROP TRIGGER IF EXISTS trg_guard_profit_centre_cycle ON profit_centre;
CREATE TRIGGER trg_guard_profit_centre_cycle
BEFORE INSERT OR UPDATE OF parent_id ON profit_centre
FOR EACH ROW
EXECUTE FUNCTION fn_guard_cpc_no_cycle();

-- 8. Deterministic learned rules (Tier 0) & AI classification cache (Tier 1)
CREATE TABLE IF NOT EXISTS cpc_derivation_rule (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  rule_name text NOT NULL,
  priority integer NOT NULL DEFAULT 100,
  voucher_type text,
  account_id uuid REFERENCES account(id) ON DELETE CASCADE,
  party_account_id uuid REFERENCES account(id) ON DELETE CASCADE,
  stock_item_id uuid REFERENCES stock_item(id) ON DELETE CASCADE,
  stock_group_id uuid REFERENCES stock_group(id) ON DELETE CASCADE,
  cost_centre_id uuid REFERENCES cost_centre(id) ON DELETE SET NULL,
  profit_centre_id uuid REFERENCES profit_centre(id) ON DELETE SET NULL,
  posting_type text NOT NULL DEFAULT 'REAL',
  source text NOT NULL DEFAULT 'learned',
  is_active boolean NOT NULL DEFAULT true,
  hit_count integer NOT NULL DEFAULT 0,
  created_by text,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cpc_derivation_rule_lookup
  ON cpc_derivation_rule (company_id, is_active, priority)
  WHERE is_active = true;

ALTER TABLE cpc_derivation_rule ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_derivation_rule FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_derivation_rule_tenant_isolation ON cpc_derivation_rule;
CREATE POLICY cpc_derivation_rule_tenant_isolation ON cpc_derivation_rule
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);

CREATE TABLE IF NOT EXISTS cpc_ai_rule_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  signature_hash text NOT NULL,
  voucher_type text,
  account_id uuid,
  party_account_id uuid,
  stock_item_id uuid,
  suggested_cost_centre_id uuid,
  suggested_profit_centre_id uuid,
  recommended_cost_centre_na boolean NOT NULL DEFAULT false,
  confidence numeric(5, 4) NOT NULL DEFAULT 0.0000,
  rationale text NOT NULL,
  model_id text NOT NULL DEFAULT 'gemini-4-hydrogen',
  payload_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  expires_at timestamp NOT NULL DEFAULT (now() + interval '30 days'),
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_cpc_ai_cache_company_sig
  ON cpc_ai_rule_cache (company_id, signature_hash);

CREATE INDEX IF NOT EXISTS idx_cpc_ai_cache_expires
  ON cpc_ai_rule_cache (company_id, expires_at);

ALTER TABLE cpc_ai_rule_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE cpc_ai_rule_cache FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cpc_ai_rule_cache_tenant_isolation ON cpc_ai_rule_cache;
CREATE POLICY cpc_ai_rule_cache_tenant_isolation ON cpc_ai_rule_cache
  USING (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid)
  WITH CHECK (company_id = NULLIF(current_setting('app.company_id', true), '')::uuid);
