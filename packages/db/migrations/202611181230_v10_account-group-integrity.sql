-- v10 Workstream A & D: Hierarchical Account Group integrity, party-group constraints, derived ledger view, and column preferences
BEGIN;

-- 1. Account Group metadata columns
ALTER TABLE "account_group"
  ADD COLUMN IF NOT EXISTS "is_party_group" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "affects_gross_profit" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "schedule_iii_head" text,
  ADD COLUMN IF NOT EXISTS "archived_at" timestamp;

CREATE INDEX IF NOT EXISTS "account_group_company_parent_idx"
  ON "account_group" ("company_id", "parent_id");

CREATE INDEX IF NOT EXISTS "account_group_company_archived_idx"
  ON "account_group" ("company_id", "archived_at");

-- 2. Backfill missing parent_id links for seeded sub-groups & propagate flags
UPDATE "account_group" c
SET "parent_id" = p.id
FROM "account_group" p
WHERE c.company_id = p.company_id
  AND c.parent_id IS NULL
  AND c.is_primary = false
  AND (
    (c.reserved_key IN ('bank_accounts', 'cash_in_hand', 'deposits_asset', 'loans_advances_asset', 'stock_in_hand', 'sundry_debtors', 'input_tax_credit') AND p.reserved_key = 'current_assets')
    OR (c.reserved_key IN ('duties_taxes', 'provisions', 'sundry_creditors') AND p.reserved_key = 'current_liabilities')
    OR (c.reserved_key = 'statutory_dues' AND p.reserved_key = 'duties_taxes')
    OR (c.reserved_key IN ('bank_od_accounts', 'secured_loans', 'unsecured_loans') AND p.reserved_key = 'loans_liability')
    OR (c.reserved_key = 'reserves_surplus' AND p.reserved_key = 'capital_account')
  );

WITH RECURSIVE party_tree AS (
  SELECT id, company_id
  FROM "account_group"
  WHERE reserved_key IN ('sundry_debtors', 'sundry_creditors')
  UNION ALL
  SELECT g.id, g.company_id
  FROM "account_group" g
  JOIN party_tree pt ON g.parent_id = pt.id AND g.company_id = pt.company_id
)
UPDATE "account_group" g
SET "is_party_group" = true
FROM party_tree pt
WHERE g.id = pt.id AND g.is_party_group = false;

WITH RECURSIVE gp_tree AS (
  SELECT id, company_id
  FROM "account_group"
  WHERE reserved_key IN ('sales_accounts', 'purchase_accounts', 'direct_incomes', 'direct_expenses')
  UNION ALL
  SELECT g.id, g.company_id
  FROM "account_group" g
  JOIN gp_tree gt ON g.parent_id = gt.id AND g.company_id = gt.company_id
)
UPDATE "account_group" g
SET "affects_gross_profit" = true
FROM gp_tree gt
WHERE g.id = gt.id AND g.affects_gross_profit = false;

