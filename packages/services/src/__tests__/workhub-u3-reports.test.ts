import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import { createSql, ensureCompanyMasters, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import { listAccountMasters } from "../accounts";
import { createReportQueries } from "../report-queries";
import { buildCoaTreeWithRollups } from "../reports/coa-tree";
import { createTransactionService, ENTRY_FLOWS } from "../transactions";

const sql = createSql();
const reports = createReportQueries();
const txService = createTransactionService();

describe("Wave 3 (wh-u3): CoA Recursive Rollups & Ledger Running Balance Parity", () => {
  let companyId: string;
  const ownerId = `user_u3_owner_${randomUUID().slice(0, 8)}`;
  let cashAccId: string;
  let capitalAccId: string;
  let expenseAccId: string;

  const ownerScope = (): ReportScope => ({
    companyId,
    userId: ownerId,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [co] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date)
      VALUES ('Wave3 Reports Test Co', ${ownerId}, '27', '2026-04-01')
      RETURNING id
    `;
    companyId = co!.id;
    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyId}, ${ownerId}, 'owner', true)`;

    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId, userId: ownerId });
    });

    const accounts = await txService.listAccounts(ownerScope());
    cashAccId = accounts.find((a) => a.name === "Cash")!.id;
    capitalAccId = accounts.find(
      (a) => a.reservedKey === "capital_account" || a.name.includes("Capital"),
    )!.id;
    expenseAccId = accounts.find((a) => a.nature === "expense")!.id;

    // Post Capital receipt (50,000.00) and Cash expense (12,345.67) using Adjustment (Journal) Flow
    const journalFlow = ENTRY_FLOWS.find((f) => f.id === "adjustment")!;
    await txService.postFlow(ownerScope(), {
      flow: journalFlow,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-05-01" as IsoDate,
      dueDate: null,
      creditPeriodDays: null,
      narration: "Initial capital introduced",
      reference: "CAP-001",
      items: [],
      journal: [
        { accountId: cashAccId, debit: "50000.00", credit: "0.00" },
        { accountId: capitalAccId, debit: "0.00", credit: "50000.00" },
      ],
      amount: "50000.00",
      allocations: [],
      stock: [],
    });

    await txService.postFlow(ownerScope(), {
      flow: journalFlow,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-05-10" as IsoDate,
      dueDate: null,
      creditPeriodDays: null,
      narration: "Office rent paid in cash",
      reference: "EXP-001",
      items: [],
      journal: [
        { accountId: expenseAccId, debit: "12345.67", credit: "0.00" },
        { accountId: cashAccId, debit: "0.00", credit: "12345.67" },
      ],
      amount: "12345.67",
      allocations: [],
      stock: [],
    });
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await sql.end();
  });

  it("reconciles recursive CoA group rollups across all 5 root buckets with 0.00 variance vs Trial Balance", async () => {
    const scope = ownerScope();
    const [groups, tb] = await Promise.all([
      listAccountMasters(scope),
      reports.getTrialBalance(scope, scope.period.to),
    ]);

    const tree = buildCoaTreeWithRollups(groups, { trialBalanceRows: tb.rows });

    expect(tb.isBalanced).toBe(true);
    expect(tree.varianceDr).toBe("0.00");
    expect(tree.varianceCr).toBe("0.00");
    expect(tree.totalClosingDr).toBe(tb.totalDebit);
    expect(tree.totalClosingCr).toBe(tb.totalCredit);

    // Assets = 50000.00 - 12345.67 = 37654.33 Dr; Equity = 50000.00 Cr; Expenses = 12345.67 Dr
    expect(tree.summaries.assets.displayAmount).toBe("37654.33");
    expect(tree.summaries.assets.displaySide).toBe("Dr");
    expect(tree.summaries.equity.displayAmount).toBe("50000.00");
    expect(tree.summaries.equity.displaySide).toBe("Cr");
    expect(tree.summaries.expenses.displayAmount).toBe("12345.67");
    expect(tree.summaries.expenses.displaySide).toBe("Dr");
  });

  it("computes exact decimal running balances in Ledger report matching closing balance", async () => {
    const scope = ownerScope();
    const ledger = await reports.getLedger(scope, cashAccId);

    expect(ledger.rows).toHaveLength(2);
    expect(ledger.totalDebit).toBe("50000.00");
    expect(ledger.totalCredit).toBe("12345.67");
    expect(ledger.closingBalance).toBe("37654.33");
    expect(ledger.closingBalanceType).toBe("Dr");

    let running = new Decimal(ledger.openingBalance).times(
      ledger.openingBalanceType === "Cr" ? -1 : 1,
    );
    for (const row of ledger.rows) {
      running = running.plus(row.debit).minus(row.credit);
      expect(row.balance).toBe(running.abs().toFixed(2));
      expect(row.balanceType).toBe(running.lt(0) ? "Cr" : "Dr");
    }
    expect(running.toFixed(2)).toBe("37654.33");
  });
});
