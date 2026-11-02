import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { createAndPostVoucher } from "@indisoftpro/kernel";
import { createReportQueries } from "../index";

const client = createSql();
const reports = createReportQueries();
const userId = "dashboard_summary_tester";

/** A fixed window, so the expected figures never move with the wall clock. */
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let companyId: string;
let otherCompanyId: string;

type Ids = Record<string, string>;
let a: Ids;

async function createCompany(legalName: string): Promise<string> {
  const rows = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${legalName}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  const id = rows[0]!.id;
  await withTenantTx(client, id, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId: id });
    await tx.execute(sql`
      INSERT INTO fiscal_year (company_id, name, start_date, end_date)
      VALUES (${id}::uuid, 'FY 2026-27', '2026-04-01', '2027-03-31')
    `);
  });
  return id;
}

async function seededAccount(name: string): Promise<string> {
  const rows = (await client`
    SELECT id FROM account WHERE company_id = ${companyId} AND name = ${name}
    LIMIT 1`) as { id: string }[];
  return rows[0]!.id;
}

async function newAccount(
  reservedKey: string,
  name: string,
  partyType?: "debtor" | "creditor",
): Promise<string> {
  const rows = (await client`
    WITH grp AS (
      SELECT id FROM account_group
      WHERE company_id = ${companyId} AND reserved_key = ${reservedKey}
    )
    INSERT INTO account (company_id, account_group_id, name, is_party, party_type)
    SELECT ${companyId}, grp.id, ${name}, ${partyType ? true : false}, ${partyType ?? null}
    FROM grp
    RETURNING id`) as { id: string }[];
  return rows[0]!.id;
}

/** Post through the kernel — the only module allowed to write accounting rows. */
async function post(input: Parameters<typeof createAndPostVoucher>[1]) {
  await withTenantTx(client, companyId, userId, (tx) =>
    createAndPostVoucher(tx, input),
  );
}

const scope = (id: string): ReportScope => ({ companyId: id, userId, period });

beforeAll(async () => {
  companyId = await createCompany("Dashboard Tie Out Traders");
  otherCompanyId = await createCompany("Dashboard Other Traders");

  a = {
    cash: await seededAccount("Cash"),
    sales: await seededAccount("Sales Account"),
    purchase: await seededAccount("Purchase Account"),
    acme: await newAccount("sundry_debtors", "Acme Corp", "debtor"),
    zenith: await newAccount(
      "sundry_creditors",
      "Zenith Suppliers",
      "creditor",
    ),
    rent: await newAccount("indirect_expenses", "Office Rent"),
  };

  // Credit sale of 10,000 on 10/04, part-settled in cash on 12/04.
  await post({
    companyId,
    userId,
    voucherType: "sales",
    date: "2026-04-10",
    narration: "Credit sale to Acme Corp",
    lines: [
      {
        accountId: a.acme!,
        debit: "10000.00",
        credit: "0.00",
        billAllocations: [
          {
            billType: "new_ref",
            billName: "S-1",
            amount: "10000.00",
            creditPeriodDays: 30,
          },
        ],
      },
      { accountId: a.sales!, debit: "0.00", credit: "10000.00" },
    ],
  });
  await post({
    companyId,
    userId,
    voucherType: "receipt",
    date: "2026-04-12",
    narration: "Part payment from Acme Corp",
    lines: [
      {
        accountId: a.acme!,
        debit: "0.00",
        credit: "4000.00",
        billAllocations: [
          { billType: "against_ref", billName: "S-1", amount: "4000.00" },
        ],
      },
      { accountId: a.cash!, debit: "4000.00", credit: "0.00" },
    ],
  });
  // Credit purchase of 3,000 on 15/04, unpaid at the period end.
  await post({
    companyId,
    userId,
    voucherType: "purchase",
    date: "2026-04-15",
    narration: "Credit purchase from Zenith Suppliers",
    lines: [
      { accountId: a.purchase!, debit: "3000.00", credit: "0.00" },
      {
        accountId: a.zenith!,
        debit: "0.00",
        credit: "3000.00",
        billAllocations: [
          {
            billType: "new_ref",
            billName: "P-1",
            amount: "3000.00",
            creditPeriodDays: 15,
          },
        ],
      },
    ],
  });
  // Rent paid in cash on 20/04.
  await post({
    companyId,
    userId,
    voucherType: "payment",
    date: "2026-04-20",
    narration: "Office rent for April",
    lines: [
      { accountId: a.rent!, debit: "1500.00", credit: "0.00" },
      { accountId: a.cash!, debit: "0.00", credit: "1500.00" },
    ],
  });
  // Outside the window: must not move any April figure.
  await post({
    companyId,
    userId,
    voucherType: "sales",
    date: "2026-05-05",
    narration: "May cash sale",
    lines: [
      { accountId: a.cash!, debit: "7000.00", credit: "0.00" },
      { accountId: a.sales!, debit: "0.00", credit: "7000.00" },
    ],
  });
});

afterAll(async () => {
  for (const id of [companyId, otherCompanyId]) {
    if (id) await client`DELETE FROM company WHERE id = ${id}`;
  }
});

