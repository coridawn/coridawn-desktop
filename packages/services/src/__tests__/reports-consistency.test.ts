import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import Decimal from "decimal.js";
import type {
  Period,
  ReportScope,
  TrialBalanceRow,
} from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { createReportQueries } from "../report-queries";
import { createRegisterQueries } from "../reports/registers";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import {
  createTransactionService,
  type FlowSubmission,
} from "../transactions/index";

const client = createSql();
const service = createTransactionService();
const reports = createReportQueries();
const registers = createRegisterQueries();
const userId = "reports_consistency_tester";
const stamp = Date.now();

const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let companyId: string;
let scope: ReportScope;
let id: Record<string, string>;

const dec = (value: string | null | undefined) => new Decimal(value ?? 0);

function flowOf(name: string): EntryFlow {
  const flow = ENTRY_FLOWS.find((f) => f.id === name);
  if (!flow) throw new Error(`Unknown flow ${name}`);
  return flow;
}

function submit(flowName: string, over: Partial<FlowSubmission> = {}) {
  const flow = flowOf(flowName);
  return {
    flow,
    partyAccountId:
      flow.party === "supplier" ? id["Zenith Suppliers"] : id["Acme Corp"],
    cashAccountId: id["Cash"],
    toAccountId: id["HDFC Current"],
    date: "2026-04-15",
    narration: null,
    reference: "",
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [],
    amount: "0.00",
    allocations: [],
    stock: [],
    ...over,
  } satisfies FlowSubmission;
}

const post = (flowName: string, over: Partial<FlowSubmission> = {}) =>
  service.postFlow(scope, submit(flowName, over));

const sale = (reference: string, rate: string, date: string) =>
  post("sale", {
    reference,
    date,
    items: [
      {
        key: "l1",
        accountId: id["Sales Account"],
        description: "Goods",
        quantity: "1",
        rate,
        discount: "0.00",
        stockItemId: null,
        taxRateId: null,
      },
    ],
  });

