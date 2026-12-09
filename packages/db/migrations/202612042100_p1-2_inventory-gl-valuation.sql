-- Phase 1.2: Inventory <-> General Ledger integration, 6dp rate precision (DEC-03),
-- stock_valuation_event backdate replay stream, and v_stock_gl_recon view (I4, I14, DEC-02).
BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 1. Accounting mode & complete ledger mapping columns on stock_config, stock_group, stock_item.
-- Safe rollout: existing stock_config rows retain 'periodic' until explicit opt-in backfill,
-- while NEW companies default to 'perpetual'.
ALTER TABLE "stock_config"
  ADD COLUMN IF NOT EXISTS "inventory_accounting_mode" text NOT NULL DEFAULT 'periodic',
  ADD COLUMN IF NOT EXISTS "ppv_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "grir_account_id" uuid REFERENCES "account"("id");

ALTER TABLE "stock_config"
  ALTER COLUMN "inventory_accounting_mode" SET DEFAULT 'perpetual';

-- Ensure any pre-existing company with stock items (that lacks a stock_config row) stays 'periodic'
INSERT INTO "stock_config" ("company_id", "inventory_accounting_mode")
SELECT DISTINCT si.company_id, 'periodic'
FROM "stock_item" si
WHERE NOT EXISTS (
  SELECT 1 FROM "stock_config" sc WHERE sc.company_id = si.company_id
)
ON CONFLICT ("company_id") DO NOTHING;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'stock_config_inventory_mode_check'
  ) THEN
    ALTER TABLE "stock_config"
      ADD CONSTRAINT "stock_config_inventory_mode_check"
      CHECK ("inventory_accounting_mode" IN ('perpetual', 'periodic')) NOT VALID;
    ALTER TABLE "stock_config"
      VALIDATE CONSTRAINT "stock_config_inventory_mode_check";
  END IF;
END $$;

ALTER TABLE "stock_group"
  ADD COLUMN IF NOT EXISTS "stock_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "cogs_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "adjustment_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "ppv_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "grir_account_id" uuid REFERENCES "account"("id");

ALTER TABLE "stock_item"
  ADD COLUMN IF NOT EXISTS "stock_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "cogs_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "adjustment_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "ppv_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "grir_account_id" uuid REFERENCES "account"("id");

-- 2. DEC-03 Precision: Widen opening & movement rates to numeric(18, 6) only if not already widened by 1.1.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (
        (table_name = 'stock_item' AND column_name = 'opening_rate') OR
        (table_name = 'stock_opening' AND column_name = 'rate') OR
        (table_name = 'stock_movement' AND column_name = 'rate')
      )
      AND COALESCE(numeric_scale, 0) < 6
  ) THEN
    DROP VIEW IF EXISTS reporting.rpt_items_stock;
    ALTER TABLE "stock_item" ALTER COLUMN "opening_rate" TYPE numeric(18, 6);
    ALTER TABLE "stock_opening" ALTER COLUMN "rate" TYPE numeric(18, 6);
    ALTER TABLE "stock_movement" ALTER COLUMN "rate" TYPE numeric(18, 6);
  END IF;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'reporting') THEN
    EXECUTE $view$
      CREATE OR REPLACE VIEW reporting.rpt_items_stock
      WITH (security_invoker = true) AS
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
      WHERE si.company_id = NULLIF(current_setting('app.company_id', true), '')::uuid
    $view$;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
      GRANT SELECT ON TABLE reporting.rpt_items_stock TO "app";
    END IF;
  END IF;
END $$;

