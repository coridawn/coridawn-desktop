-- v9 Step 4: Chart of Accounts Schedule III / Archive Support & Postgres Accounting Invariants
BEGIN;

-- 1. Account archive & Schedule III head columns
ALTER TABLE "account"
  ADD COLUMN IF NOT EXISTS "is_archived" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "schedule_iii_head" text;

CREATE INDEX IF NOT EXISTS "account_company_archived_idx"
  ON "account" ("company_id", "is_archived");

-- 2. Backfill standard Schedule III / Indian business statutory ledgers for existing companies
INSERT INTO "account" ("company_id", "account_group_id", "name", "code", "opening_balance", "opening_balance_type", "is_system", "is_party", "schedule_iii_head")
SELECT c.id, g.id, v.name, v.code, '0.00', v.ob_type, v.is_sys, false, v.sch_head
FROM "company" c
JOIN (VALUES
  ('duties_taxes', 'PF Payable', 'PF_PAY', 'Cr', true, 'Other Current Liabilities — Statutory Dues'),
  ('duties_taxes', 'ESIC Payable', 'ESIC_PAY', 'Cr', true, 'Other Current Liabilities — Statutory Dues'),
  ('duties_taxes', 'Professional Tax Payable', 'PT_PAY', 'Cr', true, 'Other Current Liabilities — Statutory Dues'),
  ('loans_advances_asset', 'Advance Tax', 'ADV_TAX', 'Dr', true, 'Short-term Loans and Advances — Income Tax'),
  ('duties_taxes', 'GST Electronic Cash Ledger', 'GST_ECL', 'Dr', true, 'Other Current Assets — GST Cash Balance'),
  ('indirect_expenses', 'Depreciation', 'DEPR_EXP', 'Dr', false, 'Depreciation and Amortisation Expense'),
  ('fixed_assets', 'Accumulated Depreciation', 'ACC_DEPR', 'Cr', false, 'Property, Plant and Equipment (Contra)'),
  ('reserves_surplus', 'Retained Earnings', 'RETAINED', 'Cr', true, 'Reserves and Surplus'),
  ('cash_in_hand', 'Petty Cash', 'PETTY_CASH', 'Dr', false, 'Cash and Cash Equivalents')
) AS v(grp_key, name, code, ob_type, is_sys, sch_head) ON true
JOIN "account_group" g ON g.company_id = c.id AND g.reserved_key = v.grp_key
WHERE NOT EXISTS (
  SELECT 1 FROM "account" a
  WHERE a.company_id = c.id AND LOWER(a.name) = LOWER(v.name)
);

-- 3. Postgres Invariant Trigger: Every posted active voucher MUST have balanced non-zero lines (Dr === Cr)
CREATE OR REPLACE FUNCTION fn_enforce_posted_voucher_balanced()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_id uuid;
  v_status text;
  v_cancelled boolean;
  v_dr numeric(18, 2);
  v_cr numeric(18, 2);
  v_cnt integer;
BEGIN
  v_id := COALESCE(NEW.voucher_id, OLD.voucher_id);
  IF v_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT status, is_cancelled INTO v_status, v_cancelled
  FROM voucher
  WHERE id = v_id;

  IF NOT FOUND OR v_status <> 'posted' OR COALESCE(v_cancelled, false) THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*)
    INTO v_dr, v_cr, v_cnt
  FROM voucher_line
  WHERE voucher_id = v_id;

  IF v_cnt = 0 OR v_dr <= 0 OR v_dr <> v_cr THEN
    RAISE EXCEPTION 'DB Invariant Violation: posted voucher % must be balanced (Dr % <> Cr %, lines %).', v_id, v_dr, v_cr, v_cnt;
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION fn_enforce_posted_voucher_header_balanced()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_dr numeric(18, 2);
  v_cr numeric(18, 2);
  v_cnt integer;
BEGIN
  IF NEW.status <> 'posted' OR COALESCE(NEW.is_cancelled, false) THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(SUM(debit), 0), COALESCE(SUM(credit), 0), COUNT(*)
    INTO v_dr, v_cr, v_cnt
  FROM voucher_line
  WHERE voucher_id = NEW.id;

  IF v_cnt = 0 OR v_dr <= 0 OR v_dr <> v_cr THEN
    RAISE EXCEPTION 'DB Invariant Violation: posted voucher % (%) must be balanced (Dr % <> Cr %, lines %).', NEW.voucher_number, NEW.id, v_dr, v_cr, v_cnt;
  END IF;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_posted_voucher_balanced_line ON voucher_line;
CREATE CONSTRAINT TRIGGER trg_enforce_posted_voucher_balanced_line
  AFTER INSERT OR UPDATE OR DELETE ON voucher_line
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION fn_enforce_posted_voucher_balanced();

DROP TRIGGER IF EXISTS trg_enforce_posted_voucher_balanced_hdr ON voucher;
CREATE CONSTRAINT TRIGGER trg_enforce_posted_voucher_balanced_hdr
  AFTER INSERT OR UPDATE OF status, is_cancelled ON voucher
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION fn_enforce_posted_voucher_header_balanced();

-- 4. Postgres Invariant Trigger: Enforce Period Lock on posting
CREATE OR REPLACE FUNCTION fn_enforce_period_lock()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_locked date;
BEGIN
  IF NEW.status = 'posted' AND (TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND OLD.status <> 'posted')) THEN
    SELECT MAX(locked_upto_date) INTO v_locked
    FROM period_lock
    WHERE company_id = NEW.company_id;

    IF v_locked IS NOT NULL AND NEW.date <= v_locked THEN
      RAISE EXCEPTION 'Books are locked up to %. Cannot post voucher % dated %.', v_locked, NEW.voucher_number, NEW.date;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_period_lock ON voucher;
CREATE TRIGGER trg_enforce_period_lock
  BEFORE INSERT OR UPDATE ON voucher
  FOR EACH ROW
  EXECUTE FUNCTION fn_enforce_period_lock();

-- 5. Postgres Invariant Trigger: Protect system ledgers from deletion, rename, or archival
CREATE OR REPLACE FUNCTION fn_protect_system_ledger()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.is_system THEN
      IF EXISTS (SELECT 1 FROM company WHERE id = OLD.company_id) THEN
        RAISE EXCEPTION 'Protected system ledger "%" cannot be deleted.', OLD.name;
      END IF;
    END IF;
    RETURN OLD;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.is_system THEN
    IF NEW.name IS DISTINCT FROM OLD.name THEN
      RAISE EXCEPTION 'Protected system ledger "%" cannot be renamed.', OLD.name;
    END IF;
    IF NEW.is_system = false OR COALESCE(NEW.is_archived, false) = true THEN
      RAISE EXCEPTION 'Protected system ledger "%" cannot be unprotected or archived.', OLD.name;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_system_ledger ON account;
CREATE TRIGGER trg_protect_system_ledger
  BEFORE UPDATE OR DELETE ON account
  FOR EACH ROW
  EXECUTE FUNCTION fn_protect_system_ledger();

COMMIT;
