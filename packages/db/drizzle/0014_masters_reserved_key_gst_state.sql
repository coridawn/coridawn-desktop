-- 0014: Masters foundations for P5.
-- Forward-only. Applied migrations are never edited.
--
-- 1. account_group.reserved_key: stable immutable key per CAS-003 (CAS-003 decision 1).
--    Predefined groups carry a reserved_key (e.g. current_assets); user-created groups
--    leave it null. Partial unique index keeps reserved_key unique per company.
-- 2. gst_state: global GST state/UT reference table per CAS-002 (CBIC codes 01-38, 97;
--    legacy 25, 28 not active for new registrations). No company_id: reference data is
--    the same for every tenant. Granted SELECT-only to the app role (no RLS; not a
--    company table).
-- 3. unit.seed_source: marks product-default units per CAS-005 P5 entry gate.
-- 4. voucher_type: abbreviation, numbering_method, optional_by_default, allow_zero_value,
--    restart_on_fy per CAS-005 P5 scope.

-- 1a. reserved_key column (nullable: user groups have none).
ALTER TABLE "account_group"
  ADD COLUMN IF NOT EXISTS "reserved_key" text;

-- 1b. Backfill reserved_key for rows seeded by earlier phases, matched by canonical name.
UPDATE "account_group"
SET "reserved_key" = CASE "name"
  WHEN 'Branch/Divisions' THEN 'branch_divisions'
  WHEN 'Capital Account' THEN 'capital_account'
  WHEN 'Current Assets' THEN 'current_assets'
  WHEN 'Current Liabilities' THEN 'current_liabilities'
  WHEN 'Direct Expenses' THEN 'direct_expenses'
  WHEN 'Direct Incomes' THEN 'direct_incomes'
  WHEN 'Fixed Assets' THEN 'fixed_assets'
  WHEN 'Indirect Expenses' THEN 'indirect_expenses'
  WHEN 'Indirect Incomes' THEN 'indirect_incomes'
  WHEN 'Investments' THEN 'investments'
  WHEN 'Loans (Liability)' THEN 'loans_liability'
  WHEN 'Misc. Expenses (ASSET)' THEN 'misc_expenses_asset'
  WHEN 'Purchase Accounts' THEN 'purchase_accounts'
  WHEN 'Sales Accounts' THEN 'sales_accounts'
  WHEN 'Suspense A/c' THEN 'suspense_account'
  WHEN 'Bank Accounts' THEN 'bank_accounts'
  WHEN 'Bank OD A/c (Bank OCC Accounts)' THEN 'bank_od_accounts'
  WHEN 'Cash-in-hand' THEN 'cash_in_hand'
  WHEN 'Deposits (Asset)' THEN 'deposits_asset'
  WHEN 'Duties & Taxes' THEN 'duties_taxes'
  WHEN 'Loans & Advances (Asset)' THEN 'loans_advances_asset'
  WHEN 'Provisions' THEN 'provisions'
  WHEN 'Reserves & Surplus' THEN 'reserves_surplus'
  WHEN 'Secured Loans' THEN 'secured_loans'
  WHEN 'Stock-in-hand' THEN 'stock_in_hand'
  WHEN 'Sundry Creditors' THEN 'sundry_creditors'
  WHEN 'Sundry Debtors' THEN 'sundry_debtors'
  WHEN 'Unsecured Loans' THEN 'unsecured_loans'
END
WHERE "name" IN (
  'Branch/Divisions','Capital Account','Current Assets','Current Liabilities',
  'Direct Expenses','Direct Incomes','Fixed Assets','Indirect Expenses',
  'Indirect Incomes','Investments','Loans (Liability)','Misc. Expenses (ASSET)',
  'Purchase Accounts','Sales Accounts','Suspense A/c','Bank Accounts',
  'Bank OD A/c (Bank OCC Accounts)','Cash-in-hand','Deposits (Asset)',
  'Duties & Taxes','Loans & Advances (Asset)','Provisions','Reserves & Surplus',
  'Secured Loans','Stock-in-hand','Sundry Creditors','Sundry Debtors',
  'Unsecured Loans'
);

-- 1c. Partial unique index: one reserved_key per company (nulls excluded).
CREATE UNIQUE INDEX IF NOT EXISTS "uq_account_group_company_reserved_key"
  ON "account_group" ("company_id", "reserved_key")
  WHERE "reserved_key" IS NOT NULL;

-- 2. gst_state global reference table.
CREATE TABLE IF NOT EXISTS "gst_state" (
  "code" text PRIMARY KEY,
  "name" text NOT NULL,
  "active" boolean NOT NULL DEFAULT true,
  "legacy" boolean NOT NULL DEFAULT false,
  "seed_source" text NOT NULL DEFAULT 'cbic',
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

GRANT SELECT ON TABLE "gst_state" TO "app";

-- 3. unit.seed_source.
ALTER TABLE "unit"
  ADD COLUMN IF NOT EXISTS "seed_source" text;

-- 4. voucher_type master fields per CAS-005.
ALTER TABLE "voucher_type"
  ADD COLUMN IF NOT EXISTS "abbreviation" text,
  ADD COLUMN IF NOT EXISTS "numbering_method" text NOT NULL DEFAULT 'automatic',
  ADD COLUMN IF NOT EXISTS "optional_by_default" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "allow_zero_value" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "restart_on_fy" boolean NOT NULL DEFAULT false;
