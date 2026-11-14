-- Phase A: Backfill standard accounting groups, ledgers, units, and tax slabs for all companies.
-- Idempotent, safe to run multiple times.

-- 0. Ensure company columns exist
ALTER TABLE "company"
  ADD COLUMN IF NOT EXISTS "city" text,
  ADD COLUMN IF NOT EXISTS "pincode" text,
  ADD COLUMN IF NOT EXISTS "website" text,
  ADD COLUMN IF NOT EXISTS "gst_registration_type" text,
  ADD COLUMN IF NOT EXISTS "bank_name" text,
  ADD COLUMN IF NOT EXISTS "bank_account_holder" text,
  ADD COLUMN IF NOT EXISTS "bank_account_number" text,
  ADD COLUMN IF NOT EXISTS "bank_ifsc" text,
  ADD COLUMN IF NOT EXISTS "bank_branch" text,
  ADD COLUMN IF NOT EXISTS "upi_id" text,
  ADD COLUMN IF NOT EXISTS "signatory_name" text,
  ADD COLUMN IF NOT EXISTS "signatory_image_url" text,
  ADD COLUMN IF NOT EXISTS "default_terms" text,
  ADD COLUMN IF NOT EXISTS "default_notes" text,
  ADD COLUMN IF NOT EXISTS "invoice_prefix" text,
  ADD COLUMN IF NOT EXISTS "eway_threshold" numeric,
  ADD COLUMN IF NOT EXISTS "default_document_style" jsonb,
  ADD COLUMN IF NOT EXISTS "invoice_beginner_mode" text,
  ADD COLUMN IF NOT EXISTS "invoice_coach_dismissed" boolean;

-- 1. Ensure unique index on (company_id, reserved_key)
CREATE UNIQUE INDEX IF NOT EXISTS "uq_account_group_company_reserved_key"
  ON "account_group" ("company_id", "reserved_key")
  WHERE "reserved_key" IS NOT NULL;



-- 2. Primary account groups
INSERT INTO "account_group" ("company_id", "name", "nature", "normal_balance", "is_predefined", "is_primary", "reserved_key", "sort_order")
SELECT c.id, g.name, g.nature, g.normal_balance, true, true, g.reserved_key, g.sort_order
FROM "company" c
CROSS JOIN (VALUES
  ('branch_divisions', 'Branch/Divisions', 'other', null, 1),
  ('capital_account', 'Capital Account', 'equity', 'Cr', 2),
  ('current_assets', 'Current Assets', 'asset', 'Dr', 3),
  ('current_liabilities', 'Current Liabilities', 'liability', 'Cr', 4),
  ('direct_expenses', 'Direct Expenses', 'expense', 'Dr', 5),
  ('direct_incomes', 'Direct Incomes', 'income', 'Cr', 6),
  ('fixed_assets', 'Fixed Assets', 'asset', 'Dr', 7),
  ('indirect_expenses', 'Indirect Expenses', 'expense', 'Dr', 8),
  ('indirect_incomes', 'Indirect Incomes', 'income', 'Cr', 9),
  ('investments', 'Investments', 'asset', 'Dr', 10),
  ('loans_liability', 'Loans (Liability)', 'liability', 'Cr', 11),
  ('misc_expenses_asset', 'Misc. Expenses (ASSET)', 'asset', 'Dr', 12),
  ('purchase_accounts', 'Purchase Accounts', 'expense', 'Dr', 13),
  ('sales_accounts', 'Sales Accounts', 'income', 'Cr', 14),
  ('suspense_account', 'Suspense A/c', 'other', null, 15)
) AS g(reserved_key, name, nature, normal_balance, sort_order)
ON CONFLICT ("company_id", "reserved_key") WHERE "reserved_key" IS NOT NULL DO NOTHING;

