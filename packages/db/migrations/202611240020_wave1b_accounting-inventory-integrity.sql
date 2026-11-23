-- Wave 1B: Accounting, Procurement, O2C, Inventory Valuation & Concurrency Integrity

-- 1. Stock movement traceability & batch/serial/expiry tracking (delivery notes + batch ledger columns)
ALTER TABLE "stock_movement"
  ADD COLUMN IF NOT EXISTS "delivery_note_id" uuid REFERENCES "delivery_note"("id") ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS "batch_name" text,
  ADD COLUMN IF NOT EXISTS "serial_number" text,
  ADD COLUMN IF NOT EXISTS "expiry_date" date;

CREATE INDEX IF NOT EXISTS "idx_stock_movement_dn_id"
  ON "stock_movement" ("delivery_note_id");

-- 2. GRN idempotency key unique partial index (transactional; NO CONCURRENTLY)
CREATE UNIQUE INDEX IF NOT EXISTS "uq_grn_company_idempotency"
  ON "goods_receipt_note" ("company_id", "idempotency_key")
  WHERE "idempotency_key" IS NOT NULL;

-- 3. Active document number uniqueness for Sales Quotation, Sales Order, Delivery Note
CREATE UNIQUE INDEX IF NOT EXISTS "uq_sales_quotation_company_number_active"
  ON "sales_quotation" ("company_id", "quotation_number")
  WHERE "status" <> 'cancelled';

CREATE UNIQUE INDEX IF NOT EXISTS "uq_sales_order_company_number_active"
  ON "sales_order" ("company_id", "order_number")
  WHERE "status" <> 'cancelled';

CREATE UNIQUE INDEX IF NOT EXISTS "uq_delivery_note_company_number_active"
  ON "delivery_note" ("company_id", "delivery_number")
  WHERE "status" <> 'cancelled';

-- 4. Unify bill_allocation.credit_days with legacy credit_period_days
ALTER TABLE "bill_allocation"
  ADD COLUMN IF NOT EXISTS "credit_days" integer;

UPDATE "bill_allocation"
SET "credit_days" = COALESCE("credit_days", "credit_period_days")
WHERE "credit_days" IS NULL
  AND "credit_period_days" IS NOT NULL;

-- 5. Explicit custom_voucher_number flag replacing hardcoded 'SLS/' prefix heuristic
ALTER TABLE "voucher"
  ADD COLUMN IF NOT EXISTS "custom_voucher_number" boolean NOT NULL DEFAULT false;

UPDATE "voucher"
SET "custom_voucher_number" = true
WHERE "custom_voucher_number" = false
  AND "voucher_number" IS NOT NULL
  AND "voucher_number" <> 'DRAFT'
  AND "voucher_number" NOT LIKE 'SLS/%';

-- 6. Default stock valuation method to weighted_average (fifo remains opt-in)
ALTER TABLE "stock_item"
  ALTER COLUMN "valuation_method" SET DEFAULT 'weighted_average';

UPDATE "stock_item"
SET "valuation_method" = 'weighted_average'
WHERE "valuation_method" = 'fifo'
   OR "valuation_method" IS NULL;
