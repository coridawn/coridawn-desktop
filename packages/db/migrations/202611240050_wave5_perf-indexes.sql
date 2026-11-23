-- Wave 5: Covering performance indexes for stock_movement valuation/listItems and bill_allocation settlement/MSME 43B(h) queries.
-- Note: Standard transactional CREATE INDEX IF NOT EXISTS (no CONCURRENTLY inside transactional migration runner).

CREATE INDEX IF NOT EXISTS "idx_stock_movement_company_item_occurred"
  ON "stock_movement" ("company_id", "stock_item_id", "occurred_on", "created_at");

CREATE INDEX IF NOT EXISTS "idx_bill_allocation_company_account_bill"
  ON "bill_allocation" ("company_id", "account_id", "bill_name", "bill_type");
