-- v9 Step 7: Schema & performance index audit (FK coverage & 100k-voucher composite paths)

CREATE INDEX IF NOT EXISTS idx_voucher_company_date_created_desc
  ON voucher (company_id, date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_voucher_company_type_status_date_desc
  ON voucher (company_id, voucher_type, status, date DESC);

CREATE INDEX IF NOT EXISTS idx_voucher_purchase_order_id
  ON voucher (purchase_order_id);

CREATE INDEX IF NOT EXISTS idx_voucher_grn_id
  ON voucher (grn_id);

CREATE INDEX IF NOT EXISTS idx_voucher_line_company_account_voucher
  ON voucher_line (company_id, account_id, voucher_id);

CREATE INDEX IF NOT EXISTS idx_bill_allocation_company_account_bill
  ON bill_allocation (company_id, account_id, bill_name);

CREATE INDEX IF NOT EXISTS idx_bill_allocation_voucher_id
  ON bill_allocation (voucher_id);

CREATE INDEX IF NOT EXISTS idx_bill_allocation_voucher_line_id
  ON bill_allocation (voucher_line_id);

CREATE INDEX IF NOT EXISTS idx_voucher_tax_line_company_voucher
  ON voucher_tax_line (company_id, voucher_id);

CREATE INDEX IF NOT EXISTS idx_voucher_tax_line_voucher_id
  ON voucher_tax_line (voucher_id);

CREATE INDEX IF NOT EXISTS idx_voucher_stock_line_voucher_id
  ON voucher_stock_line (voucher_id);

CREATE INDEX IF NOT EXISTS idx_voucher_stock_line_company_item
  ON voucher_stock_line (company_id, stock_item_id);

CREATE INDEX IF NOT EXISTS idx_stock_movement_voucher_id
  ON stock_movement (voucher_id);

CREATE INDEX IF NOT EXISTS idx_stock_movement_po_id
  ON stock_movement (purchase_order_id);

CREATE INDEX IF NOT EXISTS idx_stock_movement_grn_id
  ON stock_movement (grn_id);

CREATE INDEX IF NOT EXISTS idx_audit_log_company_created_desc
  ON audit_log (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_session_user_id
  ON session (user_id);

CREATE INDEX IF NOT EXISTS idx_auth_account_user_id
  ON auth_account (user_id);

CREATE INDEX IF NOT EXISTS idx_cost_centre_alloc_company_voucher
  ON cost_centre_allocation (company_id, voucher_id);

CREATE INDEX IF NOT EXISTS idx_cost_centre_alloc_voucher_line
  ON cost_centre_allocation (voucher_line_id);

CREATE INDEX IF NOT EXISTS idx_cost_centre_alloc_centre
  ON cost_centre_allocation (cost_centre_id);

CREATE INDEX IF NOT EXISTS idx_account_opening_bill_company_account
  ON account_opening_bill (company_id, account_id);

CREATE INDEX IF NOT EXISTS idx_stock_opening_company_item_godown
  ON stock_opening (company_id, stock_item_id, godown_id);

CREATE INDEX IF NOT EXISTS idx_stock_item_company_active
  ON stock_item (company_id, is_active);

CREATE INDEX IF NOT EXISTS idx_purchase_bill_match_po_id
  ON purchase_bill_match (purchase_order_id);

CREATE INDEX IF NOT EXISTS idx_purchase_bill_match_grn_id
  ON purchase_bill_match (grn_id);

CREATE INDEX IF NOT EXISTS idx_purchase_bill_match_item_id
  ON purchase_bill_match (stock_item_id);

CREATE INDEX IF NOT EXISTS idx_grn_line_po_line_id
  ON grn_line (purchase_order_line_id);

CREATE INDEX IF NOT EXISTS idx_grn_line_item_id
  ON grn_line (stock_item_id);

CREATE INDEX IF NOT EXISTS idx_po_line_item_id
  ON purchase_order_line (stock_item_id);

CREATE INDEX IF NOT EXISTS idx_bank_match_voucher_id
  ON bank_match (voucher_id);

CREATE INDEX IF NOT EXISTS idx_bank_statement_row_voucher_id
  ON bank_statement_row (voucher_id);

CREATE INDEX IF NOT EXISTS idx_bank_statement_row_category_acc_id
  ON bank_statement_row (category_account_id);
