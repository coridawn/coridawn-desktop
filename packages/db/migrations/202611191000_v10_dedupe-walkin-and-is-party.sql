-- Safe idempotent migration:
-- 1. Merge any duplicate non-archived "Walk-in / Cash Customer" accounts per company, re-pointing all references to the oldest canonical row.
-- 2. Enforce uniqueness of non-archived account names per company (case-insensitive).
-- 3. Backfill account.is_party from Sundry Debtors / Sundry Creditors group subtree ancestry.

DO $$
DECLARE
  rec RECORD;
BEGIN
  -- 1. Dedupe duplicate active "Walk-in / Cash Customer" (or "Walk-in Customer") rows per company
  FOR rec IN
    WITH ranked AS (
      SELECT
        id,
        company_id,
        FIRST_VALUE(id) OVER (
          PARTITION BY company_id, lower(trim(name))
          ORDER BY created_at ASC, id ASC
        ) AS keep_id,
        ROW_NUMBER() OVER (
          PARTITION BY company_id, lower(trim(name))
          ORDER BY created_at ASC, id ASC
        ) AS rn
      FROM account
      WHERE COALESCE(is_archived, false) = false
        AND lower(trim(name)) IN ('walk-in / cash customer', 'walk-in customer')
    )
    SELECT id AS dup_id, keep_id, company_id
    FROM ranked
    WHERE rn > 1
  LOOP
    UPDATE voucher_line
       SET account_id = rec.keep_id
     WHERE company_id = rec.company_id
       AND account_id = rec.dup_id;

    UPDATE bill_allocation
       SET account_id = rec.keep_id
     WHERE company_id = rec.company_id
       AND account_id = rec.dup_id;

    DELETE FROM account_balance
     WHERE company_id = rec.company_id
       AND account_id = rec.dup_id;

    UPDATE account
       SET is_archived = true,
           name = name || ' (merged ' || left(rec.dup_id::text, 8) || ')'
     WHERE company_id = rec.company_id
       AND id = rec.dup_id;
  END LOOP;
END $$;

-- 2. Partial unique index preventing duplicate active ledger names per company
CREATE UNIQUE INDEX IF NOT EXISTS ux_account_company_lower_name_active
  ON account (company_id, lower(trim(name)))
  WHERE is_archived = false;

-- 3. Backfill is_party from Sundry Debtors / Sundry Creditors subtree ancestry
WITH RECURSIVE party_groups AS (
  SELECT id, company_id, reserved_key AS root_key
  FROM account_group
  WHERE reserved_key IN ('sundry_debtors', 'sundry_creditors')
  UNION ALL
  SELECT g.id, g.company_id, pg.root_key
  FROM account_group g
  JOIN party_groups pg ON g.parent_id = pg.id AND g.company_id = pg.company_id
)
UPDATE account a
SET
  is_party = true,
  party_type = CASE
    WHEN pg.root_key = 'sundry_debtors' THEN 'debtor'
    WHEN pg.root_key = 'sundry_creditors' THEN 'creditor'
    ELSE a.party_type
  END
FROM party_groups pg
WHERE a.account_group_id = pg.id
  AND a.company_id = pg.company_id
  AND (
    a.is_party IS DISTINCT FROM true
    OR a.party_type IS DISTINCT FROM CASE
      WHEN pg.root_key = 'sundry_debtors' THEN 'debtor'
      ELSE 'creditor'
    END
  );
