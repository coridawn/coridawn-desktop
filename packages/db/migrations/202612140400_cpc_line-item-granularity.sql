-- Additive, reversible migration for Production-Grade Line-Item Granularity & Master Defaults
-- 1. voucher_line operational, GST ITC, TDS & discount columns
-- 2. voucher_stock_line ledger, CC/PC, IO, ITC, TDS & upstream line lineage columns
-- 3. stock_item.default_tds_section & stock_group.default_godown_id
-- 4. membership (salesperson/employee) default CC/PC mapping

ALTER TABLE voucher_line
  ADD COLUMN IF NOT EXISTS godown_id uuid,
  ADD COLUMN IF NOT EXISTS itc_eligibility text,
  ADD COLUMN IF NOT EXISTS tds_section text,
  ADD COLUMN IF NOT EXISTS tds_rate numeric(5, 2),
  ADD COLUMN IF NOT EXISTS discount_amount numeric(18, 2),
  ADD COLUMN IF NOT EXISTS discount_percent numeric(7, 4);

ALTER TABLE voucher_stock_line
  ADD COLUMN IF NOT EXISTS account_id uuid,
  ADD COLUMN IF NOT EXISTS profit_centre_id uuid,
  ADD COLUMN IF NOT EXISTS cost_centre_id uuid,
  ADD COLUMN IF NOT EXISTS internal_order_id uuid,
  ADD COLUMN IF NOT EXISTS itc_eligibility text,
  ADD COLUMN IF NOT EXISTS tds_section text,
  ADD COLUMN IF NOT EXISTS tds_rate numeric(5, 2),
  ADD COLUMN IF NOT EXISTS discount_percent numeric(7, 4),
  ADD COLUMN IF NOT EXISTS source_order_line_id uuid,
  ADD COLUMN IF NOT EXISTS source_grn_line_id uuid,
  ADD COLUMN IF NOT EXISTS source_challan_line_id uuid;

ALTER TABLE stock_item
  ADD COLUMN IF NOT EXISTS default_tds_section text;

ALTER TABLE stock_group
  ADD COLUMN IF NOT EXISTS default_godown_id uuid;

ALTER TABLE membership
  ADD COLUMN IF NOT EXISTS default_cost_centre_id uuid,
  ADD COLUMN IF NOT EXISTS default_profit_centre_id uuid;

CREATE INDEX IF NOT EXISTS idx_voucher_line_godown
  ON voucher_line (company_id, godown_id)
  WHERE godown_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_voucher_line_internal_order
  ON voucher_line (company_id, internal_order_id)
  WHERE internal_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_voucher_stock_line_pc
  ON voucher_stock_line (company_id, profit_centre_id)
  WHERE profit_centre_id IS NOT NULL;
