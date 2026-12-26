-- Additive migration: enforce stock_item.item_type domain + index,
-- and add structured multi-mode discount columns to voucher_stock_line and purchase_order_line.
-- Reversible: drop constraints/index/columns if needed.

-- 1. Backfill any invalid/null item_type values safely.
UPDATE "stock_item"
SET "item_type" = CASE
  WHEN "gst_supply_type" = 'services' THEN 'service'
  ELSE 'stock'
END
WHERE "item_type" IS NULL
   OR "item_type" NOT IN ('stock', 'service', 'non-stock');

-- 2. Add idempotent CHECK constraint enforcing canonical item_type values.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_stock_item_item_type'
      AND conrelid = 'stock_item'::regclass
  ) THEN
    ALTER TABLE "stock_item"
      ADD CONSTRAINT "chk_stock_item_item_type"
      CHECK ("item_type" IN ('stock', 'service', 'non-stock'));
  END IF;
END $$;

-- 3. Add index for fast filtered listing by company + item_type.
CREATE INDEX IF NOT EXISTS "idx_stock_item_company_item_type"
  ON "stock_item" ("company_id", "item_type");

-- 4. Multi-mode discount columns on voucher_stock_line (nullable, backward-compatible).
ALTER TABLE "voucher_stock_line"
  ADD COLUMN IF NOT EXISTS "discount_type" text,
  ADD COLUMN IF NOT EXISTS "discount_value" numeric(18, 4),
  ADD COLUMN IF NOT EXISTS "free_qty" numeric(18, 4) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_voucher_stock_line_discount_type'
      AND conrelid = 'voucher_stock_line'::regclass
  ) THEN
    ALTER TABLE "voucher_stock_line"
      ADD CONSTRAINT "chk_voucher_stock_line_discount_type"
      CHECK (
        "discount_type" IS NULL
        OR "discount_type" IN ('percent', 'flat', 'per_unit', 'free_qty')
      );
  END IF;
END $$;

-- 5. Multi-mode discount columns on purchase_order_line (nullable, backward-compatible).
ALTER TABLE "purchase_order_line"
  ADD COLUMN IF NOT EXISTS "discount_type" text,
  ADD COLUMN IF NOT EXISTS "discount_value" numeric(18, 4),
  ADD COLUMN IF NOT EXISTS "free_qty" numeric(18, 4) NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_purchase_order_line_discount_type'
      AND conrelid = 'purchase_order_line'::regclass
  ) THEN
    ALTER TABLE "purchase_order_line"
      ADD CONSTRAINT "chk_purchase_order_line_discount_type"
      CHECK (
        "discount_type" IS NULL
        OR "discount_type" IN ('percent', 'flat', 'per_unit', 'free_qty')
      );
  END IF;
END $$;
