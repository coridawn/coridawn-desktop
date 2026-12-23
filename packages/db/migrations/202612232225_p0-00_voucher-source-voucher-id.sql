-- P0-00: Add nullable source_voucher_id FK + tenant-scoped index on voucher
-- so derived COGS and perpetual-inventory reclassification journals link cleanly
-- back to their originating sales/purchase voucher.

ALTER TABLE "voucher"
  ADD COLUMN IF NOT EXISTS "source_voucher_id" uuid REFERENCES "voucher"("id") ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS "idx_voucher_company_source_voucher"
  ON "voucher" ("company_id", "source_voucher_id");
