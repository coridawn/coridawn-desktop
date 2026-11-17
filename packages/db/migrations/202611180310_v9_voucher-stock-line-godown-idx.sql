-- Ensure every hot FK on voucher_stock_line has a supporting B-tree index
CREATE INDEX IF NOT EXISTS idx_voucher_stock_line_godown_id
  ON voucher_stock_line (godown_id);