describe("getDashboardSummary ties out to independent SQL", () => {
  it("reports the exact April figures", async () => {
    const summary = await reports.getDashboardSummary(scope(companyId));
    const kpi = (key: string) =>
      summary.kpis.find((k) => k.key === key)?.value ?? null;

    expect(summary.kpis.map((k) => k.key)).toEqual([
      "cash_and_bank",
      "receivables",
      "payables",
      "sales",
      "expenses",
      "profit",
    ]);

    // Hand-derived: 10,000 sold in April; the 7,000 May sale is excluded.
    expect(kpi("sales")).toBe("10000.00");
    // Acme was billed 10,000 and paid 4,000; Zenith is owed 3,000.
    expect(kpi("receivables")).toBe("6000.00");
    expect(kpi("payables")).toBe("3000.00");
    // Cash: 4,000 in, 1,500 out, no opening balance.
    expect(kpi("cash_and_bank")).toBe("2500.00");
  });

  it("matches SQL written independently of the service", async () => {
    const summary = await reports.getDashboardSummary(scope(companyId));
    const kpi = (key: string) =>
      summary.kpis.find((k) => k.key === key)?.value ?? null;

    const independent = await withTenantTx(
      client,
      companyId,
      userId,
      async (tx) => {
        const cash = await tx.execute<{ amount: string }>(sql`
          SELECT COALESCE(SUM(
            CASE WHEN a.opening_balance_type = 'Cr'
                 THEN -a.opening_balance ELSE a.opening_balance END
            + COALESCE(m.dr, 0) - COALESCE(m.cr, 0)
          ), 0)::text AS amount
          FROM account a
          JOIN account_group g ON g.id = a.account_group_id
          LEFT JOIN LATERAL (
            SELECT SUM(vl.debit) AS dr, SUM(vl.credit) AS cr
            FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id
            WHERE vl.account_id = a.id AND v.status = 'posted'
              AND v.company_id = ${companyId}
              AND v.date <= ${period.to}
          ) m ON TRUE
          WHERE a.company_id = ${companyId}
            AND g.reserved_key IN ('cash_in_hand', 'bank_accounts')`);

        const flow = (nature: string, sign: "dr" | "cr") =>
          tx.execute<{ amount: string }>(sql`
            SELECT COALESCE(SUM(
              ${sign === "dr" ? sql`vl.debit - vl.credit` : sql`vl.credit - vl.debit`}
            ), 0)::text AS amount
            FROM voucher_line vl
            JOIN voucher v ON v.id = vl.voucher_id
            JOIN account acc ON acc.id = vl.account_id
            JOIN account_group g ON g.id = acc.account_group_id
            WHERE v.status = 'posted'
              AND v.company_id = ${companyId}
              AND v.date BETWEEN ${period.from} AND ${period.to}
              AND g.nature = ${nature}`);

        const sales = await tx.execute<{ amount: string }>(sql`
          SELECT COALESCE(SUM(vl.credit - vl.debit), 0)::text AS amount
          FROM voucher_line vl
          JOIN voucher v ON v.id = vl.voucher_id
          JOIN account acc ON acc.id = vl.account_id
          JOIN account_group g ON g.id = acc.account_group_id
          WHERE v.status = 'posted'
            AND v.company_id = ${companyId}
            AND v.date BETWEEN ${period.from} AND ${period.to}
            AND g.reserved_key = 'sales_accounts'`);

        const [expense, income] = [
          await flow("expense", "dr"),
          await flow("income", "cr"),
        ];

        return {
          cash: cash[0]!.amount,
          sales: sales[0]!.amount,
          expense: expense[0]!.amount,
          income: income[0]!.amount,
        };
      },
    );

    expect(kpi("cash_and_bank")).toBe(independent.cash);
    expect(kpi("sales")).toBe(independent.sales);
    expect(kpi("expenses")).toBe(independent.expense);
    const profit = new Decimal(independent.income)
      .minus(independent.expense)
      .toFixed(2);
    expect(kpi("profit")).toBe(profit);
    // April expenses are the 3,000 purchase and the 1,500 rent: the seeded
    // chart of accounts gives the purchase group nature 'expense'.
    expect(independent.expense).toBe("4500.00");
    expect(independent.income).toBe("10000.00");
    expect(profit).toBe("5500.00");
  });

  it("gives every KPI a report link and an explain question", async () => {
    const summary = await reports.getDashboardSummary(scope(companyId));
    for (const kpi of summary.kpis) {
      expect(kpi.href).toMatch(/^\/reports\//);
      expect(kpi.explainQuestion.length).toBeGreaterThan(0);
    }
    expect(summary.period).toEqual(period);
  });
});

describe("cross-company isolation", () => {
  it("shows zeros for a company with no vouchers", async () => {
    const summary = await reports.getDashboardSummary(scope(otherCompanyId));
    for (const kpi of summary.kpis) {
      expect(kpi.value).toBe("0.00");
    }
  });

  it("runs every read under the tenant it was asked for", async () => {
    // RLS itself is covered by packages/db tenancy.test.ts, which runs as the
    // app role; this checks the tenant context the service reads through.
    const context = await withTenantTx(
      client,
      otherCompanyId,
      userId,
      async (tx) => {
        const rows = await tx.execute<{ tenant: string; vouchers: string }>(sql`
          SELECT current_setting('app.company_id') AS tenant,
                 (SELECT COUNT(*)::text FROM voucher
                   WHERE company_id = current_setting('app.company_id')::uuid
                 ) AS vouchers`);
        return rows[0]!;
      },
    );
    expect(context.tenant).toBe(otherCompanyId);
    expect(context.vouchers).toBe("0");

    // The first company is untouched by the second company's queries.
    const summary = await reports.getDashboardSummary(scope(companyId));
    expect(summary.kpis.find((k) => k.key === "sales")?.value).toBe("10000.00");
  });
});
