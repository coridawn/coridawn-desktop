-- Additive, reversible migration for Complete Reference Pick-Up & Master Auto-Fetch Hydration
-- 1. Order-to-Cash CPC & reference propagation columns (Quotation -> SO -> Delivery Note -> Voucher)
-- 2. Procure-to-Pay internal order propagation columns (PO -> GRN -> Purchase Bill)
-- 3. Master auto-fetch defaults on account (default godown, salesperson, split template, expense ledger)
-- 4. Voucher / voucher_line linkage & orthogonal cost-category values

ALTER TABLE sales_quotation
  ADD COLUMN IF NOT EXISTS cost_centre_id uuid,
  ADD COLUMN IF NOT EXISTS profit_centre_id uuid,
  ADD COLUMN IF NOT EXISTS salesperson text,
  ADD COLUMN IF NOT EXISTS delivery_godown_id uuid,
  ADD COLUMN IF NOT EXISTS internal_order_id uuid;

ALTER TABLE sales_quotation_line
  ADD COLUMN IF NOT EXISTS cost_centre_id uuid,
  ADD COLUMN IF NOT EXISTS profit_centre_id uuid,
  ADD COLUMN IF NOT EXISTS allocations_json jsonb,
  ADD COLUMN IF NOT EXISTS internal_order_id uuid;

ALTER TABLE sales_order
  ADD COLUMN IF NOT EXISTS internal_order_id uuid;

ALTER TABLE sales_order_line
  ADD COLUMN IF NOT EXISTS allocations_json jsonb,
  ADD COLUMN IF NOT EXISTS internal_order_id uuid;

ALTER TABLE delivery_note
  ADD COLUMN IF NOT EXISTS cost_centre_id uuid,
  ADD COLUMN IF NOT EXISTS profit_centre_id uuid,
  ADD COLUMN IF NOT EXISTS salesperson text,
  ADD COLUMN IF NOT EXISTS internal_order_id uuid;

ALTER TABLE delivery_note_line
  ADD COLUMN IF NOT EXISTS cost_centre_id uuid,
  ADD COLUMN IF NOT EXISTS profit_centre_id uuid,
  ADD COLUMN IF NOT EXISTS allocations_json jsonb,
  ADD COLUMN IF NOT EXISTS internal_order_id uuid;

ALTER TABLE purchase_order
  ADD COLUMN IF NOT EXISTS internal_order_id uuid;

ALTER TABLE purchase_order_line
  ADD COLUMN IF NOT EXISTS internal_order_id uuid;

ALTER TABLE goods_receipt_note
  ADD COLUMN IF NOT EXISTS internal_order_id uuid;

ALTER TABLE grn_line
  ADD COLUMN IF NOT EXISTS internal_order_id uuid;

ALTER TABLE voucher
  ADD COLUMN IF NOT EXISTS sales_order_id uuid,
  ADD COLUMN IF NOT EXISTS delivery_note_id uuid,
  ADD COLUMN IF NOT EXISTS salesperson text,
  ADD COLUMN IF NOT EXISTS internal_order_id uuid;

ALTER TABLE voucher_line
  ADD COLUMN IF NOT EXISTS internal_order_id uuid,
  ADD COLUMN IF NOT EXISTS cost_category_values_json jsonb;

ALTER TABLE account
  ADD COLUMN IF NOT EXISTS default_godown_id uuid,
  ADD COLUMN IF NOT EXISTS default_salesperson text,
  ADD COLUMN IF NOT EXISTS default_split_template_id uuid,
  ADD COLUMN IF NOT EXISTS default_expense_ledger_id uuid;

CREATE INDEX IF NOT EXISTS idx_voucher_sales_order
  ON voucher (company_id, sales_order_id)
  WHERE sales_order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_voucher_delivery_note
  ON voucher (company_id, delivery_note_id)
  WHERE delivery_note_id IS NOT NULL;