-- 3. DB Trigger: Account Group hierarchy, nature inheritance, system group protection, & archive guard
CREATE OR REPLACE FUNCTION fn_enforce_account_group_hierarchy()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_parent record;
  v_cycle boolean;
  v_has_mismatch boolean;
  v_has_live_child boolean;
  v_has_live_account boolean;
  v_has_wrong_party boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Protect predefined/system groups from rename, reparent, nature edit, or archive
    IF OLD.is_predefined THEN
      IF NEW.name IS DISTINCT FROM OLD.name THEN
        RAISE EXCEPTION 'System account group "%" cannot be renamed.', OLD.name;
      END IF;
      IF NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
        RAISE EXCEPTION 'System account group "%" cannot be moved.', OLD.name;
      END IF;
      IF NEW.nature IS DISTINCT FROM OLD.nature THEN
        RAISE EXCEPTION 'System account group "%" nature cannot be changed.', OLD.name;
      END IF;
      IF NEW.archived_at IS NOT NULL THEN
        RAISE EXCEPTION 'System account group "%" cannot be archived.', OLD.name;
      END IF;
    END IF;

    -- Block archiving a group that still has active child groups or active ledgers
    IF NEW.archived_at IS NOT NULL AND OLD.archived_at IS NULL THEN
      SELECT EXISTS (
        SELECT 1 FROM account_group
        WHERE company_id = NEW.company_id AND parent_id = NEW.id AND archived_at IS NULL
      ) INTO v_has_live_child;
      IF v_has_live_child THEN
        RAISE EXCEPTION 'Cannot archive group "%" while it has active child groups.', NEW.name;
      END IF;

      SELECT EXISTS (
        SELECT 1 FROM account
        WHERE company_id = NEW.company_id AND account_group_id = NEW.id AND COALESCE(is_archived, false) = false
      ) INTO v_has_live_account;
      IF v_has_live_account THEN
        RAISE EXCEPTION 'Cannot archive group "%" while it contains active ledgers.', NEW.name;
      END IF;
    END IF;
  END IF;

  -- Parent checks: same company, non-archived, no cycles, and child nature MUST equal parent nature
  IF NEW.parent_id IS NOT NULL THEN
    IF NEW.parent_id = NEW.id THEN
      RAISE EXCEPTION 'Account group "%" cannot be its own parent.', NEW.name;
    END IF;

    SELECT id, company_id, name, nature, is_party_group, archived_at
      INTO v_parent
    FROM account_group
    WHERE id = NEW.parent_id;

    IF NOT FOUND OR v_parent.company_id <> NEW.company_id THEN
      RAISE EXCEPTION 'Parent group does not belong to this company.';
    END IF;

    IF v_parent.archived_at IS NOT NULL THEN
      RAISE EXCEPTION 'Cannot place group "%" under archived group "%".', NEW.name, v_parent.name;
    END IF;

    IF TG_OP = 'UPDATE' THEN
      WITH RECURSIVE sub AS (
        SELECT id FROM account_group WHERE company_id = NEW.company_id AND id = NEW.id
        UNION ALL
        SELECT g.id FROM account_group g JOIN sub s ON g.parent_id = s.id WHERE g.company_id = NEW.company_id
      )
      SELECT EXISTS (SELECT 1 FROM sub WHERE id = NEW.parent_id) INTO v_cycle;
      IF v_cycle THEN
        RAISE EXCEPTION 'Moving group "%" under "%" would create a circular hierarchy.', NEW.name, v_parent.name;
      END IF;
    END IF;

    IF NEW.nature IS DISTINCT FROM v_parent.nature THEN
      IF TG_OP = 'UPDATE' AND OLD.parent_id IS DISTINCT FROM NEW.parent_id THEN
        RAISE EXCEPTION 'Cannot move account group "%" across natures (% -> %).', NEW.name, OLD.nature, v_parent.nature;
      ELSE
        RAISE EXCEPTION 'DB Invariant Violation: Child account group "%" nature (%) must match parent "%" nature (%).',
          NEW.name, NEW.nature, v_parent.name, v_parent.nature;
      END IF;
    END IF;

    IF v_parent.is_party_group THEN
      NEW.is_party_group := true;
    END IF;
  END IF;

  -- Block changing a group's nature if any child group has a different nature
  IF TG_OP = 'UPDATE' AND NEW.nature IS DISTINCT FROM OLD.nature THEN
    SELECT EXISTS (
      SELECT 1 FROM account_group
      WHERE company_id = NEW.company_id AND parent_id = NEW.id AND nature IS DISTINCT FROM NEW.nature
    ) INTO v_has_mismatch;
    IF v_has_mismatch THEN
      RAISE EXCEPTION 'Cannot change nature of "%" while child groups depend on it.', NEW.name;
    END IF;
  END IF;

  -- If moving a group's parent, ensure debtor/creditor ledgers inside its subtree stay in their Sundry subtree
  IF TG_OP = 'UPDATE' AND NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
    IF EXISTS (
      WITH RECURSIVE subtree AS (
        SELECT id FROM account_group WHERE company_id = NEW.company_id AND id = NEW.id
        UNION ALL
        SELECT g.id FROM account_group g JOIN subtree s ON g.parent_id = s.id WHERE g.company_id = NEW.company_id
      )
      SELECT 1 FROM account a JOIN subtree s ON s.id = a.account_group_id
      WHERE a.company_id = NEW.company_id AND a.party_type IN ('debtor', 'creditor')
    ) THEN
      -- Verify ancestors of NEW.parent_id contain the required sundry root
      SELECT EXISTS (
        WITH RECURSIVE subtree AS (
          SELECT id FROM account_group WHERE company_id = NEW.company_id AND id = NEW.id
          UNION ALL
          SELECT g.id FROM account_group g JOIN subtree s ON g.parent_id = s.id WHERE g.company_id = NEW.company_id
        ),
        anc AS (
          SELECT id, parent_id, reserved_key FROM account_group WHERE company_id = NEW.company_id AND id = NEW.parent_id
          UNION ALL
          SELECT g.id, g.parent_id, g.reserved_key FROM account_group g JOIN anc ON anc.parent_id = g.id WHERE g.company_id = NEW.company_id
        )
        SELECT 1 FROM account a JOIN subtree s ON s.id = a.account_group_id
        WHERE a.company_id = NEW.company_id
          AND (
            (a.party_type = 'debtor' AND NOT EXISTS (SELECT 1 FROM anc WHERE reserved_key = 'sundry_debtors'))
            OR (a.party_type = 'creditor' AND NOT EXISTS (SELECT 1 FROM anc WHERE reserved_key = 'sundry_creditors'))
          )
      ) INTO v_has_wrong_party;
      IF v_has_wrong_party THEN
        RAISE EXCEPTION 'Cannot move group "%": party ledgers must remain inside their Sundry Debtors or Sundry Creditors subtree.', NEW.name;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_account_group_hierarchy ON account_group;
