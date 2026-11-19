import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { databaseUrl } from "../../../scripts/env.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(here, "../../..");
const url = databaseUrl();
const isQa = process.env.QA_MODE === "1";
const targetLabel =
  isQa || url.includes("hisab_qa") ? "QA (hisab_qa)" : "DEV (indisoftpro_test)";
const sql = postgres(url, { max: 1, onnotice: () => {} });

const repaired = [];

async function run() {
  // 1. Draft vouchers must never hold a posted series number
  const fixedDrafts = await sql`
    UPDATE voucher
    SET voucher_number = 'DRAFT',
        updated_at = NOW()
    WHERE status = 'draft'
      AND voucher_number IS DISTINCT FROM 'DRAFT'
    RETURNING id::text AS id, company_id::text AS company_id, voucher_number
  `;
  for (const row of fixedDrafts) {
    repaired.push({
      category: "draft_number_reset",
      companyId: row.company_id,
      voucherId: row.id,
      detail: `Reset unposted draft voucher_number to 'DRAFT'`,
    });
  }

  // 2. Posted sales lines erroneously credited to "Discount Received" (S-02)
  const badSalesLines = await sql`
    SELECT vl.id::text AS line_id,
           v.id::text AS voucher_id,
           v.voucher_number,
           v.company_id::text AS company_id,
           vl.credit::text AS credit,
           (
             SELECT a2.id::text
             FROM account a2
             JOIN account_group g2 ON g2.id = a2.account_group_id
             WHERE a2.company_id = v.company_id
               AND a2.is_party = false
               AND g2.reserved_key = 'sales_accounts'
             ORDER BY CASE WHEN LOWER(a2.name) IN ('sales account', 'sales') THEN 0 ELSE 1 END, a2.name
             LIMIT 1
           ) AS sales_account_id,
           (
             SELECT a2.name
             FROM account a2
             JOIN account_group g2 ON g2.id = a2.account_group_id
             WHERE a2.company_id = v.company_id
               AND a2.is_party = false
               AND g2.reserved_key = 'sales_accounts'
             ORDER BY CASE WHEN LOWER(a2.name) IN ('sales account', 'sales') THEN 0 ELSE 1 END, a2.name
             LIMIT 1
           ) AS sales_account_name
    FROM voucher_line vl
    JOIN voucher v ON v.id = vl.voucher_id
    JOIN account a ON a.id = vl.account_id
    WHERE v.voucher_type = 'sales'
      AND LOWER(a.name) = 'discount received'
      AND vl.credit::numeric > 0
      AND NOT EXISTS (
        SELECT 1
        FROM voucher_line vl2
        JOIN account a2 ON a2.id = vl2.account_id
        JOIN account_group g2 ON g2.id = a2.account_group_id
        WHERE vl2.voucher_id = v.id
          AND g2.reserved_key = 'sales_accounts'
          AND vl2.credit::numeric > 0
      )
  `;

  const affectedCompanyIds = new Set();
  for (const row of badSalesLines) {
    if (!row.sales_account_id) continue;
    await sql`
      UPDATE voucher_line
      SET account_id = ${row.sales_account_id}::uuid,
          ledger_name = ${row.sales_account_name ?? "Sales Account"}
      WHERE id = ${row.line_id}::uuid
    `;
    affectedCompanyIds.add(row.company_id);
    repaired.push({
      category: "s02_sales_wrong_ledger",
      companyId: row.company_id,
      voucherId: row.voucher_id,
      detail: `Reassigned ${row.voucher_number} credit line (${row.credit}) from 'Discount Received' to '${row.sales_account_name ?? "Sales Account"}'`,
    });
  }

  // 3. Posted purchase lines erroneously debited to "Bank Charges" when no purchase_accounts line exists
  const badPurchaseLines = await sql`
    SELECT vl.id::text AS line_id,
           v.id::text AS voucher_id,
           v.voucher_number,
           v.company_id::text AS company_id,
           vl.debit::text AS debit,
           (
             SELECT a2.id::text
             FROM account a2
             JOIN account_group g2 ON g2.id = a2.account_group_id
             WHERE a2.company_id = v.company_id
               AND a2.is_party = false
               AND g2.reserved_key = 'purchase_accounts'
             ORDER BY CASE WHEN LOWER(a2.name) IN ('purchase account', 'purchases', 'purchase') THEN 0 ELSE 1 END, a2.name
             LIMIT 1
           ) AS purchase_account_id,
           (
             SELECT a2.name
             FROM account a2
             JOIN account_group g2 ON g2.id = a2.account_group_id
             WHERE a2.company_id = v.company_id
               AND a2.is_party = false
               AND g2.reserved_key = 'purchase_accounts'
             ORDER BY CASE WHEN LOWER(a2.name) IN ('purchase account', 'purchases', 'purchase') THEN 0 ELSE 1 END, a2.name
             LIMIT 1
           ) AS purchase_account_name
    FROM voucher_line vl
    JOIN voucher v ON v.id = vl.voucher_id
    JOIN account a ON a.id = vl.account_id
    WHERE v.voucher_type = 'purchase'
      AND LOWER(a.name) = 'bank charges'
      AND vl.debit::numeric > 0
      AND NOT EXISTS (
        SELECT 1
        FROM voucher_line vl2
        JOIN account a2 ON a2.id = vl2.account_id
        JOIN account_group g2 ON g2.id = a2.account_group_id
        WHERE vl2.voucher_id = v.id
          AND g2.reserved_key = 'purchase_accounts'
          AND vl2.debit::numeric > 0
      )
  `;

  for (const row of badPurchaseLines) {
    if (!row.purchase_account_id) continue;
    await sql`
      UPDATE voucher_line
      SET account_id = ${row.purchase_account_id}::uuid,
          ledger_name = ${row.purchase_account_name ?? "Purchase Account"}
      WHERE id = ${row.line_id}::uuid
    `;
    affectedCompanyIds.add(row.company_id);
    repaired.push({
      category: "s02_purchase_wrong_ledger",
      companyId: row.company_id,
      voucherId: row.voucher_id,
      detail: `Reassigned ${row.voucher_number} debit line (${row.debit}) from 'Bank Charges' to '${row.purchase_account_name ?? "Purchase Account"}'`,
    });
  }

  // 4. Backfill missing is_party flags on party lines (S-04 root cause)
  const fixedPartyFlags = await sql`
    UPDATE voucher_line vl
    SET is_party = true
    FROM account a
    WHERE a.id = vl.account_id
      AND a.is_party = true
      AND vl.is_party = false
    RETURNING vl.voucher_id::text AS id, vl.company_id::text AS company_id
  `;
  if (fixedPartyFlags.length > 0) {
    repaired.push({
      category: "s04_is_party_flag_backfill",
      companyId: fixedPartyFlags[0].company_id,
      detail: `Backfilled is_party = true on ${fixedPartyFlags.length} historical voucher_line row(s)`,
    });
  }

  // 5. Recompute account_balance projections in SQL using exact numeric(18,2) for affected companies
  for (const companyId of affectedCompanyIds) {
    const upserted = await sql`
      INSERT INTO account_balance (company_id, account_id, debit_total, credit_total, net_balance, net_balance_type, updated_at)
      SELECT
        a.company_id,
        a.id AS account_id,
        COALESCE(SUM(vl.debit), 0)::numeric(18,2) AS debit_total,
        COALESCE(SUM(vl.credit), 0)::numeric(18,2) AS credit_total,
        ABS(
          (COALESCE(SUM(vl.debit), 0) + CASE WHEN COALESCE(a.opening_balance_type, 'Dr') = 'Dr' THEN COALESCE(a.opening_balance, 0) ELSE 0 END)
          -
          (COALESCE(SUM(vl.credit), 0) + CASE WHEN COALESCE(a.opening_balance_type, 'Dr') = 'Cr' THEN COALESCE(a.opening_balance, 0) ELSE 0 END)
        )::numeric(18,2) AS net_balance,
        CASE WHEN
          (COALESCE(SUM(vl.debit), 0) + CASE WHEN COALESCE(a.opening_balance_type, 'Dr') = 'Dr' THEN COALESCE(a.opening_balance, 0) ELSE 0 END)
          >=
          (COALESCE(SUM(vl.credit), 0) + CASE WHEN COALESCE(a.opening_balance_type, 'Dr') = 'Cr' THEN COALESCE(a.opening_balance, 0) ELSE 0 END)
          THEN 'Dr' ELSE 'Cr'
        END AS net_balance_type,
        NOW()
      FROM account a
      LEFT JOIN (
        SELECT vl0.account_id, vl0.debit, vl0.credit
        FROM voucher_line vl0
        JOIN voucher v0 ON v0.id = vl0.voucher_id
        WHERE v0.company_id = ${companyId}::uuid
          AND v0.status = 'posted'
          AND v0.is_optional = false
          AND v0.is_post_dated = false
          AND v0.voucher_type != 'memorandum'
      ) vl ON vl.account_id = a.id
      WHERE a.company_id = ${companyId}::uuid
      GROUP BY a.company_id, a.id, a.opening_balance, a.opening_balance_type
      ON CONFLICT (company_id, account_id) DO UPDATE SET
        debit_total = EXCLUDED.debit_total,
        credit_total = EXCLUDED.credit_total,
        net_balance = EXCLUDED.net_balance,
        net_balance_type = EXCLUDED.net_balance_type,
        updated_at = NOW()
      RETURNING account_id
    `;
    repaired.push({
      category: "account_balance_rebuild",
      companyId,
      detail: `Rebuilt account_balance projections for ${upserted.length} account(s)`,
    });
  }

  console.log(
    `[repair-v7-data] ${targetLabel}: ${repaired.length} repair action(s)`,
  );
  const docPath = resolve(rootDir, "docs/v7/DATA-REPAIR.md");
  const section = [
    `## ${targetLabel} — ${new Date().toISOString()}`,
    repaired.length === 0
      ? "- No broken rows detected (clean)."
      : repaired
          .map(
            (r) =>
              `- **${r.category}** | company \`${r.companyId}\`${r.voucherId ? ` | voucher \`${r.voucherId}\`` : ""} — ${r.detail}`,
          )
          .join("\n"),
    "",
  ].join("\n");

  writeFileSync(docPath, section + "\n", { flag: "a" });
}

run()
  .catch((err) => {
    console.error("[repair-v7-data] FAILED:", err);
    process.exit(1);
  })
  .finally(() => sql.end());
