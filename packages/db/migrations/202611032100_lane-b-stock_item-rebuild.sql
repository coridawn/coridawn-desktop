-- Lane B: Item Creation Rebuild & Schema Extension
-- Adds columns to stock_item, creates gst_rate_schedule, item_form_draft,
-- item_view_preference, item_variant, and item_bom_line.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 1. Extend stock_item
ALTER TABLE "stock_item"
  ADD COLUMN IF NOT EXISTS "tax_inclusive" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_non_gst" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_nil_rated" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "is_exempt" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "reverse_charge" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "itc_eligibility" text NOT NULL DEFAULT 'eligible',
  ADD COLUMN IF NOT EXISTS "cess_rate" numeric(5, 2) NOT NULL DEFAULT '0.00',
  ADD COLUMN IF NOT EXISTS "status" text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS "item_type" text NOT NULL DEFAULT 'stock',
  ADD COLUMN IF NOT EXISTS "vendor" text,
  ADD COLUMN IF NOT EXISTS "invoice_template" text DEFAULT 'standard',
  ADD COLUMN IF NOT EXISTS "tags" text[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "media" text[] DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "barcode" text,
  ADD COLUMN IF NOT EXISTS "mpn" text,
  ADD COLUMN IF NOT EXISTS "brand" text,
  ADD COLUMN IF NOT EXISTS "country_of_origin" text,
  ADD COLUMN IF NOT EXISTS "valuation_method" text DEFAULT 'fifo',
  ADD COLUMN IF NOT EXISTS "income_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "expense_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "asset_account_id" uuid REFERENCES "account"("id"),
  ADD COLUMN IF NOT EXISTS "allow_negative_stock" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "sell_out_of_stock" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "min_sales_qty" numeric(18, 4),
  ADD COLUMN IF NOT EXISTS "max_sales_qty" numeric(18, 4),
  ADD COLUMN IF NOT EXISTS "sales_description" text,
  ADD COLUMN IF NOT EXISTS "purchase_description" text,
  ADD COLUMN IF NOT EXISTS "lead_time_days" integer,
  ADD COLUMN IF NOT EXISTS "default_sales_unit" text,
  ADD COLUMN IF NOT EXISTS "default_purchase_unit" text,
  ADD COLUMN IF NOT EXISTS "custom_fields" text,
  ADD COLUMN IF NOT EXISTS "notes" text;

-- 2. GST Rate Schedule (statutory reference table with effective dating)
CREATE TABLE IF NOT EXISTS "gst_rate_schedule" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "hsn_sac_prefix" text NOT NULL,
  "description" text NOT NULL,
  "is_service" boolean NOT NULL DEFAULT false,
  "cgst_rate" numeric(5, 2) NOT NULL DEFAULT '0.00',
  "sgst_rate" numeric(5, 2) NOT NULL DEFAULT '0.00',
  "igst_rate" numeric(5, 2) NOT NULL DEFAULT '0.00',
  "cess_rate" numeric(5, 2) NOT NULL DEFAULT '0.00',
  "effective_from" date NOT NULL,
  "effective_to" date,
  "notification_ref" text,
  "verified" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "gst_rate_schedule_prefix_idx" ON "gst_rate_schedule" ("hsn_sac_prefix");
CREATE INDEX IF NOT EXISTS "gst_rate_schedule_effective_idx" ON "gst_rate_schedule" ("effective_from", "effective_to");

-- 3. Item Form Drafts (per user/company autosave)
CREATE TABLE IF NOT EXISTS "item_form_draft" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "draft_key" text NOT NULL,
  "payload" text NOT NULL,
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "item_form_draft_company_user_key" UNIQUE ("company_id", "user_id", "draft_key")
);

CREATE INDEX IF NOT EXISTS "item_form_draft_company_idx" ON "item_form_draft" ("company_id", "user_id");

ALTER TABLE "item_form_draft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "item_form_draft" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'item_form_draft' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY "tenant_isolation" ON "item_form_draft"
      USING (company_id::text = current_setting('app.company_id', true))
      WITH CHECK (company_id::text = current_setting('app.company_id', true));
  END IF;
END $$;

-- 4. Item View Preferences (standard/advanced and active views per user)
CREATE TABLE IF NOT EXISTS "item_view_preference" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "mode" text NOT NULL DEFAULT 'standard',
  "active_views" text[] NOT NULL DEFAULT '{}',
  "updated_at" timestamp NOT NULL DEFAULT NOW(),
  CONSTRAINT "item_view_pref_company_user_key" UNIQUE ("company_id", "user_id")
);

CREATE INDEX IF NOT EXISTS "item_view_pref_company_idx" ON "item_view_preference" ("company_id", "user_id");

ALTER TABLE "item_view_preference" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "item_view_preference" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'item_view_preference' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY "tenant_isolation" ON "item_view_preference"
      USING (company_id::text = current_setting('app.company_id', true))
      WITH CHECK (company_id::text = current_setting('app.company_id', true));
  END IF;
END $$;

-- 5. Item Variants
CREATE TABLE IF NOT EXISTS "item_variant" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "stock_item_id" uuid NOT NULL REFERENCES "stock_item"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "option_values" text NOT NULL,
  "sku" text,
  "barcode" text,
  "selling_price" numeric(18, 2),
  "buying_price" numeric(18, 2),
  "opening_quantity" numeric(18, 4) NOT NULL DEFAULT '0.0000',
  "is_active" boolean NOT NULL DEFAULT true,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "item_variant_company_stock_idx" ON "item_variant" ("company_id", "stock_item_id");

ALTER TABLE "item_variant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "item_variant" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'item_variant' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY "tenant_isolation" ON "item_variant"
      USING (company_id::text = current_setting('app.company_id', true))
      WITH CHECK (company_id::text = current_setting('app.company_id', true));
  END IF;
END $$;

-- 6. Item BOM Lines (Bill of Materials)
CREATE TABLE IF NOT EXISTS "item_bom_line" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "parent_item_id" uuid NOT NULL REFERENCES "stock_item"("id") ON DELETE CASCADE,
  "component_item_id" uuid NOT NULL REFERENCES "stock_item"("id") ON DELETE CASCADE,
  "quantity" numeric(18, 4) NOT NULL,
  "scrap_percent" numeric(5, 2) NOT NULL DEFAULT '0.00',
  "unit_name" text,
  "notes" text,
  "created_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "item_bom_line_company_parent_idx" ON "item_bom_line" ("company_id", "parent_item_id");

ALTER TABLE "item_bom_line" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "item_bom_line" FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'item_bom_line' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY "tenant_isolation" ON "item_bom_line"
      USING (company_id::text = current_setting('app.company_id', true))
      WITH CHECK (company_id::text = current_setting('app.company_id', true));
  END IF;
END $$;

COMMIT;
