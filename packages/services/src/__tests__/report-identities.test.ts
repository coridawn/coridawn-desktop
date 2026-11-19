import Decimal from "decimal.js";
import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { calculateGstinChecksum } from "@indisoftpro/tax";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { createGstService } from "../gst/index";
import { createRegisterQueries } from "../reports/registers";
import { createReportQueries } from "../report-queries";
import { ENTRY_FLOWS } from "../transactions/flows";
import {
  createTransactionService,
  type FlowSubmission,
} from "../transactions/index";

const client = createSql();
const service = createTransactionService();
const reports = createReportQueries();
const registers = createRegisterQueries();
const gst = createGstService();

const userId = "report_identity_tester";
const stamp = Date.now();
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };
const dec = (v: string | number) => new Decimal(v);

function gstin(state: string, pan: string, entity = "1"): string {
  const base = `${state}${pan}${entity}Z`;
  return base + calculateGstinChecksum(base);
}

const sellerGstin = gstin("27", "AAPFU0939F");
const intraGstin = gstin("27", "AABCU9603R");
const interGstin = gstin("29", "AAGCB7383J");

let companyId: string;
let scope: ReportScope;
let id: Record<string, string>;
let rate18Id: string;

function post(flowId: string, over: Partial<FlowSubmission> = {}) {
  const flow = ENTRY_FLOWS.find((f) => f.id === flowId);
  if (!flow) throw new Error(`Unknown flow: ${flowId}`);
  return service.postFlow(scope, {
    flow,
    partyAccountId:
      flow.party === "supplier" ? id["Zenith Suppliers"]! : id["Acme Retail"]!,
    cashAccountId: id["Cash"]!,
    toAccountId: id["Cash"]!,
    date: "2026-04-12",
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
  });
}

