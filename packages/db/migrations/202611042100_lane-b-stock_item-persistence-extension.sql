-- Lane B: Item Persistence Extension & Company Masters Seeding
-- Adds missing persistence columns to stock_item, creates item_supplier join table,
-- and idempotently ensures all companies have default stock masters (group, category, godown, units).

BEGIN;

-- 1. Additive columns to stock_item
ALTER TABLE "stock_item"
  ADD COLUMN IF NOT EXISTS "preferred_supplier_id" uuid,
  ADD COLUMN IF NOT EXISTS "supplier_part_number" text,
  ADD COLUMN IF NOT EXISTS "taxability" text NOT NULL DEFAULT 'taxable',
  ADD COLUMN IF NOT EXISTS "salesperson_id" uuid,
  ADD COLUMN IF NOT EXISTS "sales_group_id" uuid,
  ADD COLUMN IF NOT EXISTS "purchasing_group_id" uuid,
  ADD COLUMN IF NOT EXISTS "version" integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "attachments" text[] DEFAULT '{}';

-- Backfill taxability from legacy booleans if needed
UPDATE "stock_item"
SET "taxability" = CASE
  WHEN "is_non_gst" = true THEN 'non_gst'
  WHEN "is_nil_rated" = true THEN 'nil_rated'
  WHEN "is_exempt" = true THEN 'exempt'
  ELSE 'taxable'
END
WHERE "taxability" = 'taxable' AND ("is_non_gst" = true OR "is_nil_rated" = true OR "is_exempt" = true);

-- 2. Item Supplier Join Table (multi-supplier procurement)
CREATE TABLE IF NOT EXISTS "item_supplier" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "stock_item_id" uuid NOT NULL REFERENCES "stock_item"("id") ON DELETE CASCADE,
  "supplier_party_id" uuid,
  "supplier_part_number" text,
  "lead_time_days" integer,
  "purchase_cost" numeric(18, 2),
  "is_preferred" boolean NOT NULL DEFAULT false,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "item_supplier_company_stock_idx" ON "item_supplier" ("company_id", "stock_item_id");

ALTER TABLE "item_supplier" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "item_supplier" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'item_supplier' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY "tenant_isolation" ON "item_supplier"
      USING (company_id::text = current_setting('app.company_id', true))
      WITH CHECK (company_id::text = current_setting('app.company_id', true));
  END IF;
END $$;

-- 3. Idempotent Company Bootstrap Seeding for Existing Companies
-- Seed default stock group if missing
INSERT INTO "stock_group" ("company_id", "name", "is_primary")
SELECT c.id, 'Primary', true
FROM "company" c
WHERE NOT EXISTS (
  SELECT 1 FROM "stock_group" sg WHERE sg.company_id = c.id
);

-- Seed default stock category if missing
INSERT INTO "stock_category" ("company_id", "name")
SELECT c.id, 'General'
FROM "company" c
WHERE NOT EXISTS (
  SELECT 1 FROM "stock_category" sc WHERE sc.company_id = c.id
);

-- Seed default godown if missing
INSERT INTO "godown" ("company_id", "name")
SELECT c.id, 'Main Location'
FROM "company" c
WHERE NOT EXISTS (
  SELECT 1 FROM "godown" g WHERE g.company_id = c.id
);

-- Seed standard simple units if missing
INSERT INTO "unit" ("company_id", "name", "symbol", "is_simple", "decimal_places", "seed_source")
SELECT c.id, u.name, u.symbol, true, u.dp, 'product_default'
FROM "company" c
CROSS JOIN (
  VALUES 
    ('Numbers', 'Nos', 0),
    ('Pieces', 'Pcs', 0),
    ('Kilogram', 'Kg', 3),
    ('Gram', 'Gm', 0),
    ('Litre', 'Ltr', 3),
    ('Meter', 'Mtr', 3),
    ('Box', 'Box', 0)
) AS u(name, symbol, dp)
WHERE NOT EXISTS (
  SELECT 1 FROM "unit" un WHERE un.company_id = c.id AND un.name = u.name
);

-- Seed compound unit Dozen if missing
INSERT INTO "unit" ("company_id", "name", "symbol", "is_simple", "decimal_places", "base_unit", "conversion", "seed_source")
SELECT c.id, 'Dozen', 'Dozen', false, 0, 'Nos', 12.000000, 'product_default'
FROM "company" c
WHERE NOT EXISTS (
  SELECT 1 FROM "unit" un WHERE un.company_id = c.id AND un.name = 'Dozen'
);

COMMIT;