-- 3. Sub account groups
INSERT INTO "account_group" ("company_id", "name", "nature", "normal_balance", "parent_id", "is_predefined", "is_primary", "reserved_key", "sort_order")
SELECT c.id, g.name, g.nature, g.normal_balance, p.id, true, false, g.reserved_key, g.sort_order
FROM "company" c
CROSS JOIN (VALUES
  ('bank_accounts', 'Bank Accounts', 'asset', 'Dr', 'current_assets', 16),
  ('bank_od_accounts', 'Bank OD A/c (Bank OCC Accounts)', 'liability', 'Cr', 'loans_liability', 17),
  ('cash_in_hand', 'Cash-in-hand', 'asset', 'Dr', 'current_assets', 18),
  ('deposits_asset', 'Deposits (Asset)', 'asset', 'Dr', 'current_assets', 19),
  ('duties_taxes', 'Duties & Taxes', 'liability', 'Cr', 'current_liabilities', 20),
  ('loans_advances_asset', 'Loans & Advances (Asset)', 'asset', 'Dr', 'current_assets', 21),
  ('provisions', 'Provisions', 'liability', 'Cr', 'current_liabilities', 22),
  ('reserves_surplus', 'Reserves & Surplus', 'equity', 'Cr', 'capital_account', 23),
  ('secured_loans', 'Secured Loans', 'liability', 'Cr', 'loans_liability', 24),
  ('stock_in_hand', 'Stock-in-hand', 'asset', 'Dr', 'current_assets', 25),
  ('sundry_creditors', 'Sundry Creditors', 'liability', 'Cr', 'current_liabilities', 26),
  ('sundry_debtors', 'Sundry Debtors', 'asset', 'Dr', 'current_assets', 27),
  ('unsecured_loans', 'Unsecured Loans', 'liability', 'Cr', 'loans_liability', 28)
) AS g(reserved_key, name, nature, normal_balance, parent_reserved_key, sort_order)
JOIN "account_group" p ON p.company_id = c.id AND p.reserved_key = g.parent_reserved_key
ON CONFLICT ("company_id", "reserved_key") WHERE "reserved_key" IS NOT NULL DO NOTHING;

-- 4. Standard units
INSERT INTO "unit" ("company_id", "name", "symbol", "is_simple", "decimal_places", "seed_source")
SELECT c.id, u.name, u.symbol, true, u.decimals, 'product_default'
FROM "company" c
CROSS JOIN (VALUES
  ('Numbers', 'Nos', 0),
  ('Pieces', 'Pcs', 0),
  ('Kilogram', 'Kg', 3),
  ('Gram', 'Gm', 0),
  ('Litre', 'Ltr', 3),
  ('Meter', 'Mtr', 3),
  ('Box', 'Box', 0),
  ('Hours', 'Hrs', 2),
  ('Days', 'Day', 0),
  ('Months', 'Month', 0)
) AS u(name, symbol, decimals)
WHERE NOT EXISTS (
  SELECT 1 FROM "unit" WHERE "company_id" = c.id AND (LOWER("symbol") = LOWER(u.symbol) OR LOWER("name") = LOWER(u.name))
);

-- 5. Standard Tax Slabs
INSERT INTO "tax_rate" ("company_id", "label", "rate", "cess", "source_url", "verified", "dev_placeholder", "is_active", "effective_from")
SELECT c.id, t.label, t.rate::numeric, t.cess::numeric, 'https://cbic-gst.gov.in/', true, false, true, '2017-07-01'::date
FROM "company" c
CROSS JOIN (VALUES
  ('GST 0% (Nil / Exempt)', 0.00, 0.00),
  ('GST 0.25% (Precious Stones)', 0.25, 0.00),
  ('GST 3% (Gold & Silver)', 3.00, 0.00),
  ('GST 5%', 5.00, 0.00),
  ('GST 12%', 12.00, 0.00),
  ('GST 18%', 18.00, 0.00),
  ('GST 28%', 28.00, 0.00),
  ('GST 28% + 12% Cess', 28.00, 12.00)
) AS t(label, rate, cess)
WHERE NOT EXISTS (
  SELECT 1 FROM "tax_rate" WHERE "company_id" = c.id AND "rate" = t.rate::numeric AND "cess" = t.cess::numeric
);

