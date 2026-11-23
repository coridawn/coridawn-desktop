-- Wave 1A: Partial payment tracking on voucher_payment_link & SECURITY DEFINER lookup RPC for FORCE RLS public routes.
BEGIN;

ALTER TABLE "voucher_payment_link"
  ADD COLUMN IF NOT EXISTS "paid_amount" numeric(18, 2) NOT NULL DEFAULT 0.00;

UPDATE "voucher_payment_link"
SET "paid_amount" = "amount"
WHERE "status" = 'paid'
  AND "paid_amount" = 0;

DO $$
DECLARE
  v_conname text;
BEGIN
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    WHERE t.relname = 'voucher_payment_link'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE "voucher_payment_link" DROP CONSTRAINT %I', v_conname);
  END LOOP;
END $$;

ALTER TABLE "voucher_payment_link"
  ADD CONSTRAINT "voucher_payment_link_status_check"
  CHECK ("status" IN ('active', 'partially_paid', 'paid', 'expired', 'cancelled'));

CREATE OR REPLACE FUNCTION resolve_payment_link_by_token(p_token text)
RETURNS TABLE (
  id uuid,
  company_id uuid,
  voucher_id uuid,
  voucher_number text,
  party_account_id uuid,
  external_link_id text,
  payment_url text,
  amount numeric(18, 2),
  paid_amount numeric(18, 2),
  status text,
  allow_upi boolean,
  allow_cards boolean,
  allow_netbanking boolean,
  paid_at timestamp,
  created_by text,
  company_name text,
  company_gstin text,
  company_logo text,
  company_upi_id text,
  voucher_total_amount numeric(18, 2)
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    l.id,
    l.company_id,
    COALESCE(
      l.voucher_id,
      (
        SELECT v_lookup.id
        FROM voucher v_lookup
        WHERE v_lookup.company_id = l.company_id
          AND v_lookup.voucher_number = l.voucher_number
          AND v_lookup.is_cancelled = false
        LIMIT 1
      )
    ) AS voucher_id,
    l.voucher_number,
    l.party_account_id,
    l.external_link_id,
    l.payment_url,
    l.amount,
    l.paid_amount,
    l.status,
    l.allow_upi,
    l.allow_cards,
    l.allow_netbanking,
    l.paid_at,
    l.created_by,
    c.legal_name AS company_name,
    c.gstin AS company_gstin,
    c.logo_url AS company_logo,
    c.upi_id AS company_upi_id,
    v.total_amount AS voucher_total_amount
  FROM voucher_payment_link l
  JOIN company c ON c.id = l.company_id
  LEFT JOIN voucher v ON v.id = COALESCE(
    l.voucher_id,
    (
      SELECT v_lookup.id
      FROM voucher v_lookup
      WHERE v_lookup.company_id = l.company_id
        AND v_lookup.voucher_number = l.voucher_number
        AND v_lookup.is_cancelled = false
      LIMIT 1
    )
  )
  WHERE l.external_link_id = p_token
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION resolve_payment_link_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION resolve_payment_link_by_token(text) TO "app";

COMMIT;
