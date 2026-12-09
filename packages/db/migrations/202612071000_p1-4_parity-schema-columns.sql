-- Phase 1.4: Schema parity columns resolving `no-column` contract/form fields
-- Additive & reversible (nullable / safe defaults).

BEGIN;

SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- 1. Stock item compliance, BOM, and identifier parity columns
ALTER TABLE "stock_item"
  ADD COLUMN IF NOT EXISTS "ean_upc" text,
  ADD COLUMN IF NOT EXISTS "asin" text,
  ADD COLUMN IF NOT EXISTS "customs_tariff_duty" numeric(5, 2),
  ADD COLUMN IF NOT EXISTS "e_invoice_applicable" boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "e_way_bill_threshold_override" numeric(18, 2),
  ADD COLUMN IF NOT EXISTS "mrp_based_tax" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "abatement_rate" numeric(5, 2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS "is_bom_active" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "production_unit" text DEFAULT '1 Unit',
  ADD COLUMN IF NOT EXISTS "by_products" text;

-- 2. Structured party address country column on account
ALTER TABLE "account"
  ADD COLUMN IF NOT EXISTS "country" text DEFAULT 'India';

-- 3. Voucher header commercial/transport parity columns
ALTER TABLE "voucher"
  ADD COLUMN IF NOT EXISTS "po_number" text,
  ADD COLUMN IF NOT EXISTS "terms" text,
  ADD COLUMN IF NOT EXISTS "supply_category" text,
  ADD COLUMN IF NOT EXISTS "place_of_supply_state_code" text,
  ADD COLUMN IF NOT EXISTS "billing_address" text,
  ADD COLUMN IF NOT EXISTS "shipping_address" text,
  ADD COLUMN IF NOT EXISTS "transport_details" jsonb;

COMMIT;
