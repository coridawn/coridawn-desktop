-- Wave 2 (wh-u2): Line-level Batch, Manufacturing Date & Expiry Date on GRN & Voucher Stock Lines

ALTER TABLE "grn_line"
  ADD COLUMN IF NOT EXISTS "manufacturing_date" date;

ALTER TABLE "voucher_stock_line"
  ADD COLUMN IF NOT EXISTS "manufacturing_date" date,
  ADD COLUMN IF NOT EXISTS "expiry_date" date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'grn_line_expiry_gte_mfg'
  ) THEN
    ALTER TABLE "grn_line"
      ADD CONSTRAINT "grn_line_expiry_gte_mfg"
      CHECK ("expiry_date" IS NULL OR "manufacturing_date" IS NULL OR "expiry_date" >= "manufacturing_date");
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'voucher_stock_line_expiry_gte_mfg'
  ) THEN
    ALTER TABLE "voucher_stock_line"
      ADD CONSTRAINT "voucher_stock_line_expiry_gte_mfg"
      CHECK ("expiry_date" IS NULL OR "manufacturing_date" IS NULL OR "expiry_date" >= "manufacturing_date");
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "idx_voucher_stock_line_batch"
  ON "voucher_stock_line" ("company_id", "voucher_id", "godown_id", "batch_name");
