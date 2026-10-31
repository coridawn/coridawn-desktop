-- Lane E fix: cess needs its own ledgers. The seed has had Output/Input CGST,
-- SGST and IGST since Wave 0 but never a cess pair, so a rate with cess > 0
-- posted without its cess line. New companies get the pair from the seed; this
-- backfills companies that already exist.

BEGIN;

INSERT INTO "account" (
  "company_id", "account_group_id", "name", "code", "is_system", "is_party",
  "opening_balance", "opening_balance_type"
)
SELECT c."id", g."id", 'Input Cess', 'CESS_IN', true, false, 0, 'Dr'
FROM "company" c
JOIN "account_group" g
  ON g."company_id" = c."id" AND g."reserved_key" = 'duties_taxes'
WHERE NOT EXISTS (
  SELECT 1 FROM "account" a WHERE a."company_id" = c."id" AND a."name" = 'Input Cess'
);

INSERT INTO "account" (
  "company_id", "account_group_id", "name", "code", "is_system", "is_party",
  "opening_balance", "opening_balance_type"
)
SELECT c."id", g."id", 'Output Cess', 'CESS_OUT', true, false, 0, 'Cr'
FROM "company" c
JOIN "account_group" g
  ON g."company_id" = c."id" AND g."reserved_key" = 'duties_taxes'
WHERE NOT EXISTS (
  SELECT 1 FROM "account" a WHERE a."company_id" = c."id" AND a."name" = 'Output Cess'
);

INSERT INTO "account_balance" (
  "company_id", "account_id", "debit_total", "credit_total", "net_balance",
  "net_balance_type"
)
SELECT a."company_id", a."id", 0, 0, 0,
       CASE WHEN a."name" = 'Input Cess' THEN 'Dr' ELSE 'Cr' END
FROM "account" a
WHERE a."name" IN ('Input Cess', 'Output Cess')
  AND NOT EXISTS (
    SELECT 1 FROM "account_balance" b
    WHERE b."company_id" = a."company_id" AND b."account_id" = a."id"
  );

COMMIT;