CREATE TRIGGER trg_enforce_account_group_hierarchy
  BEFORE INSERT OR UPDATE ON account_group
  FOR EACH ROW
  EXECUTE FUNCTION fn_enforce_account_group_hierarchy();

CREATE OR REPLACE FUNCTION fn_protect_system_account_group_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.is_predefined AND EXISTS (SELECT 1 FROM company WHERE id = OLD.company_id) THEN
    RAISE EXCEPTION 'Protected system account group "%" cannot be deleted.', OLD.name;
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_system_account_group_delete ON account_group;
CREATE TRIGGER trg_protect_system_account_group_delete
  BEFORE DELETE ON account_group
  FOR EACH ROW
  EXECUTE FUNCTION fn_protect_system_account_group_delete();

-- 4. DB Trigger: Party ledgers must sit under Sundry Debtors (debtor) or Sundry Creditors (creditor)
CREATE OR REPLACE FUNCTION fn_enforce_account_party_group()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_grp_company uuid;
  v_grp_archived timestamp;
  v_ok boolean;
BEGIN
  SELECT company_id, archived_at INTO v_grp_company, v_grp_archived
  FROM account_group
  WHERE id = NEW.account_group_id;

  IF NOT FOUND OR v_grp_company <> NEW.company_id THEN
    RAISE EXCEPTION 'Ledger "%" account_group_id is invalid for this company.', NEW.name;
  END IF;

  IF TG_OP = 'INSERT' AND v_grp_archived IS NOT NULL THEN
    RAISE EXCEPTION 'Cannot assign ledger "%" to an archived account group.', NEW.name;
  END IF;

  IF NEW.party_type IN ('debtor', 'creditor') THEN
    WITH RECURSIVE anc AS (
      SELECT id, parent_id, reserved_key
      FROM account_group
      WHERE id = NEW.account_group_id AND company_id = NEW.company_id
      UNION ALL
      SELECT g.id, g.parent_id, g.reserved_key
      FROM account_group g
      JOIN anc ON anc.parent_id = g.id
      WHERE g.company_id = NEW.company_id
    )
    SELECT EXISTS (
      SELECT 1 FROM anc
      WHERE reserved_key = CASE
        WHEN NEW.party_type = 'debtor' THEN 'sundry_debtors'
        ELSE 'sundry_creditors'
      END
    ) INTO v_ok;

    IF NOT v_ok THEN
      RAISE EXCEPTION 'DB Invariant Violation: % ledger "%" must live under the % subtree.',
        NEW.party_type,
        NEW.name,
        CASE WHEN NEW.party_type = 'debtor' THEN 'Sundry Debtors' ELSE 'Sundry Creditors' END;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_account_party_group ON account;
CREATE TRIGGER trg_enforce_account_party_group
  BEFORE INSERT OR UPDATE OF account_group_id, party_type ON account
  FOR EACH ROW
  EXECUTE FUNCTION fn_enforce_account_party_group();

-- 5. Derived Ledger Classification View (account has NO stored nature; always derived from group)
CREATE OR REPLACE VIEW account_ledger_view AS
SELECT
  a.id,
  a.company_id,
  a.account_group_id,
  a.name,
  a.code,
  a.is_system,
  a.is_predefined,
  a.is_party,
  a.party_type,
  a.opening_balance,
  a.opening_balance_type,
  a.is_archived,
  a.schedule_iii_head AS ledger_schedule_iii_head,
  COALESCE(a.schedule_iii_head, g.schedule_iii_head) AS effective_schedule_iii_head,
  g.name AS group_name,
  g.reserved_key AS group_reserved_key,
  g.nature AS derived_nature,
  COALESCE(g.normal_balance, CASE WHEN g.nature IN ('asset', 'expense') THEN 'Dr' ELSE 'Cr' END) AS derived_normal_balance,
  g.is_party_group,
  g.affects_gross_profit,
  CASE
    WHEN g.nature IN ('income', 'expense') THEN 'Profit & Loss'
    ELSE 'Balance Sheet'
  END AS statement_placement
FROM account a
JOIN account_group g ON g.id = a.account_group_id AND g.company_id = a.company_id;

GRANT SELECT ON account_ledger_view TO "app";

-- 6. User Table Preferences (Workstream D)
CREATE TABLE IF NOT EXISTS "user_table_preference" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "company_id" uuid NOT NULL REFERENCES "company"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL,
  "table_key" text NOT NULL,
  "config" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "created_at" timestamp NOT NULL DEFAULT NOW(),
  "updated_at" timestamp NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_table_preference_company_user_table_uq"
  ON "user_table_preference" ("company_id", "user_id", "table_key");

ALTER TABLE "user_table_preference" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "user_table_preference" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation ON "user_table_preference";
CREATE POLICY tenant_isolation ON "user_table_preference"
  USING (company_id::text = current_setting('app.company_id', true))
  WITH CHECK (company_id::text = current_setting('app.company_id', true));

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "user_table_preference" TO "app";

COMMIT;
