-- Dedupe V2: Upgrade override audit columns, add high-speed lookup indexes
-- (phone, email, gstin, pan, voucher double-entry/bill), and ensure soft-unique
-- display names do not throw Postgres 23505 when authorized CREATE_ANYWAY override is used.

ALTER TABLE "duplicate_override_log"
  ADD COLUMN IF NOT EXISTS "override_type" text NOT NULL DEFAULT 'SOFT_WARNING',
  ADD COLUMN IF NOT EXISTS "user_reason" text,
  ADD COLUMN IF NOT EXISTS "import_batch_id" uuid,
  ADD COLUMN IF NOT EXISTS "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS "idx_dup_override_log_batch"
  ON "duplicate_override_log" ("company_id", "import_batch_id")
  WHERE "import_batch_id" IS NOT NULL;

-- Ensure authorized CREATE_ANYWAY overrides on soft-unique stock item display names
-- are enforced by service-layer RBAC + advisory locks rather than hard 23505 failure.
-- Strict system keys (ux_stock_item_company_norm_sku_active, ux_stock_item_company_norm_barcode_active,
-- ux_unit_company_norm_symbol_active, uq_voucher_company_type_number_posted) remain strictly enforced in DB.
DROP INDEX IF EXISTS "ux_stock_item_company_norm_name_active";
INSERT INTO "duplicate_index_status" ("index_name", "entity", "status", "duplicate_group_count", "checked_at")
VALUES ('ux_stock_item_company_norm_name_active', 'stock_item', 'relaxed_to_service_guard', 0, now())
ON CONFLICT ("index_name") DO UPDATE
  SET status = 'relaxed_to_service_guard', checked_at = now();

-- High-speed partial lookup indexes for single-record & batch candidate blocking
CREATE INDEX IF NOT EXISTS "idx_account_company_norm_gstin"
  ON "account" ("company_id", public.norm_dup_id("gstin"))
  WHERE "is_archived" = false AND "gstin" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_account_company_norm_pan"
  ON "account" ("company_id", public.norm_dup_id("pan"))
  WHERE "is_archived" = false AND "pan" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_account_company_norm_phone"
  ON "account" ("company_id", RIGHT(regexp_replace(COALESCE("phone", ''), '\D', '', 'g'), 10))
  WHERE "is_archived" = false AND "phone" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_account_company_norm_email"
  ON "account" ("company_id", lower(btrim("email")))
  WHERE "is_archived" = false AND "email" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "idx_voucher_company_party_amount_date"
  ON "voucher" ("company_id", "total_amount", "date")
  WHERE "is_cancelled" = false;

CREATE INDEX IF NOT EXISTS "idx_voucher_company_norm_ref"
  ON "voucher" ("company_id", upper(regexp_replace(COALESCE("reference_no", ''), '[^A-Za-z0-9]+', '', 'g')))
  WHERE "is_cancelled" = false AND "reference_no" IS NOT NULL;
