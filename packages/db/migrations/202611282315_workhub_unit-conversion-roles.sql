-- WorkHub: Alternate unit roles (`item_unit_conversion.role`) and default transaction unit IDs (`stock_item.default_purchase_unit_id`, `default_sales_unit_id`)

ALTER TABLE "item_unit_conversion"
  ADD COLUMN IF NOT EXISTS "role" text NOT NULL DEFAULT 'both';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_item_unit_conversion_role'
      AND conrelid = '"item_unit_conversion"'::regclass
  ) THEN
    ALTER TABLE "item_unit_conversion"
      ADD CONSTRAINT "chk_item_unit_conversion_role"
      CHECK ("role" IN ('both', 'purchase', 'sales', 'packaging'));
  END IF;
END $$;

ALTER TABLE "stock_item"
  ADD COLUMN IF NOT EXISTS "default_purchase_unit_id" uuid REFERENCES "unit"("id") ON DELETE SET NULL;

ALTER TABLE "stock_item"
  ADD COLUMN IF NOT EXISTS "default_sales_unit_id" uuid REFERENCES "unit"("id") ON DELETE SET NULL;