beforeAll(async () => {
  const created = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, gstin, state_code, created_at, updated_at)
    VALUES (${`Report Identities ${stamp}`}, ${userId}, '2026-04-01', ${sellerGstin}, '27', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  companyId = created[0]!.id;
  scope = { companyId, userId, period };

  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
    await tx.execute(sql`
      INSERT INTO account (company_id, account_group_id, name, is_party, opening_balance, opening_balance_type)
      VALUES (
        ${companyId}::uuid,
        (SELECT id FROM account_group WHERE company_id = ${companyId}::uuid AND reserved_key = 'capital_account'),
        'Owner Capital', false, '10000.00', 'Cr'
      )`);
    await tx.execute(sql`
      UPDATE account SET opening_balance = '10000.00', opening_balance_type = 'Dr'
      WHERE company_id = ${companyId}::uuid AND name = 'Cash'`);
  });

  await service.createParty(scope, {
    name: "Acme Retail",
    partyType: "debtor",
    gstin: intraGstin,
    stateCode: "27",
  });
  await service.createParty(scope, {
    name: "Karnataka Traders",
    partyType: "debtor",
    gstin: interGstin,
    stateCode: "29",
  });
  await service.createParty(scope, {
    name: "Zenith Suppliers",
    partyType: "creditor",
    stateCode: "27",
  });

  const list = await service.listAccounts(scope);
  id = Object.fromEntries(list.map((a) => [a.name, a.id]));

  const rate18 = await gst.addRate(scope, {
    label: "GST 18%",
    rate: "18.00",
    cess: "0.00",
    hsnSac: null,
    sourceUrl: "https://cbic-gst.gov.in/",
    effectiveFrom: "2026-04-01",
  });
  rate18Id = rate18.id;
  await gst.markVerified(scope, rate18Id, true);

  // 1. Intra-state sale ₹49 @ 18% with round-off +0.18 -> ₹58.00
  await post("sale", {
    partyAccountId: id["Acme Retail"],
    reference: `INV-ID1-${stamp}`,
    roundOff: "1",
    date: "2026-04-05",
    items: [
      {
        key: "l1",
        accountId: id["Sales Account"],
        description: "Connector",
        quantity: "1",
        rate: "49.00",
        discount: "0.00",
        stockItemId: null,
        taxRateId: rate18Id,
      },
    ],
  });

  // 2. Intra-state sale 10 × ₹100 @ 18% -> taxable 1000, CGST 90, SGST 90 -> 1180.00
  await post("sale", {
    partyAccountId: id["Acme Retail"],
    reference: `INV-ID2-${stamp}`,
    date: "2026-04-10",
    items: [
      {
        key: "l1",
        accountId: id["Sales Account"],
        description: "Service Pack",
        quantity: "10",
        rate: "100.00",
        discount: "0.00",
        stockItemId: null,
        taxRateId: rate18Id,
      },
    ],
  });

  // 3. Inter-state sale 1 × ₹1000 @ 18% -> taxable 1000, IGST 180 -> 1180.00
  await post("sale", {
    partyAccountId: id["Karnataka Traders"],
    reference: `INV-ID3-${stamp}`,
    date: "2026-04-15",
    items: [
      {
        key: "l1",
        accountId: id["Sales Account"],
        description: "Switchgear",
        quantity: "1",
        rate: "1000.00",
        discount: "0.00",
        stockItemId: null,
        taxRateId: rate18Id,
      },
    ],
  });

  // 4. Intra-state purchase 4 × ₹250 @ 18% -> taxable 1000, Input CGST 90, Input SGST 90 -> 1180.00
  await post("purchase", {
    partyAccountId: id["Zenith Suppliers"],
    reference: `PUR-ID1-${stamp}`,
    date: "2026-04-18",
    items: [
      {
        key: "l1",
        accountId: id["Purchase Account"],
        description: "Raw Material",
        quantity: "4",
        rate: "250.00",
        discount: "0.00",
        stockItemId: null,
        taxRateId: rate18Id,
      },
    ],
  });

  // 5. Partial settlements
  const acmeBills = await service.listOpenBills(scope, id["Acme Retail"]!);
  const targetAcmeBill =
    acmeBills.find((b) => dec(b.outstanding).eq("1180.00")) ?? acmeBills[0]!;
  await post("money-in", {
    partyAccountId: id["Acme Retail"],
    cashAccountId: id["Cash"],
    date: "2026-04-20",
    amount: "500.00",
    allocations: [
      {
        billType: "against_ref",
        billName: targetAcmeBill.billName,
        amount: "500.00",
      },
    ],
  });

  const zenithBills = await service.listOpenBills(
    scope,
    id["Zenith Suppliers"]!,
  );
  await post("money-out", {
    partyAccountId: id["Zenith Suppliers"],
    cashAccountId: id["Cash"],
    date: "2026-04-22",
    amount: "400.00",
    allocations: [
      {
        billType: "against_ref",
        billName: zenithBills[0]!.billName,
        amount: "400.00",
      },
    ],
  });
});

