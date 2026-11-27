-- WorkHub M8: Stock Item Sync, Reorder Min/Max Cap, Shelf Life, Expiry Alert, and Opening Batch/Branch Tracking

ALTER TABLE "stock_item"
  ADD COLUMN IF NOT EXISTS "reorder_min_order_qty" numeric(18, 4),
  ADD COLUMN IF NOT EXISTS "reorder_max_order_qty" numeric(18, 4),
  ADD COLUMN IF NOT EXISTS "shelf_life_days" integer,
  ADD COLUMN IF NOT EXISTS "expiry_alert_days" integer NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "opening_date" date;

UPDATE "stock_item"
SET "reorder_min_order_qty" = "minimum_order_qty"
WHERE "reorder_min_order_qty" IS NULL
  AND "minimum_order_qty" IS NOT NULL
  AND "minimum_order_qty" >= 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'stock_item_reorder_min_nonneg'
  ) THEN
    ALTER TABLE "stock_item"
      ADD CONSTRAINT "stock_item_reorder_min_nonneg"
      CHECK ("reorder_min_order_qty" IS NULL OR "reorder_min_order_qty" >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'stock_item_reorder_max_nonneg'
  ) THEN
    ALTER TABLE "stock_item"
      ADD CONSTRAINT "stock_item_reorder_max_nonneg"
      CHECK ("reorder_max_order_qty" IS NULL OR "reorder_max_order_qty" >= 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'stock_item_reorder_max_gte_min'
  ) THEN
    ALTER TABLE "stock_item"
      ADD CONSTRAINT "stock_item_reorder_max_gte_min"
      CHECK (
        "reorder_min_order_qty" IS NULL
        OR "reorder_max_order_qty" IS NULL
        OR "reorder_max_order_qty" >= "reorder_min_order_qty"
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'stock_item_shelf_life_pos'
  ) THEN
    ALTER TABLE "stock_item"
      ADD CONSTRAINT "stock_item_shelf_life_pos"
      CHECK ("shelf_life_days" IS NULL OR "shelf_life_days" > 0);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'stock_item_expiry_alert_nonneg'
  ) THEN
    ALTER TABLE "stock_item"
      ADD CONSTRAINT "stock_item_expiry_alert_nonneg"
      CHECK ("expiry_alert_days" >= 0);
  END IF;
END $$;

ALTER TABLE "stock_movement"
  ADD COLUMN IF NOT EXISTS "manufacturing_date" date;

ALTER TABLE "stock_opening"
  ADD COLUMN IF NOT EXISTS "branch_gstin_id" uuid,
  ADD COLUMN IF NOT EXISTS "branch_label" text;

CREATE INDEX IF NOT EXISTS "idx_stock_movement_item_batch_expiry"
  ON "stock_movement" ("company_id", "stock_item_id", "godown_id", "batch_name", "expiry_date");
