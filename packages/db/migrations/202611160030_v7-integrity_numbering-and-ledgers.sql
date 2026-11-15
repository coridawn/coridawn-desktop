-- v7 Launch-Readiness Integrity Migration (additive, idempotent)
-- 1. Ensure standard Discount/Return/Round-Off ledgers exist for every company.
INSERT INTO "account" ("company_id", "account_group_id", "name", "code", "opening_balance", "opening_balance_type", "is_system", "is_party")
SELECT c.id, g.id, l.name, l.code, '0.00', l.normal_balance, l.is_system, false
FROM "company" c
CROSS JOIN (VALUES
  ('sales_accounts', 'Sales Account', 'SALE01', 'Cr', true),
  ('sales_accounts', 'Sales Return', 'SALE_RET', 'Dr', true),
  ('purchase_accounts', 'Purchase Account', 'PUR01', 'Dr', true),
  ('purchase_accounts', 'Purchase Return', 'PUR_RET', 'Cr', true),
  ('indirect_expenses', 'Discount Allowed', 'DISC_ALLOW', 'Dr', false),
  ('indirect_incomes', 'Discount Received', 'DISC_REC', 'Cr', false),
  ('indirect_expenses', 'Round Off', 'ROUND_OFF', 'Dr', true)
) AS l(group_key, name, code, normal_balance, is_system)
JOIN "account_group" g ON g.company_id = c.id AND g.reserved_key = l.group_key
WHERE NOT EXISTS (
  SELECT 1 FROM "account" a
  WHERE a.company_id = c.id AND LOWER(a.name) = LOWER(l.name)
);

-- 2. Normalize existing unposted drafts so they never hold a posted series number.
UPDATE "voucher"
SET "voucher_number" = 'DRAFT',
    "updated_at" = NOW()
WHERE "status" = 'draft'
  AND "voucher_number" IS DISTINCT FROM 'DRAFT';

-- 3. Deduplicate any existing colliding posted voucher numbers per (company, voucher_type)
-- before installing the partial unique index. Keeps earliest row intact; renumbers later duplicates.
DO $$
DECLARE
  rec RECORD;
  next_seq integer;
  fy_prefix text;
  candidate text;
BEGIN
  FOR rec IN
    SELECT id, company_id, voucher_type, date,
           ROW_NUMBER() OVER (
             PARTITION BY company_id, voucher_type, voucher_number
             ORDER BY created_at ASC, id ASC
           ) AS rn
    FROM voucher
    WHERE status = 'posted' AND is_cancelled = false
  LOOP
    IF rec.rn > 1 THEN
      SELECT COALESCE(MAX(
        CASE
          WHEN voucher_number ~ '[0-9]+$' THEN SUBSTRING(voucher_number FROM '([0-9]+)$')::integer
          ELSE 0
        END
      ), 0) + 1
      INTO next_seq
      FROM voucher
      WHERE company_id = rec.company_id
        AND voucher_type = rec.voucher_type
        AND status = 'posted'
        AND is_cancelled = false;

      fy_prefix := CASE rec.voucher_type
        WHEN 'sales' THEN 'INV/'
        WHEN 'purchase' THEN 'PUR/'
        WHEN 'receipt' THEN 'RCV/'
        WHEN 'payment' THEN 'PAY/'
        WHEN 'contra' THEN 'CTR/'
        WHEN 'journal' THEN 'JNL/'
        WHEN 'credit_note' THEN 'CN/'
        WHEN 'debit_note' THEN 'DN/'
        ELSE UPPER(LEFT(rec.voucher_type, 3)) || '/'
      END;

      LOOP
        candidate := fy_prefix || LPAD(next_seq::text, 4, '0');
        EXIT WHEN NOT EXISTS (
          SELECT 1 FROM voucher v2
          WHERE v2.company_id = rec.company_id
            AND v2.voucher_type = rec.voucher_type
            AND v2.voucher_number = candidate
            AND v2.status = 'posted'
            AND v2.is_cancelled = false
        );
        next_seq := next_seq + 1;
      END LOOP;

      UPDATE voucher
      SET voucher_number = candidate,
          updated_at = NOW()
      WHERE id = rec.id;
    END IF;
  END LOOP;
END $$;

-- 4. Guarantee zero duplicate posted voucher numbers per (company, voucher_type).
CREATE UNIQUE INDEX IF NOT EXISTS "uq_voucher_company_type_number_posted"
  ON "voucher" ("company_id", "voucher_type", "voucher_number")
  WHERE "status" = 'posted' AND "is_cancelled" = false;