describe("S-08 accounting identities across financial & GST reports", () => {
  it("Trial Balance Dr = Cr and Balance Sheet Assets = Liabilities", async () => {
    const [tb, bs] = await Promise.all([
      reports.getTrialBalance(scope, period.to),
      reports.getBalanceSheet(scope, period.to),
    ]);

    expect(tb.isBalanced).toBe(true);
    expect(tb.totalDebit).toBe(tb.totalCredit);
    expect(dec(tb.totalDebit).gt(0)).toBe(true);

    expect(bs.isBalanced).toBe(true);
    expect(dec(bs.totalAssets).toFixed(2)).toBe(
      dec(bs.totalLiabilities).toFixed(2),
    );
  });

  it("P&L shows Sales Account and credit-net Round Off in income (never negative expense)", async () => {
    const pnl = await reports.getProfitAndLoss(scope);

    const salesRow = pnl.income.find((r) => r.accountName === "Sales Account");
    expect(salesRow?.amount).toBe("2049.00");

    // S-08: credit-net Round Off (+0.18 Cr) must appear under Income, not as -0.18 under Expenses.
    const roundOffIncome = pnl.income.find(
      (r) => r.accountName === "Round Off",
    );
    const roundOffExpense = pnl.expenses.find(
      (r) => r.accountName === "Round Off",
    );
    expect(roundOffIncome?.amount).toBe("0.18");
    expect(roundOffExpense).toBeUndefined();

    const purchaseRow = pnl.expenses.find(
      (r) => r.accountName === "Purchase Account",
    );
    expect(purchaseRow?.amount).toBe("1000.00");

    expect(dec(pnl.totalIncome).toFixed(2)).toBe("2049.18");
    expect(dec(pnl.totalExpenses).toFixed(2)).toBe("1000.00");
    expect(pnl.netProfitType).toBe("Cr");
    expect(dec(pnl.netProfit).toFixed(2)).toBe(
      dec(pnl.totalIncome).minus(pnl.totalExpenses).toFixed(2),
    );
    expect(dec(pnl.netProfit).toFixed(2)).toBe("1049.18");
  });

  it("Receivables & Payables sub-ledgers reconcile to Sundry Debtors / Creditors in Trial Balance", async () => {
    const [tb, receivables, payables, debtorBills, creditorBills] =
      await Promise.all([
        reports.getTrialBalance(scope, period.to),
        reports.getReceivables(scope, period.to),
        reports.getPayables(scope, period.to),
        registers.listBillOutstanding(scope, "debtor"),
        registers.listBillOutstanding(scope, "creditor"),
      ]);

    const debtorTbTotal = tb.rows
      .filter((r) => r.groupName === "Sundry Debtors")
      .reduce(
        (sum, r) => sum.plus(dec(r.closingDr)).minus(r.closingCr),
        new Decimal(0),
      );
    const creditorTbTotal = tb.rows
      .filter((r) => r.groupName === "Sundry Creditors")
      .reduce(
        (sum, r) => sum.plus(dec(r.closingCr)).minus(r.closingDr),
        new Decimal(0),
      );

    expect(dec(receivables.total).toFixed(2)).toBe("1918.00");
    expect(dec(receivables.total).toFixed(2)).toBe(debtorTbTotal.toFixed(2));
    expect(dec(debtorBills.total).toFixed(2)).toBe(debtorTbTotal.toFixed(2));

    expect(dec(payables.total).toFixed(2)).toBe("780.00");
    expect(dec(payables.total).toFixed(2)).toBe(creditorTbTotal.toFixed(2));
    expect(dec(creditorBills.total).toFixed(2)).toBe(
      creditorTbTotal.toFixed(2),
    );
  });

  it("GSTR-1 outward & GSTR-3B inward/net summaries reconcile to the GST tax ledgers in Trial Balance", async () => {
    const [tb, summary] = await Promise.all([
      reports.getTrialBalance(scope, period.to),
      gst.getSummary(scope, period.from, period.to),
    ]);

    const crMinusDr = (name: string) => {
      const row = tb.rows.find((r) => r.accountName === name);
      if (!row) return new Decimal(0);
      return dec(row.closingCr).minus(row.closingDr);
    };
    const drMinusCr = (name: string) => {
      const row = tb.rows.find((r) => r.accountName === name);
      if (!row) return new Decimal(0);
      return dec(row.closingDr).minus(row.closingCr);
    };

    const sumOut = (k: "cgst" | "sgst" | "igst" | "taxable") =>
      summary.outward.reduce((s, r) => s.plus(r[k]), new Decimal(0));
    const sumIn = (k: "cgst" | "sgst" | "igst" | "taxable") =>
      summary.inward.reduce((s, r) => s.plus(r[k]), new Decimal(0));

    expect(sumOut("taxable").toFixed(2)).toBe("2049.00");
    expect(sumOut("cgst").toFixed(2)).toBe(crMinusDr("Output CGST").toFixed(2));
    expect(sumOut("sgst").toFixed(2)).toBe(crMinusDr("Output SGST").toFixed(2));
    expect(sumOut("igst").toFixed(2)).toBe(crMinusDr("Output IGST").toFixed(2));

    expect(sumIn("taxable").toFixed(2)).toBe("1000.00");
    expect(sumIn("cgst").toFixed(2)).toBe(drMinusCr("Input CGST").toFixed(2));
    expect(sumIn("sgst").toFixed(2)).toBe(drMinusCr("Input SGST").toFixed(2));
    expect(sumIn("igst").toFixed(2)).toBe(drMinusCr("Input IGST").toFixed(2));

    expect(summary.net).toEqual({
      cgst: "4.41",
      sgst: "4.41",
      igst: "180.00",
      cess: "0.00",
      payable: "188.82",
    });
  });
});