-- 3. Seed statutory & perpetual inventory ledgers for existing companies if missing
INSERT INTO "account" (
  "company_id", "account_group_id", "name", "code", "opening_balance",
  "opening_balance_type", "is_system", "is_party"
)
SELECT c.id, g.id, v.name, v.code, '0.00', v.ob_type, v.is_sys, false
FROM "company" c
JOIN (VALUES
  ('stock_in_hand', 'Stock-in-hand', 'STOCK_HAND', 'Dr', true),
  ('direct_expenses', 'Cost of goods sold', 'COGS_ACC', 'Dr', true),
  ('capital_account', 'Stock opening', 'STOCK_OPEN', 'Cr', true),
  ('indirect_expenses', 'Stock differences', 'STOCK_DIFF', 'Dr', true),
  ('direct_expenses', 'Purchase Price Variance', 'PPV_ACC', 'Dr', true),
  ('current_liabilities', 'GRN Accrual', 'GRNI01', 'Cr', true),
  ('reserves_surplus', 'Opening Stock Revaluation Difference', 'STOCK_REVAL_DIFF', 'Cr', true)
) AS v(grp_key, name, code, ob_type, is_sys) ON true
JOIN "account_group" g ON g.company_id = c.id AND g.reserved_key = v.grp_key
WHERE NOT EXISTS (
  SELECT 1 FROM "account" a
  WHERE a.company_id = c.id AND LOWER(a.name) = LOWER(v.name)
);

-- 4. stock_valuation_event: Ordered event stream per (company, item, godown) for backdate replay (I14)
CREATE TABLE IF NOT EXISTS "stock_valuation_event" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "stock_item_id" uuid NOT NULL REFERENCES "stock_item"("id") ON DELETE CASCADE,
  "godown_id" uuid REFERENCES "godown"("id"),
  "movement_id" uuid REFERENCES "stock_movement"("id") ON DELETE CASCADE,
  "occurred_on" date NOT NULL,
  "seq_order" bigint NOT NULL DEFAULT 0,
  "event_kind" text NOT NULL
    CHECK ("event_kind" IN ('opening', 'document', 'transfer', 'count', 'reval', 'negative_variance')),
  "direction" text NOT NULL CHECK ("direction" IN ('in', 'out')),
  "quantity" numeric(18, 4) NOT NULL DEFAULT 0,
  "unit_cost" numeric(18, 6) NOT NULL DEFAULT 0,
  "value" numeric(18, 2) NOT NULL DEFAULT 0,
  "running_qty" numeric(18, 4) NOT NULL DEFAULT 0,
  "running_value" numeric(18, 2) NOT NULL DEFAULT 0,
  "cost_variance" numeric(18, 2) NOT NULL DEFAULT 0,
  "layer_ref" text,
  "replay_generation" bigint NOT NULL DEFAULT 1,
  "idempotency_key" text NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT NOW(),
  CONSTRAINT "stock_valuation_event_idempotent" UNIQUE ("company_id", "idempotency_key")
);

CREATE INDEX IF NOT EXISTS "stock_valuation_event_stream_idx"
  ON "stock_valuation_event" ("company_id", "stock_item_id", "godown_id", "occurred_on", "seq_order");

CREATE INDEX IF NOT EXISTS "stock_valuation_event_movement_idx"
  ON "stock_valuation_event" ("company_id", "movement_id");

ALTER TABLE "stock_valuation_event" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "stock_valuation_event" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "tenant_isolation" ON "stock_valuation_event";
CREATE POLICY "tenant_isolation" ON "stock_valuation_event"
  FOR ALL
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "stock_valuation_event" TO "app";

