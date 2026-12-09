-- P1.1: Precision widening to numeric(18,6), integer unit conversion ratios,
-- multi-method stock valuation (weighted_average | fifo | fefo), unknown-cost
-- policy, and provisional cost tracking on stock_movement.
--
-- Depends on reporting.rpt_items_stock (202611212350), which reads stock_item
-- numeric columns directly and is dropped + recreated with original grants.
-- Every statement is additive or column-widening (reversible; rollback SQL below).

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DROP VIEW IF EXISTS reporting.rpt_items_stock;

ALTER TABLE "stock_item"
  ALTER COLUMN "opening_quantity" TYPE numeric(18, 6),
  ALTER COLUMN "opening_quantity" SET DEFAULT 0.000000,
  ALTER COLUMN "opening_rate" TYPE numeric(18, 6),
  ALTER COLUMN "opening_rate" SET DEFAULT 0.000000,
  ALTER COLUMN "standard_cost" TYPE numeric(18, 6),
  ALTER COLUMN "standard_selling_price" TYPE numeric(18, 6),
  ALTER COLUMN "reorder_level" TYPE numeric(18, 6),
  ALTER COLUMN "reorder_qty" TYPE numeric(18, 6),
  ALTER COLUMN "min_stock_level" TYPE numeric(18, 6),
  ALTER COLUMN "max_stock_level" TYPE numeric(18, 6),
  ALTER COLUMN "minimum_order_qty" TYPE numeric(18, 6),
  ALTER COLUMN "reorder_min_order_qty" TYPE numeric(18, 6),
  ALTER COLUMN "reorder_max_order_qty" TYPE numeric(18, 6),
  ALTER COLUMN "min_sales_qty" TYPE numeric(18, 6),
  ALTER COLUMN "max_sales_qty" TYPE numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "alt_ratio_numerator" bigint,
  ADD COLUMN IF NOT EXISTS "alt_ratio_denominator" bigint;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_stock_item_alt_ratio_positive'
      AND conrelid = '"stock_item"'::regclass
  ) THEN
    ALTER TABLE "stock_item"
      ADD CONSTRAINT "chk_stock_item_alt_ratio_positive"
      CHECK (
        ("alt_ratio_numerator" IS NULL AND "alt_ratio_denominator" IS NULL)
        OR ("alt_ratio_numerator" > 0 AND "alt_ratio_denominator" > 0)
      ) NOT VALID;
    ALTER TABLE "stock_item"
      VALIDATE CONSTRAINT "chk_stock_item_alt_ratio_positive";
  END IF;
END $$;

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

DO $$
DECLARE
  app_role text;
BEGIN
  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format('GRANT USAGE ON SCHEMA reporting TO %I', app_role);
      EXECUTE format('GRANT SELECT ON reporting.rpt_items_stock TO %I', app_role);
    END IF;
  END LOOP;
END $$;

ALTER TABLE "stock_opening"
  ALTER COLUMN "quantity" TYPE numeric(18, 6),
  ALTER COLUMN "quantity" SET DEFAULT 0.000000,
  ALTER COLUMN "rate" TYPE numeric(18, 6),
  ALTER COLUMN "rate" SET DEFAULT 0.000000;

ALTER TABLE "price_list_line"
  ALTER COLUMN "rate" TYPE numeric(18, 6),
  ALTER COLUMN "rate" SET DEFAULT 0.000000;

ALTER TABLE "voucher_stock_line"
  ALTER COLUMN "quantity" TYPE numeric(18, 6),
  ALTER COLUMN "quantity" SET DEFAULT 0.000000,
  ALTER COLUMN "billed_quantity" TYPE numeric(18, 6),
  ALTER COLUMN "billed_quantity" SET DEFAULT 0.000000,
  ALTER COLUMN "rate" TYPE numeric(18, 6),
  ALTER COLUMN "rate" SET DEFAULT 0.000000;

ALTER TABLE "stock_movement"
  ALTER COLUMN "quantity" TYPE numeric(18, 6),
  ALTER COLUMN "rate" TYPE numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "is_provisional_cost" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "provisional_cost_source" text;

CREATE INDEX IF NOT EXISTS "idx_stock_movement_provisional"
  ON "stock_movement" ("company_id", "stock_item_id")
  WHERE "is_provisional_cost" = true;

ALTER TABLE "item_unit_conversion"
  ADD COLUMN IF NOT EXISTS "numerator" bigint,
  ADD COLUMN IF NOT EXISTS "denominator" bigint;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_item_unit_conversion_ratio_positive'
      AND conrelid = '"item_unit_conversion"'::regclass
  ) THEN
    ALTER TABLE "item_unit_conversion"
      ADD CONSTRAINT "chk_item_unit_conversion_ratio_positive"
      CHECK (
        ("numerator" IS NULL AND "denominator" IS NULL)
        OR ("numerator" > 0 AND "denominator" > 0)
      ) NOT VALID;
    ALTER TABLE "item_unit_conversion"
      VALIDATE CONSTRAINT "chk_item_unit_conversion_ratio_positive";
  END IF;
END $$;

DO $$
DECLARE
  c record;
