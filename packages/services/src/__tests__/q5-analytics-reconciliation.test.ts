import { randomUUID } from "node:crypto";
import Decimal from "decimal.js";
import { sql as dSql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createDraftVoucher, postVoucher } from "@coridawn/kernel";
import { systemClock, type ReportScope } from "@coridawn/contracts";
import { computeAnalyticsOverview, computeLivePulse } from "../analytics";
import { createReportQueries } from "../report-queries";
import { resolvePeriod } from "../period";

describe("Q5 Analytics Engine KPI-to-TB/P&L Reconciliation & Live Pulse", () => {
  const sql = createSql();
  const userId = `user_q5_an_${randomUUID().slice(0, 8)}`;
  const companyId = randomUUID();
  const scope: ReportScope = {
    companyId,
    userId,
    period: resolvePeriod(systemClock, "this_fy"),
    accountant: false,
  };

  beforeAll(async () => {
    await sql.begin(async (tx) => {
      await tx`SELECT set_config('app.user_id', ${userId}, true)`;
      await tx`
        INSERT INTO company (id, legal_name, owner_user_id, handle, state_code, gstin)
        VALUES (
          ${companyId}::uuid,
          'Q5 Analytics Verify Pvt Ltd',
          ${userId},
          ${`q5-an-${companyId.slice(0, 8)}`},
          '27',
          '27AABCQ5678F1Z9'
        )
      `;
      await tx`SELECT set_config('app.company_id', ${companyId}, true)`;
      await tx`
        INSERT INTO membership (company_id, user_id, role, is_active)
        VALUES (${companyId}::uuid, ${userId}, 'owner', true)
      `;
    });

    await withTenantTx(sql, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
      const accounts = (await tx.execute(dSql`
        SELECT a.id::text AS id, a.name, g.reserved_key
        FROM account a
        JOIN account_group g ON g.id = a.account_group_id
        WHERE a.company_id = ${companyId}::uuid
      `)) as Array<{ id: string; name: string; reserved_key: string | null }>;

      const cashAcc = accounts.find((a) => a.reserved_key === "cash_in_hand")!;
      const salesAcc = accounts.find(
        (a) => a.reserved_key === "sales_accounts",
      )!;
      const expAcc =
        accounts.find((a) => a.reserved_key === "indirect_expenses") ??
        accounts.find((a) => a.name.toLowerCase().includes("rent")) ??
        accounts[0]!;

      const fyDate = scope.period.from;

      // 1. Sales of 25,000.00 against cash
      const v1 = await createDraftVoucher(tx, {
        companyId,
        userId,
        voucherType: "sales",
        date: fyDate,
        partyName: "Retail Cash Customer",
        lines: [
          { accountId: cashAcc.id, debit: "25000.00", credit: "0.00" },
          { accountId: salesAcc.id, debit: "0.00", credit: "25000.00" },
        ],
      });
      await postVoucher(tx, companyId, userId, v1.voucher.id);

      // 2. Indirect Expense of 4,500.00 paid via cash
      const v2 = await createDraftVoucher(tx, {
        companyId,
        userId,
        voucherType: "payment",
        date: fyDate,
        partyName: "Office Expense",
        lines: [
          { accountId: expAcc.id, debit: "4500.00", credit: "0.00" },
          { accountId: cashAcc.id, debit: "0.00", credit: "4500.00" },
        ],
      });
      await postVoucher(tx, companyId, userId, v2.voucher.id);
    });
  });

  afterAll(async () => {
    await sql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    await sql.end();
  });

  it("reconciles analytics KPIs 1:1 with Trial Balance and Profit & Loss", async () => {
    const reports = createReportQueries();
    const [overview, pnl, tb] = await Promise.all([
      computeAnalyticsOverview(scope),
      reports.getProfitAndLoss(scope),
      reports.getTrialBalance(scope),
    ]);

    expect(overview.reconciliation.pnlTotalIncome).toBe(pnl.totalIncome);
    expect(overview.reconciliation.pnlTotalExpenses).toBe(pnl.totalExpenses);

    const salesKpi = overview.kpis.find((k) => k.key === "gross_revenue")!;
    const incomeKpi = overview.kpis.find((k) => k.key === "total_income")!;
    const expKpi = overview.kpis.find((k) => k.key === "total_expenses")!;
    const profitKpi = overview.kpis.find((k) => k.key === "net_profit")!;
    const cashKpi = overview.kpis.find((k) => k.key === "cash_bank")!;

    expect(salesKpi.value).toBe("25000.00");
    expect(incomeKpi.value).toBe(pnl.totalIncome);
    expect(expKpi.value).toBe(pnl.totalExpenses);
    expect(new Decimal(incomeKpi.value).minus(expKpi.value).toFixed(2)).toBe(
      profitKpi.value,
    );
    expect(profitKpi.value).toBe("20500.00");
    expect(cashKpi.value).toBe("20500.00");

    // Verify Trial Balance remains strictly balanced
    expect(tb.totalClosingDr).toBe(tb.totalClosingCr);

    // Live Pulse returns coherent cash balance
    const live = await computeLivePulse(scope);
    expect(live.cashAndBankTotal).toBe("20500.00");
    expect(live.recentStream.length).toBeGreaterThanOrEqual(2);
  });
});