-- 5. v_stock_gl_recon: Security-invoker SQL view tying per-ledger inventory subledger value to GL
CREATE OR REPLACE VIEW "v_stock_gl_recon"
WITH (security_invoker = true) AS
WITH default_stock_ledger AS (
  SELECT DISTINCT ON (a.company_id)
    a.company_id,
    a.id AS account_id
  FROM account a
  LEFT JOIN account_group g ON g.id = a.account_group_id AND g.company_id = a.company_id
  WHERE g.reserved_key = 'stock_in_hand' OR LOWER(a.name) = 'stock-in-hand'
  ORDER BY a.company_id, (LOWER(a.name) = 'stock-in-hand') DESC, a.created_at ASC
),
item_subledger AS (
  SELECT
    m.company_id,
    COALESCE(si.stock_account_id, si.asset_account_id, sg.stock_account_id, sc.stock_account_id, dsl.account_id) AS stock_account_id,
    COALESCE(SUM(CASE WHEN m.direction = 'in' THEN m.value ELSE -m.value END), 0)::numeric(18, 2) AS subledger_value
  FROM stock_movement m
  JOIN stock_item si ON si.id = m.stock_item_id AND si.company_id = m.company_id
  LEFT JOIN stock_group sg ON sg.id = si.stock_group_id AND sg.company_id = si.company_id
  LEFT JOIN stock_config sc ON sc.company_id = m.company_id
  LEFT JOIN godown gd ON gd.id = m.godown_id AND gd.company_id = m.company_id
  LEFT JOIN default_stock_ledger dsl ON dsl.company_id = m.company_id
  WHERE m.godown_id IS NULL OR COALESCE(gd.include_in_stock_reports, true) = true
  GROUP BY m.company_id, COALESCE(si.stock_account_id, si.asset_account_id, sg.stock_account_id, sc.stock_account_id, dsl.account_id)
),
mapped_accounts AS (
  SELECT DISTINCT company_id, stock_account_id AS account_id
  FROM item_subledger
  WHERE stock_account_id IS NOT NULL
  UNION
  SELECT sc.company_id, sc.stock_account_id AS account_id
  FROM stock_config sc
  WHERE sc.stock_account_id IS NOT NULL
  UNION
  SELECT company_id, account_id
  FROM default_stock_ledger
)
SELECT
  ma.company_id,
  ma.account_id AS stock_account_id,
  a.name AS account_name,
  COALESCE(isub.subledger_value, 0)::numeric(18, 2) AS subledger_value,
  (
    CASE
      WHEN a.opening_balance_type = 'Cr' THEN -COALESCE(a.opening_balance, 0)
      ELSE COALESCE(a.opening_balance, 0)
    END
    + COALESCE((
      SELECT SUM(vl.debit - vl.credit)
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
      WHERE vl.company_id = ma.company_id
        AND vl.account_id = ma.account_id
        AND v.status IN ('posted', 'reversed', 'amended')
        AND NOT COALESCE(v.is_cancelled, false)
        AND NOT COALESCE(v.is_optional, false)
        AND NOT COALESCE(v.is_post_dated, false)
        AND v.voucher_type <> 'memorandum'
    ), 0)
  )::numeric(18, 2) AS gl_balance,
  (
    COALESCE(isub.subledger_value, 0)
    - (
      CASE
        WHEN a.opening_balance_type = 'Cr' THEN -COALESCE(a.opening_balance, 0)
        ELSE COALESCE(a.opening_balance, 0)
      END
      + COALESCE((
        SELECT SUM(vl.debit - vl.credit)
        FROM voucher_line vl
        JOIN voucher v ON v.id = vl.voucher_id AND v.company_id = vl.company_id
        WHERE vl.company_id = ma.company_id
          AND vl.account_id = ma.account_id
          AND v.status IN ('posted', 'reversed', 'amended')
          AND NOT COALESCE(v.is_cancelled, false)
          AND NOT COALESCE(v.is_optional, false)
          AND NOT COALESCE(v.is_post_dated, false)
          AND v.voucher_type <> 'memorandum'
      ), 0)
    )
  )::numeric(18, 2) AS diff
FROM mapped_accounts ma
JOIN account a ON a.id = ma.account_id AND a.company_id = ma.company_id
LEFT JOIN item_subledger isub
  ON isub.company_id = ma.company_id AND isub.stock_account_id = ma.account_id;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT ON TABLE "v_stock_gl_recon" TO "app";
  END IF;
END $$;

COMMIT;
