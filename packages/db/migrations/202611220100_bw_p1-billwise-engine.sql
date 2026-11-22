-- Phase 1: Bill-wise sub-ledger engine tables, constraints, RLS, and historical backfill

CREATE TABLE IF NOT EXISTS bill_references (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  ledger_id uuid NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  ref_no text NOT NULL,
  ref_date date NOT NULL,
  due_date date,
  credit_days integer,
  natural_side text NOT NULL DEFAULT 'Dr' CHECK (natural_side IN ('Dr', 'Cr')),
  original_amount_paise bigint NOT NULL CHECK (original_amount_paise >= 0),
  kind text NOT NULL DEFAULT 'new' CHECK (kind IN ('new', 'opening', 'advance')),
  source_voucher_id uuid REFERENCES voucher(id) ON DELETE SET NULL,
  source_voucher_line_id uuid REFERENCES voucher_line(id) ON DELETE SET NULL,
  source_opening_bill_id uuid,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'cancelled')),
  currency_code text,
  notes text,
  created_at timestamp NOT NULL DEFAULT now(),
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_bill_references_company_ledger_ref_active
  ON bill_references (company_id, ledger_id, ref_no)
  WHERE status <> 'cancelled';

CREATE INDEX IF NOT EXISTS idx_bill_references_company_ledger_status_due
  ON bill_references (company_id, ledger_id, status, due_date);

CREATE INDEX IF NOT EXISTS idx_bill_references_source_voucher
  ON bill_references (company_id, source_voucher_id);

CREATE TABLE IF NOT EXISTS bill_instalments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  bill_ref_id uuid NOT NULL REFERENCES bill_references(id) ON DELETE CASCADE,
  instalment_no integer NOT NULL,
  due_date date NOT NULL,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bill_instalments_bill_ref
  ON bill_instalments (bill_ref_id, instalment_no);

CREATE TABLE IF NOT EXISTS bill_settings (
  company_id uuid PRIMARY KEY REFERENCES company(id) ON DELETE CASCADE,
  default_credit_days integer NOT NULL DEFAULT 30,
  strict_mode boolean NOT NULL DEFAULT false,
  overpayment_routing text NOT NULL DEFAULT 'advance' CHECK (overpayment_routing IN ('advance', 'on_account')),
  auto_allocate_oldest_first boolean NOT NULL DEFAULT true,
  write_off_tolerance_paise bigint NOT NULL DEFAULT 100,
  write_off_account_id uuid,
  credit_control_mode text NOT NULL DEFAULT 'warn' CHECK (credit_control_mode IN ('off', 'warn', 'block')),
  msme_checks_enabled boolean NOT NULL DEFAULT true,
  msme_max_days_written integer NOT NULL DEFAULT 45,
  msme_max_days_no_agreement integer NOT NULL DEFAULT 15,
  reminder_enabled boolean NOT NULL DEFAULT false,
  reminder_days_before_due integer NOT NULL DEFAULT 3,
  updated_at timestamp NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bill_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES company(id) ON DELETE CASCADE,
  bill_ref_id uuid,
  voucher_id uuid,
  action text NOT NULL,
  actor_user_id text NOT NULL,
  details_json text NOT NULL DEFAULT '{}',
  created_at timestamp NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bill_audit_log_company_ref
  ON bill_audit_log (company_id, bill_ref_id, created_at);

ALTER TABLE bill_allocation
  ADD COLUMN IF NOT EXISTS bill_ref_id uuid,
  ADD COLUMN IF NOT EXISTS side text,
  ADD COLUMN IF NOT EXISTS alloc_date date,
  ADD COLUMN IF NOT EXISTS amount_paise bigint,
  ADD COLUMN IF NOT EXISTS created_by text,
  ADD COLUMN IF NOT EXISTS notes text;

-- Backfill bill_allocation.amount_paise, side, alloc_date for existing rows
UPDATE bill_allocation ba
SET
  amount_paise = COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint),
  alloc_date = COALESCE(ba.alloc_date, src.v_date),
  side = COALESCE(ba.side, src.computed_side)
FROM (
  SELECT
    ba2.id,
    v2.date AS v_date,
    CASE
      WHEN vl2.debit > 0 THEN 'Dr'
      WHEN vl2.credit > 0 THEN 'Cr'
      WHEN v2.voucher_type IN ('sales', 'debit_note', 'payment') THEN 'Dr'
      ELSE 'Cr'
    END AS computed_side
  FROM bill_allocation ba2
  JOIN voucher v2 ON v2.id = ba2.voucher_id
  LEFT JOIN voucher_line vl2 ON vl2.id = ba2.voucher_line_id
) src
WHERE ba.id = src.id
  AND (ba.amount_paise IS NULL OR ba.alloc_date IS NULL OR ba.side IS NULL);

