-- Masters & Inventory Phase 1B: Stock Item Full Indian GST/Tax Fields, Inventory Controls & Tax Slabs
-- Strictly additive, idempotent, safe on existing rows.

ALTER TABLE "stock_item"
  ADD COLUMN IF NOT EXISTS "sku" text,
  ADD COLUMN IF NOT EXISTS "hsn_description" text,
  ADD COLUMN IF NOT EXISTS "tax_calculation_type" text NOT NULL DEFAULT 'on_value',
  ADD COLUMN IF NOT EXISTS "cess_per_unit_paise" bigint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "tax_effective_from" date,
  ADD COLUMN IF NOT EXISTS "default_godown_id" uuid REFERENCES "godown"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "alternate_unit_id" uuid REFERENCES "unit"("id") ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS "alt_unit_numerator" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "alt_unit_denominator" numeric(18, 6),
  ADD COLUMN IF NOT EXISTS "track_expiry" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "reorder_qty" numeric(18, 4),
  ADD COLUMN IF NOT EXISTS "min_stock_level" numeric(18, 4),
  ADD COLUMN IF NOT EXISTS "max_stock_level" numeric(18, 4),
  ADD COLUMN IF NOT EXISTS "is_tax_inclusive_purchase" boolean NOT NULL DEFAULT false;

-- Value/rate-based GST tax slabs (e.g., apparel / footwear MRP or sale-rate slabs)
CREATE TABLE IF NOT EXISTS "item_tax_slab" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "stock_item_id" uuid NOT NULL REFERENCES "stock_item"("id") ON DELETE CASCADE,
  "min_rate_paise" bigint NOT NULL DEFAULT 0,
  "max_rate_paise" bigint,
  "gst_rate" numeric(5, 2) NOT NULL DEFAULT 0.00,
  "cess_rate" numeric(5, 2) NOT NULL DEFAULT 0.00,
  "effective_from" date,
  "created_at" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "idx_item_tax_slab_company_item"
  ON "item_tax_slab" ("company_id", "stock_item_id");

ALTER TABLE "item_tax_slab" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "item_tax_slab" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "item_tax_slab_tenant_isolation" ON "item_tax_slab";
CREATE POLICY "item_tax_slab_tenant_isolation"
  ON "item_tax_slab"
  FOR ALL
  USING ("company_id"::text = current_setting('app.company_id', true))
  WITH CHECK ("company_id"::text = current_setting('app.company_id', true));

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "item_tax_slab" TO "app";
  END IF;
END $$;
