import Decimal from "decimal.js";
import { sql } from "drizzle-orm";
import { createDb, createSql } from "../packages/db/src/index";

const APPLY = process.argv.includes("--apply");

interface CompanyRow {
  id: string;
  legal_name: string;
  business_type: string | null;
}

interface CapitalLedgerRow {
  id: string;
  name: string;
  code: string;
  reserved_key: string | null;
  is_system: boolean;
  opening_balance: string;
  opening_balance_type: string;
  closing_balance: string;
  closing_balance_type: string;
  line_count: number;
  created_at: string;
}

export interface CapitalMergePlan {
  companyId: string;
  companyName: string;
  survivorId: string;
  survivorName: string;
  duplicateIds: string[];
  movedVoucherLines: number;
  movedBillReferences: number;
  mergedClosingBalance: string;
}

function signedDecimal(
  amount: string | null | undefined,
  type: string | null | undefined,
): Decimal {
  const val = new Decimal(amount ?? "0");
  const normalized = (type ?? "credit").trim().toLowerCase();
  return normalized === "debit" || normalized === "dr" ? val.neg() : val;
}

function fromSignedDecimal(signed: Decimal): {
  balance: string;
  balanceType: "debit" | "credit";
} {
  if (signed.lt(0)) {
    return { balance: signed.abs().toFixed(2), balanceType: "debit" };
  }
  return { balance: signed.toFixed(2), balanceType: "credit" };
}

export async function planAndMergeDuplicateCapitalLedgers(options: {
  apply: boolean;
}): Promise<{
  scannedCompanies: number;
  companiesWithDuplicates: number;
  plans: CapitalMergePlan[];
}> {
  const client = createSql();
  const db = createDb();

  const companies = (await client`
    SELECT id::text AS id, legal_name, business_type
    FROM company
    ORDER BY created_at ASC
  `) as CompanyRow[];

  const plans: CapitalMergePlan[] = [];

  for (const company of companies) {
    const biz = (company.business_type ?? "proprietorship").toLowerCase();
    if (biz !== "proprietorship" && biz !== "sole_proprietorship") {
      continue;
    }

    const result = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT set_config('app.company_id', ${company.id}, true)`,
      );
      const candidates = (await tx.execute<CapitalLedgerRow>(sql`
        SELECT
          a.id::text AS id,
          a.name,
          COALESCE(a.code, '') AS code,
          ag.reserved_key AS reserved_key,
          a.is_system,
          COALESCE(a.opening_balance, 0)::text AS opening_balance,
          COALESCE(a.opening_balance_type, 'credit') AS opening_balance_type,
          COALESCE(ab.net_balance, a.opening_balance, 0)::text AS closing_balance,
          COALESCE(ab.net_balance_type, a.opening_balance_type, 'credit') AS closing_balance_type,
          (
            SELECT COUNT(*)::int
            FROM voucher_line vl
            WHERE vl.company_id = a.company_id AND vl.account_id = a.id
          ) AS line_count,
          a.created_at::text AS created_at
        FROM account a
        LEFT JOIN account_group ag
          ON ag.id = a.account_group_id AND ag.company_id = a.company_id
        LEFT JOIN account_balance ab
          ON ab.account_id = a.id AND ab.company_id = a.company_id
        WHERE a.company_id = ${company.id}::uuid
          AND COALESCE(a.is_system, false) = false
          AND LOWER(BTRIM(a.name)) NOT IN (
            'stock opening',
            'drawings',
            'opening balance equity',
            'opening balance offset',
            'retained earnings'
          )
          AND (
            ag.reserved_key = 'capital_account'
            OR a.code = 'OWNER_CAP'
            OR LOWER(BTRIM(a.name)) IN (
              'owner / proprietor',
              'capital account',
              'proprietor capital',
              'proprietors capital'
            )
          )
        ORDER BY
          (CASE WHEN a.code = 'OWNER_CAP' THEN 0 ELSE 1 END),
          line_count DESC,
          (CASE WHEN ag.reserved_key = 'capital_account' THEN 0 ELSE 1 END),
          a.created_at ASC
      `)) as CapitalLedgerRow[];

      if (candidates.length <= 1) return null;

      const survivor = candidates[0]!;
      const duplicates = candidates.slice(1);
      const duplicateIds = duplicates.map((d) => d.id);

      let combinedOpening = signedDecimal(
        survivor.opening_balance,
        survivor.opening_balance_type,
      );
      let combinedClosing = signedDecimal(
        survivor.closing_balance,
        survivor.closing_balance_type,
      );
      let movedVoucherLines = 0;

      for (const dup of duplicates) {
        combinedOpening = combinedOpening.plus(
          signedDecimal(dup.opening_balance, dup.opening_balance_type),
        );
        combinedClosing = combinedClosing.plus(
          signedDecimal(dup.closing_balance, dup.closing_balance_type),
        );
        movedVoucherLines += Number(dup.line_count ?? 0);
      }

      const nextOpening = fromSignedDecimal(combinedOpening);
      const nextClosing = fromSignedDecimal(combinedClosing);

      if (options.apply) {
        for (const dupId of duplicateIds) {
          await tx.execute(sql`
            UPDATE voucher_line
            SET account_id = ${survivor.id}::uuid
            WHERE company_id = ${company.id}::uuid
              AND account_id = ${dupId}::uuid
          `);

          await tx.execute(sql`
            DELETE FROM account_balance
            WHERE company_id = ${company.id}::uuid
              AND account_id = ${dupId}::uuid
          `);

          await tx.execute(sql`
            DELETE FROM account
            WHERE company_id = ${company.id}::uuid
              AND id = ${dupId}::uuid
          `);
        }

        await tx.execute(sql`
          UPDATE account
          SET code = CASE WHEN COALESCE(code, '') = '' THEN 'OWNER_CAP' ELSE code END,
              opening_balance = ${nextOpening.balance}::numeric,
              opening_balance_type = ${nextOpening.balanceType},
              updated_at = NOW()
          WHERE company_id = ${company.id}::uuid
            AND id = ${survivor.id}::uuid
        `);

        await tx.execute(sql`
          UPDATE account_balance
          SET net_balance = ${nextClosing.balance}::numeric,
              net_balance_type = ${nextClosing.balanceType},
              updated_at = NOW()
          WHERE company_id = ${company.id}::uuid
            AND account_id = ${survivor.id}::uuid
        `);
      }

      return {
        companyId: company.id,
        companyName: company.legal_name,
        survivorId: survivor.id,
        survivorName: survivor.name,
        duplicateIds,
        movedVoucherLines,
        movedBillReferences: 0,
        mergedClosingBalance: `${nextClosing.balance} (${nextClosing.balanceType})`,
      } satisfies CapitalMergePlan;
    });

    if (result) {
      plans.push(result);
    }
  }

  return {
    scannedCompanies: companies.length,
    companiesWithDuplicates: plans.length,
    plans,
  };
}

if (
  import.meta.url === `file://${process.argv[1]}` ||
  process.argv[1]?.endsWith("merge-duplicate-capital-ledgers.ts")
) {
  const summary = await planAndMergeDuplicateCapitalLedgers({ apply: APPLY });
  console.log(
    JSON.stringify(
      {
        mode: APPLY ? "apply" : "dry-run",
        ...summary,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}