beforeAll(async () => {
  const created = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`Reports Consistency Traders ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  companyId = created[0]!.id;
  scope = { companyId, userId, period };
  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
    await tx.execute(sql`
      INSERT INTO fiscal_year (company_id, name, start_date, end_date)
      VALUES (${companyId}::uuid, 'FY 2026-27', '2026-04-01', '2027-03-31')
    `);
  });

  await service.createParty(scope, { name: "Acme Corp", partyType: "debtor" });
  await service.createParty(scope, {
    name: "Zenith Suppliers",
    partyType: "creditor",
  });

  await withTenantTx(client, companyId, userId, async (tx) => {
    await tx.execute(sql`
      INSERT INTO account (company_id, account_group_id, name, is_party)
      SELECT ${companyId}::uuid,
             (SELECT id FROM account_group WHERE company_id = ${companyId} AND reserved_key = 'bank_accounts'),
             'HDFC Current', false`);
    await tx.execute(sql`
      INSERT INTO account (company_id, account_group_id, name, is_party, opening_balance, opening_balance_type)
      VALUES (
        ${companyId},
        (SELECT id FROM account_group WHERE company_id = ${companyId} AND reserved_key = 'capital_account'),
        'Capital', false, '50000.00', 'Cr'
      )`);
    await tx.execute(sql`
      INSERT INTO account (company_id, account_group_id, name, is_party)
      VALUES (
        ${companyId},
        (SELECT id FROM account_group WHERE company_id = ${companyId} AND reserved_key = 'indirect_expenses'),
        'Rent', false
      )`);
    await tx.execute(sql`
      UPDATE account SET opening_balance = '50000.00', opening_balance_type = 'Dr'
      WHERE company_id = ${companyId} AND name = 'Cash'`);
  });

  const list = await service.listAccounts(scope);
  id = Object.fromEntries(list.map((account) => [account.name, account.id]));

  // One small but cross-cutting set of documents: two invoices, a partial
  // settlement, a purchase bill, a payment against it and a rent payment.
  await sale("INV-S1", "12000.00", "2026-04-05");
  await sale("INV-S2", "3000.00", "2026-04-20");
  await post("purchase", {
    reference: "PUR-P1",
    date: "2026-04-10",
    items: [
      {
        key: "l1",
        accountId: id["Purchase Account"],
        description: "Goods",
        quantity: "1",
        rate: "7000.00",
        discount: "0.00",
        stockItemId: null,
        taxRateId: null,
      },
    ],
  });
  const bills = await service.listOpenBills(scope, id["Acme Corp"]);
  const creditorBills = await service.listOpenBills(
    scope,
    id["Zenith Suppliers"],
  );
  await post("money-in", {
    date: "2026-04-25",
    amount: "10000.00",
    cashAccountId: id["Cash"],
    allocations: [
      {
        billType: "against_ref",
        billName: bills[0]!.billName,
        amount: "10000.00",
      },
    ],
  });
  await post("money-out", {
    date: "2026-04-28",
    amount: "4000.00",
    cashAccountId: id["Cash"],
    allocations: [
      {
        billType: "against_ref",
        billName: creditorBills[0]!.billName,
        amount: "4000.00",
      },
    ],
  });
  await post("adjustment", {
    date: "2026-04-30",
    journal: [
      { accountId: id["Rent"], debit: "1500.00", credit: "0.00" },
      { accountId: id["Cash"], debit: "0.00", credit: "1500.00" },
    ],
  });
});

/** Sum of a TB column, the same way the screen's totals row does it. */
function sumColumn(
  rows: TrialBalanceRow[],
  key: "closingDr" | "closingCr" | "periodDr" | "periodCr",
) {
  return rows.reduce((total, row) => total.plus(dec(row[key])), new Decimal(0));
}

describe("reports tie out to the kernel balances", () => {
  it("every report total agrees with the ledger and with every other report", async () => {
    const tb = await reports.getTrialBalance(scope, period.to);

    // 1. The trial balance itself balances.
    expect(tb.isBalanced).toBe(true);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(sumColumn(tb.rows, "closingDr").toFixed(2)).toBe(
      sumColumn(tb.rows, "closingCr").toFixed(2),
    );

    const closing = (name: string) => {
      const row = tb.rows.find((entry) => entry.accountName === name);
      if (!row) throw new Error(`No trial balance row for ${name}`);
      return dec(row.closingDr).minus(row.closingCr);
    };
    const periodNet = (name: string) => {
      const row = tb.rows.find((entry) => entry.accountName === name);
      if (!row) throw new Error(`No trial balance row for ${name}`);
      return dec(row.periodCr).minus(row.periodDr);
    };

    // 2. The balance sheet balances on the same figures.
    const bs = await reports.getBalanceSheet(scope, period.to);
    expect(bs.isBalanced).toBe(true);
    expect(dec(bs.totalAssets).toFixed(2)).toBe(
      dec(bs.totalLiabilities).toFixed(2),
    );

    // 3. Profit is exactly the income and expense movement in the trial balance.
    const pnl = await reports.getProfitAndLoss(scope);
    const income = tb.rows
      .filter((row) => row.nature === "income")
      .reduce(
        (t, row) => t.plus(dec(row.closingCr).minus(row.closingDr)),
        new Decimal(0),
      );
    const expense = tb.rows
      .filter((row) => row.nature === "expense")
      .reduce(
        (t, row) => t.plus(dec(row.closingDr).minus(row.closingCr)),
        new Decimal(0),
      );
    expect(pnl.netProfitType).toBe("Cr");
    expect(dec(pnl.netProfit).toFixed(2)).toBe(
      income.minus(expense).toFixed(2),
    );
    expect(dec(pnl.totalIncome).toFixed(2)).toBe(income.toFixed(2));
    expect(dec(pnl.totalExpenses).toFixed(2)).toBe(expense.toFixed(2));

    // 4. Receivables equal the party ledger, the trial balance and the bills.
    const receivables = await reports.getReceivables(scope, period.to);
    const acmeLedger = await reports.getLedger(scope, id["Acme Corp"]!);
    expect(dec(receivables.total).toFixed(2)).toBe("5000.00");
    expect(dec(acmeLedger.closingBalance).toFixed(2)).toBe("5000.00");
    expect(acmeLedger.closingBalanceType).toBe("Dr");
    expect(closing("Acme Corp").toFixed(2)).toBe("5000.00");
    const debtorBills = await registers.listBillOutstanding(scope, "debtor");
    expect(dec(debtorBills.total).toFixed(2)).toBe(
      dec(receivables.total).toFixed(2),
    );
    const bucketTotal = receivables.ageing.reduce(
      (t, row) => t.plus(dec(row.amount)),
      new Decimal(0),
    );
    expect(bucketTotal.toFixed(2)).toBe(dec(receivables.total).toFixed(2));

    // 5. Payables mirror it on the supplier side.
    const payables = await reports.getPayables(scope, period.to);
    expect(dec(payables.total).toFixed(2)).toBe("3000.00");
    expect(closing("Zenith Suppliers").toFixed(2)).toBe("-3000.00");
    const creditorBills = await registers.listBillOutstanding(
      scope,
      "creditor",
    );
    expect(dec(creditorBills.total).toFixed(2)).toBe(
      dec(payables.total).toFixed(2),
    );

    // 6. The ledger's own running balance ends where the trial balance says.
    expect(dec(acmeLedger.totalDebit).toFixed(2)).toBe(
      dec(acmeLedger.totalCredit).plus("5000.00").toFixed(2),
    );
    const lastRow = acmeLedger.rows.at(-1);
    expect(lastRow).toBeDefined();
    expect(dec(lastRow!.balance).toFixed(2)).toBe("5000.00");
    expect(
      dec(
        tb.rows.find((r) => r.accountId === id["Acme Corp"])!.closingDr,
      ).toFixed(2),
    ).toBe("5000.00");

    // 7. The day book, the registers and the cash book agree with the ledgers.
    const dayBook = await reports.getDayBook(scope);
    expect(dayBook.length).toBe(6);
    expect(
      dayBook
        .reduce((t, row) => t.plus(dec(row.totalDebit)), new Decimal(0))
        .toFixed(2),
    ).toBe(sumColumn(tb.rows, "periodDr").toFixed(2));
    expect(
      dayBook
        .reduce((t, row) => t.plus(dec(row.totalCredit)), new Decimal(0))
        .toFixed(2),
    ).toBe(sumColumn(tb.rows, "periodCr").toFixed(2));

    const salesRegister = await registers.listDocumentRegister(scope, "sales");
    expect(dec(salesRegister.total).toFixed(2)).toBe(
      periodNet("Sales Account").toFixed(2),
    );
    expect(salesRegister.entryCount).toBe(2);
    const purchaseRegister = await registers.listDocumentRegister(
      scope,
      "purchase",
    );
    expect(dec(purchaseRegister.total).toFixed(2)).toBe(
      dec("7000.00").toFixed(2),
    );

    const cashBook = await registers.listCashBook(scope, "cash");
    expect(cashBook.closingType).toBe("Dr");
    expect(dec(cashBook.closing).toFixed(2)).toBe(closing("Cash").toFixed(2));
    expect(dec(cashBook.opening).toFixed(2)).toBe("50000.00");
    expect(
      dec(cashBook.opening)
        .plus(cashBook.totalInflow)
        .minus(cashBook.totalOutflow)
        .toFixed(2),
    ).toBe(dec(cashBook.closing).toFixed(2));
  });

  it("includes imported opening bills in receivable and payable ageing", async () => {
    const debtor = await service.createParty(scope, {
      name: `Opening debtor ${stamp}`,
      partyType: "debtor",
    });
    const creditor = await service.createParty(scope, {
      name: `Opening creditor ${stamp}`,
      partyType: "creditor",
    });

    await withTenantTx(client, companyId, userId, async (tx) => {
      await tx.execute(sql`
        UPDATE account
        SET opening_balance = '1200.00', opening_balance_type = 'Dr'
        WHERE company_id = ${companyId}::uuid AND id = ${debtor.id}::uuid
      `);
      await tx.execute(sql`
        INSERT INTO account_opening_bill
          (company_id, account_id, bill_name, amount, balance_type, due_date)
        VALUES
          (${companyId}::uuid, ${debtor.id}::uuid, 'OB-CUSTOMER-1',
           '1200.00', 'Dr', '2026-03-01')
      `);
      await tx.execute(sql`
        UPDATE account
        SET opening_balance = '900.00', opening_balance_type = 'Cr'
        WHERE company_id = ${companyId}::uuid AND id = ${creditor.id}::uuid
      `);
      await tx.execute(sql`
        INSERT INTO account_opening_bill
          (company_id, account_id, bill_name, amount, balance_type, due_date)
        VALUES
          (${companyId}::uuid, ${creditor.id}::uuid, 'OB-SUPPLIER-1',
           '900.00', 'Cr', '2026-01-15')
      `);
    });

    const receivables = await reports.getReceivables(scope, period.to);
    const debtorRow = receivables.rows.find((row) => row.accountId === debtor.id);
    expect(debtorRow).toMatchObject({
      totalDue: "1200.00",
      overdue: "1200.00",
      buckets: {
        current: "0.00",
        days_1_30: "0.00",
        days_31_60: "1200.00",
        days_61_90: "0.00",
        over_90: "0.00",
      },
      openBillCount: 1,
      lastEntryDate: "2026-04-01",
    });
    const debtorBills = await registers.listBillOutstanding(
      scope,
      "debtor",
      period.to,
    );
    expect(debtorBills.rows.find((row) => row.billName === "OB-CUSTOMER-1"))
      .toMatchObject({
        accountId: debtor.id,
        voucherId: null,
        voucherNumber: null,
        billed: "1200.00",
        settled: "0.00",
        outstanding: "1200.00",
        bucket: "days_31_60",
        daysLate: 60,
      });

    const payables = await reports.getPayables(scope, period.to);
    const creditorRow = payables.rows.find(
      (row) => row.accountId === creditor.id,
    );
    expect(creditorRow).toMatchObject({
      totalDue: "900.00",
      overdue: "900.00",
      buckets: {
        current: "0.00",
        days_1_30: "0.00",
        days_31_60: "0.00",
        days_61_90: "0.00",
        over_90: "900.00",
      },
      openBillCount: 1,
      lastEntryDate: "2026-04-01",
    });
    const creditorBills = await registers.listBillOutstanding(
      scope,
      "creditor",
      period.to,
    );
    expect(creditorBills.rows.find((row) => row.billName === "OB-SUPPLIER-1"))
      .toMatchObject({
        accountId: creditor.id,
        voucherId: null,
        voucherNumber: null,
        billed: "900.00",
        settled: "0.00",
        outstanding: "900.00",
        bucket: "over_90",
      });
    expect(dec(debtorBills.total).toFixed(2)).toBe("6200.00");
    expect(dec(creditorBills.total).toFixed(2)).toBe("3900.00");
  });
});
