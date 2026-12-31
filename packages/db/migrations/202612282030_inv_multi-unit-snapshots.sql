-- Additive migration: multi-unit hierarchy, per-unit rates, and immutable
-- conversion snapshots across all stock document line tables and stock_movement.
-- Reversible: drop constraints, indexes, and added columns if rolled back.

-- 1. Extend item_unit_conversion with optional chained parent unit and explicit per-unit rates
ALTER TABLE "item_unit_conversion"
  ADD COLUMN IF NOT EXISTS "parent_unit_id" uuid REFERENCES "unit"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "parent_factor" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "purchase_rate" numeric(18, 2),
  ADD COLUMN IF NOT EXISTS "sales_rate" numeric(18, 2);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_item_unit_conversion_parent_factor_pos'
      AND conrelid = 'item_unit_conversion'::regclass
  ) THEN
    ALTER TABLE "item_unit_conversion"
      ADD CONSTRAINT "chk_item_unit_conversion_parent_factor_pos"
      CHECK ("parent_factor" IS NULL OR "parent_factor" > 0);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_item_unit_conversion_parent_unit"
  ON "item_unit_conversion" ("company_id", "item_id", "parent_unit_id")
  WHERE "parent_unit_id" IS NOT NULL;

-- 2. Immutable conversion snapshot columns across all voucher & order line tables
ALTER TABLE "voucher_stock_line"
  ADD COLUMN IF NOT EXISTS "entered_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "entered_unit_id" uuid REFERENCES "unit"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "entered_unit_symbol" text,
  ADD COLUMN IF NOT EXISTS "conversion_factor" numeric(18, 6) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "base_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "rate_per_entered_unit" numeric(18, 6);

ALTER TABLE "purchase_order_line"
  ADD COLUMN IF NOT EXISTS "entered_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "entered_unit_id" uuid REFERENCES "unit"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "entered_unit_symbol" text,
  ADD COLUMN IF NOT EXISTS "conversion_factor" numeric(18, 6) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "base_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "rate_per_entered_unit" numeric(18, 6);

ALTER TABLE "grn_line"
  ADD COLUMN IF NOT EXISTS "entered_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "entered_unit_id" uuid REFERENCES "unit"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "entered_unit_symbol" text,
  ADD COLUMN IF NOT EXISTS "conversion_factor" numeric(18, 6) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "base_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "rate_per_entered_unit" numeric(18, 6);

ALTER TABLE "sales_quotation_line"
  ADD COLUMN IF NOT EXISTS "entered_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "entered_unit_id" uuid REFERENCES "unit"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "entered_unit_symbol" text,
  ADD COLUMN IF NOT EXISTS "conversion_factor" numeric(18, 6) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "base_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "rate_per_entered_unit" numeric(18, 6);

ALTER TABLE "sales_order_line"
  ADD COLUMN IF NOT EXISTS "entered_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "entered_unit_id" uuid REFERENCES "unit"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "entered_unit_symbol" text,
  ADD COLUMN IF NOT EXISTS "conversion_factor" numeric(18, 6) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "base_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "rate_per_entered_unit" numeric(18, 6);

ALTER TABLE "delivery_note_line"
  ADD COLUMN IF NOT EXISTS "unit_symbol" text,
  ADD COLUMN IF NOT EXISTS "entered_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "entered_unit_id" uuid REFERENCES "unit"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "entered_unit_symbol" text,
  ADD COLUMN IF NOT EXISTS "conversion_factor" numeric(18, 6) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "base_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "rate_per_entered_unit" numeric(18, 6);

ALTER TABLE "stock_movement"
  ADD COLUMN IF NOT EXISTS "entered_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "entered_unit_id" uuid REFERENCES "unit"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "entered_unit_symbol" text,
  ADD COLUMN IF NOT EXISTS "conversion_factor" numeric(18, 6) NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "base_qty" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "rate_per_entered_unit" numeric(18, 6);

-- 3. Idempotent CHECK constraints guaranteeing conversion_factor > 0
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'voucher_stock_line',
    'purchase_order_line',
    'grn_line',
    'sales_quotation_line',
    'sales_order_line',
    'delivery_note_line',
    'stock_movement'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint
      WHERE conname = 'chk_' || tbl || '_conversion_factor_pos'
        AND conrelid = tbl::regclass
    ) THEN
      EXECUTE format(
        'ALTER TABLE %I ADD CONSTRAINT %I CHECK ("conversion_factor" > 0)',
        tbl,
        'chk_' || tbl || '_conversion_factor_pos'
      );
    END IF;
  END LOOP;
END $$;

-- 4. Legacy rows before this migration retain conversion_factor = 1 (DEFAULT)
-- and nullable entered_qty / base_qty / rate_per_entered_unit (read paths
-- cleanly coalesce entered_qty -> qty, base_qty -> qty, and never mutate
-- append-only ledger/movement tables).

-- 5. Indexes for unit-scoped audit/report paths
CREATE INDEX IF NOT EXISTS "idx_voucher_stock_line_entered_unit"
  ON "voucher_stock_line" ("company_id", "entered_unit_id")
  WHERE "entered_unit_id" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "idx_stock_movement_entered_unit"
  ON "stock_movement" ("company_id", "entered_unit_id")
  WHERE "entered_unit_id" IS NOT NULL;
