-- v11 Phase 4: Credit period & due date end to end (S11, S2, S8)

ALTER TABLE purchase_order
  ADD COLUMN IF NOT EXISTS credit_days INTEGER;

ALTER TABLE voucher
  ADD COLUMN IF NOT EXISTS credit_days INTEGER;

ALTER TABLE voucher
  ADD COLUMN IF NOT EXISTS due_date DATE;

ALTER TABLE voucher
  ADD COLUMN IF NOT EXISTS due_date_source TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'voucher_due_date_source_check'
  ) THEN
    ALTER TABLE voucher
      ADD CONSTRAINT voucher_due_date_source_check
      CHECK (
        due_date_source IS NULL
        OR due_date_source IN ('master', 'po', 'bill', 'manual', 'migrated')
      );
  END IF;
END $$;

ALTER TABLE bill_allocation
  ADD COLUMN IF NOT EXISTS credit_days INTEGER;

-- Backfill legacy purchase & sales vouchers with missing due_date using party credit_period_days
UPDATE voucher v
SET
  credit_days = COALESCE(v.credit_days, a.credit_period_days, 0),
  due_date = COALESCE(v.due_date, v.date + COALESCE(v.credit_days, a.credit_period_days, 0)),
  due_date_source = COALESCE(v.due_date_source, 'migrated')
FROM voucher_line vl
JOIN account a ON a.id = vl.account_id AND a.company_id = vl.company_id
WHERE vl.voucher_id = v.id
  AND vl.company_id = v.company_id
  AND a.is_party = true
  AND v.voucher_type IN ('sales', 'purchase')
  AND v.due_date IS NULL;

-- Backfill bill_allocation.due_date & credit_days from parent voucher
UPDATE bill_allocation ba
SET
  credit_days = COALESCE(ba.credit_days, v.credit_days, 0),
  due_date = COALESCE(ba.due_date, v.due_date, v.date + COALESCE(v.credit_days, 0))
FROM voucher v
WHERE ba.voucher_id = v.id
  AND ba.company_id = v.company_id
  AND ba.due_date IS NULL;