-- Backfill bill_references from account_opening_bill
INSERT INTO bill_references (
  company_id, ledger_id, ref_no, ref_date, due_date, credit_days,
  natural_side, original_amount_paise, kind, source_opening_bill_id, status
)
SELECT
  aob.company_id,
  aob.account_id,
  aob.bill_name,
  COALESCE(NULLIF(c.books_begin_date, '')::date, CURRENT_DATE),
  aob.due_date,
  aob.credit_period_days,
  CASE WHEN aob.balance_type = 'Cr' THEN 'Cr' ELSE 'Dr' END,
  ROUND(aob.amount * 100)::bigint,
  'opening',
  aob.id,
  'open'
FROM account_opening_bill aob
JOIN company c ON c.id = aob.company_id
WHERE NOT EXISTS (
  SELECT 1 FROM bill_references br
  WHERE br.company_id = aob.company_id
    AND br.ledger_id = aob.account_id
    AND br.ref_no = aob.bill_name
    AND br.status <> 'cancelled'
)
ON CONFLICT DO NOTHING;

-- Backfill bill_references from posted voucher bill_allocations (new_ref / advance)
INSERT INTO bill_references (
  company_id, ledger_id, ref_no, ref_date, due_date, credit_days,
  natural_side, original_amount_paise, kind,
  source_voucher_id, source_voucher_line_id, status
)
SELECT
  ba.company_id,
  ba.account_id,
  ba.bill_name,
  v.date,
  ba.due_date,
  ba.credit_days,
  COALESCE(ba.side, 'Dr'),
  COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint),
  CASE WHEN ba.bill_type = 'advance' THEN 'advance' ELSE 'new' END,
  ba.voucher_id,
  ba.voucher_line_id,
  CASE WHEN v.status = 'reversed' OR v.is_cancelled THEN 'cancelled' ELSE 'open' END
FROM bill_allocation ba
JOIN voucher v ON v.id = ba.voucher_id
WHERE ba.account_id IS NOT NULL
  AND ba.bill_type IN ('new_ref', 'advance')
  AND v.status IN ('posted', 'amended')
  AND NOT v.is_cancelled
  AND NOT EXISTS (
    SELECT 1 FROM bill_references br
    WHERE br.company_id = ba.company_id
      AND br.ledger_id = ba.account_id
      AND br.ref_no = ba.bill_name
      AND br.status <> 'cancelled'
  )
ON CONFLICT DO NOTHING;

-- Link bill_allocation.bill_ref_id to matching bill_references
UPDATE bill_allocation ba
SET bill_ref_id = br.id
FROM bill_references br
WHERE ba.bill_ref_id IS NULL
  AND ba.company_id = br.company_id
  AND ba.account_id = br.ledger_id
  AND ba.bill_name = br.ref_no
  AND br.status <> 'cancelled';

-- Recompute open/closed status for backfilled bill_references
WITH settled AS (
  SELECT
    ba.bill_ref_id,
    SUM(
      CASE
        WHEN ba.bill_type = 'against_ref' THEN COALESCE(ba.amount_paise, ROUND(ba.amount * 100)::bigint)
        ELSE 0
      END
    ) AS settled_paise
  FROM bill_allocation ba
  JOIN voucher v ON v.id = ba.voucher_id
  WHERE ba.bill_ref_id IS NOT NULL
    AND v.status = 'posted'
    AND NOT v.is_cancelled
  GROUP BY ba.bill_ref_id
)
UPDATE bill_references br
SET status = CASE
  WHEN br.original_amount_paise - COALESCE(s.settled_paise, 0) <= 0 THEN 'closed'
  ELSE 'open'
END
FROM settled s
WHERE br.id = s.bill_ref_id
  AND br.status <> 'cancelled';

-- RLS & app role permissions
DO $$
DECLARE
  tbl text;
  app_role text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['bill_references', 'bill_instalments', 'bill_settings', 'bill_audit_log']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies WHERE tablename = tbl AND policyname = tbl || '_tenant_isolation'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON %I USING (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid) WITH CHECK (company_id = NULLIF(current_setting(''app.company_id'', true), '''')::uuid)',
        tbl || '_tenant_isolation',
        tbl
      );
    END IF;
  END LOOP;

  FOREACH app_role IN ARRAY ARRAY['app', 'indisoftpro_app']
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = app_role) THEN
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE bill_references, bill_instalments, bill_settings, bill_audit_log TO %I', app_role);
    END IF;
  END LOOP;
END $$;
