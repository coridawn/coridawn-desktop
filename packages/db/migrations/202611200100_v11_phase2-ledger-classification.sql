-- v11 Phase 2: Explicit Ledger vs Customer vs Supplier classification (S5, S6)
-- Fixes OWNER_CAP and any mis-flagged party rows across all tenants.

ALTER TABLE account
  ADD COLUMN IF NOT EXISTS ledger_kind TEXT NOT NULL DEFAULT 'general';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'account_ledger_kind_check'
  ) THEN
    ALTER TABLE account
      ADD CONSTRAINT account_ledger_kind_check
      CHECK (ledger_kind IN ('general', 'customer', 'supplier'));
  END IF;
END $$;

-- Recursive group classification: Sundry Debtors subtree -> customer; Sundry Creditors subtree -> supplier; else general
WITH RECURSIVE group_kind AS (
  SELECT
    id,
    company_id,
    CASE
      WHEN reserved_key = 'sundry_debtors' THEN 'customer'
      WHEN reserved_key = 'sundry_creditors' THEN 'supplier'
      ELSE NULL
    END AS kind
  FROM account_group
  WHERE reserved_key IN ('sundry_debtors', 'sundry_creditors')
  UNION ALL
  SELECT
    child.id,
    child.company_id,
    parent.kind
  FROM account_group child
  JOIN group_kind parent ON child.parent_id = parent.id AND child.company_id = parent.company_id
)
UPDATE account a
SET
  ledger_kind = COALESCE(gk.kind, 'general'),
  is_party = (gk.kind IS NOT NULL),
  party_type = CASE
    WHEN gk.kind = 'customer' THEN 'debtor'
    WHEN gk.kind = 'supplier' THEN 'creditor'
    ELSE NULL
  END,
  updated_at = NOW()
FROM (
  SELECT a2.id, gk2.kind
  FROM account a2
  LEFT JOIN group_kind gk2 ON gk2.id = a2.account_group_id AND gk2.company_id = a2.company_id
) gk
WHERE a.id = gk.id;

-- Ensure reserved system accounts are flagged is_system = true
UPDATE account
SET is_system = true, updated_at = NOW()
WHERE code IN (
  'OB_DIFF',
  'OPENING_BALANCE_EQUITY',
  'ROUND_OFF',
  'PROFIT_LOSS',
  'STOCK_IN_HAND',
  'GRN_ACCRUAL',
  'TDS_PAY',
  'RCM_PAY'
)
   OR lower(btrim(name)) IN (
  'opening balance difference',
  'opening balance equity',
  'round off',
  'profit & loss',
  'profit & loss a/c',
  'stock-in-hand',
  'grn accrual'
);

CREATE INDEX IF NOT EXISTS idx_account_company_ledger_kind
  ON account (company_id, ledger_kind);
