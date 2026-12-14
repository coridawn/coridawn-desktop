-- Additive, reversible migration for CA/CMA Sign-Off CPC classification metadata
-- Keeps reporting 100% compatible with pre-migration DBs via schema-compat.ts

ALTER TABLE voucher_line
  ADD COLUMN IF NOT EXISTS transaction_class TEXT,
  ADD COLUMN IF NOT EXISTS pnl_impact_status TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'voucher_line_transaction_class_chk'
  ) THEN
    ALTER TABLE voucher_line
      ADD CONSTRAINT voucher_line_transaction_class_chk
      CHECK (
        transaction_class IS NULL OR transaction_class IN (
          'SALES_REVENUE',
          'SALES_RETURN_CREDIT_NOTE',
          'COGS',
          'COGS_REVERSAL',
          'DIRECT_DEPT_EXPENSE',
          'SHARED_OVERHEAD_EXPENSE',
          'OVERHEAD_ALLOCATION_IN',
          'OVERHEAD_ALLOCATION_OUT',
          'INVENTORY_RECLASSIFICATION',
          'BALANCE_SHEET_MOVEMENT',
          'STATISTICAL_ONLY'
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'voucher_line_pnl_impact_status_chk'
  ) THEN
    ALTER TABLE voucher_line
      ADD CONSTRAINT voucher_line_pnl_impact_status_chk
      CHECK (
        pnl_impact_status IS NULL OR pnl_impact_status IN (
          'INCLUDED_PNL',
          'INCLUDED_ALLOCATION',
          'EXCLUDED_INVENTORY_RECLASS',
          'EXCLUDED_BALANCE_SHEET',
          'EXCLUDED_STATISTICAL'
        )
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS voucher_line_company_tx_class_idx
  ON voucher_line (company_id, transaction_class, pnl_impact_status)
  WHERE transaction_class IS NOT NULL;