BEGIN
  FOR c IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = '"stock_config"'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%valuation%'
  LOOP
    EXECUTE format('ALTER TABLE "stock_config" DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE "stock_config"
  DROP CONSTRAINT IF EXISTS "stock_config_valuation_check";

ALTER TABLE "stock_config"
  ADD CONSTRAINT "stock_config_valuation_check"
  CHECK ("valuation" IN ('weighted_average', 'fifo', 'fefo')) NOT VALID;
ALTER TABLE "stock_config"
  VALIDATE CONSTRAINT "stock_config_valuation_check";

ALTER TABLE "stock_config"
  ADD COLUMN IF NOT EXISTS "unknown_cost_policy" text NOT NULL DEFAULT 'block',
  ADD COLUMN IF NOT EXISTS "max_round_off" numeric(18, 2) NOT NULL DEFAULT 1.00;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_stock_config_unknown_cost_policy'
      AND conrelid = '"stock_config"'::regclass
  ) THEN
    ALTER TABLE "stock_config"
      ADD CONSTRAINT "chk_stock_config_unknown_cost_policy"
      CHECK ("unknown_cost_policy" IN ('block', 'last_purchase_cost', 'standard_cost')) NOT VALID;
    ALTER TABLE "stock_config"
      VALIDATE CONSTRAINT "chk_stock_config_unknown_cost_policy";
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_stock_config_max_round_off'
      AND conrelid = '"stock_config"'::regclass
  ) THEN
    ALTER TABLE "stock_config"
      ADD CONSTRAINT "chk_stock_config_max_round_off"
      CHECK ("max_round_off" >= 0) NOT VALID;
    ALTER TABLE "stock_config"
      VALIDATE CONSTRAINT "chk_stock_config_max_round_off";
  END IF;
END $$;

ALTER TABLE "purchase_order_line"
  ALTER COLUMN "ordered_qty" TYPE numeric(18, 6),
  ALTER COLUMN "received_qty" TYPE numeric(18, 6),
  ALTER COLUMN "received_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "billed_qty" TYPE numeric(18, 6),
  ALTER COLUMN "billed_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "rate" TYPE numeric(18, 6);

ALTER TABLE "grn_line"
  ALTER COLUMN "received_qty" TYPE numeric(18, 6),
  ALTER COLUMN "accepted_qty" TYPE numeric(18, 6),
  ALTER COLUMN "rejected_qty" TYPE numeric(18, 6),
  ALTER COLUMN "rejected_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "billed_qty" TYPE numeric(18, 6),
  ALTER COLUMN "billed_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "rate" TYPE numeric(18, 6),
  ALTER COLUMN "rate" SET DEFAULT 0.000000;

ALTER TABLE "purchase_bill_match"
  ALTER COLUMN "ordered_qty" TYPE numeric(18, 6),
  ALTER COLUMN "ordered_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "received_qty" TYPE numeric(18, 6),
  ALTER COLUMN "received_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "billed_qty" TYPE numeric(18, 6),
  ALTER COLUMN "billed_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "po_rate" TYPE numeric(18, 6),
  ALTER COLUMN "po_rate" SET DEFAULT 0.000000,
  ALTER COLUMN "billed_rate" TYPE numeric(18, 6),
  ALTER COLUMN "billed_rate" SET DEFAULT 0.000000,
  ALTER COLUMN "qty_variance" TYPE numeric(18, 6),
  ALTER COLUMN "qty_variance" SET DEFAULT 0.000000,
  ALTER COLUMN "rate_variance" TYPE numeric(18, 6),
  ALTER COLUMN "rate_variance" SET DEFAULT 0.000000;

ALTER TABLE "sales_quotation_line"
  ALTER COLUMN "quantity" TYPE numeric(18, 6),
  ALTER COLUMN "rate" TYPE numeric(18, 6);

ALTER TABLE "sales_order_line"
  ALTER COLUMN "ordered_qty" TYPE numeric(18, 6),
  ALTER COLUMN "delivered_qty" TYPE numeric(18, 6),
  ALTER COLUMN "delivered_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "invoiced_qty" TYPE numeric(18, 6),
  ALTER COLUMN "invoiced_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "returned_qty" TYPE numeric(18, 6),
  ALTER COLUMN "returned_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "reserved_qty" TYPE numeric(18, 6),
  ALTER COLUMN "reserved_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "rate" TYPE numeric(18, 6);

ALTER TABLE "delivery_note_line"
  ALTER COLUMN "quantity" TYPE numeric(18, 6),
  ALTER COLUMN "invoiced_qty" TYPE numeric(18, 6),
  ALTER COLUMN "invoiced_qty" SET DEFAULT 0.000000,
  ALTER COLUMN "rate" TYPE numeric(18, 6);

COMMIT;

-- REVERSIBLE ROLLBACK REFERENCE (run inside explicit BEGIN; ... COMMIT; if reverting):
-- DROP INDEX IF EXISTS "idx_stock_movement_provisional";
-- ALTER TABLE "stock_movement" DROP COLUMN IF EXISTS "is_provisional_cost", DROP COLUMN IF EXISTS "provisional_cost_source";
-- ALTER TABLE "stock_config" DROP CONSTRAINT IF EXISTS "chk_stock_config_unknown_cost_policy", DROP CONSTRAINT IF EXISTS "chk_stock_config_max_round_off";
-- ALTER TABLE "stock_config" DROP CONSTRAINT IF EXISTS "stock_config_valuation_check", ADD CONSTRAINT "stock_config_valuation_check" CHECK ("valuation" = 'weighted_average');
-- ALTER TABLE "stock_config" DROP COLUMN IF EXISTS "unknown_cost_policy", DROP COLUMN IF EXISTS "max_round_off";
-- ALTER TABLE "item_unit_conversion" DROP CONSTRAINT IF EXISTS "chk_item_unit_conversion_ratio_positive", DROP COLUMN IF EXISTS "numerator", DROP COLUMN IF EXISTS "denominator";
-- ALTER TABLE "stock_item" DROP CONSTRAINT IF EXISTS "chk_stock_item_alt_ratio_positive", DROP COLUMN IF EXISTS "alt_ratio_numerator", DROP COLUMN IF EXISTS "alt_ratio_denominator";
