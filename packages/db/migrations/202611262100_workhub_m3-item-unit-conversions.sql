-- WorkHub M3: Normalized Item Alternate Unit Conversions (`item_unit_conversion`)
-- Explicit conversion rule: 1 alt_unit = factor * base_unit (factor > 0, up to 6 decimals)

CREATE TABLE IF NOT EXISTS "item_unit_conversion" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "item_id" uuid NOT NULL REFERENCES "stock_item"("id") ON DELETE CASCADE,
  "alt_unit_id" uuid NOT NULL REFERENCES "unit"("id") ON DELETE RESTRICT,
  "base_unit_id" uuid NOT NULL REFERENCES "unit"("id") ON DELETE RESTRICT,
  "factor" numeric(18, 6) NOT NULL CHECK ("factor" > 0),
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" timestamptz NOT NULL DEFAULT now(),
  "updated_at" timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "chk_item_unit_conversion_distinct_units" CHECK ("alt_unit_id" <> "base_unit_id"),
  CONSTRAINT "uq_item_unit_conversion_company_item_alt" UNIQUE ("company_id", "item_id", "alt_unit_id")
);

CREATE INDEX IF NOT EXISTS "idx_item_unit_conversion_company_item"
  ON "item_unit_conversion" ("company_id", "item_id", "sort_order");

ALTER TABLE "item_unit_conversion" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "item_unit_conversion" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "item_unit_conversion_tenant_isolation" ON "item_unit_conversion";
CREATE POLICY "item_unit_conversion_tenant_isolation"
  ON "item_unit_conversion"
  FOR ALL
  USING ("company_id"::text = current_setting('app.company_id', true))
  WITH CHECK ("company_id"::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "item_unit_conversion" TO "app";
  END IF;
END $$;
