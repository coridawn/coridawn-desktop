-- Performance indexes for large voucher, line, and master collections
CREATE INDEX IF NOT EXISTS idx_voucher_line_voucher_id ON voucher_line (voucher_id);
CREATE INDEX IF NOT EXISTS idx_voucher_line_company_account ON voucher_line (company_id, account_id);
CREATE INDEX IF NOT EXISTS idx_voucher_company_status_date ON voucher (company_id, status, date);
CREATE INDEX IF NOT EXISTS idx_account_company_group ON account (company_id, account_group_id);
CREATE INDEX IF NOT EXISTS idx_stock_item_company_name ON stock_item (company_id, name);
CREATE INDEX IF NOT EXISTS idx_voucher_company_type_date ON voucher (company_id, voucher_type, date);
