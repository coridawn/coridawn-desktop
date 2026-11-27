import { expect, test } from "@playwright/test";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import { createSql } from "@indisoftpro/db";
import { createTransactionService, ENTRY_FLOWS } from "@indisoftpro/services/transactions";
import { assertQaDatabase, createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";

test.describe("Wave 3 (wh-u3): Ledger Report & Chart of Accounts Report Redesign", () => {
  test("renders redesigned Ledger Report and 5-root Chart of Accounts tree across all routes and viewports", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    assertQaDatabase();

    const session = await signInAs(page.context(), {
      role: "owner",
      name: "Wave 3 QA Owner",
    });
    const { companyId } = await createCompany(page.context().request, {
      legalName: "Workhub Wave3 Traders",
      state: "27",
    });

    const sql = createSql();
    const txService = createTransactionService();
    const scope: ReportScope = {
      companyId,
      userId: session.userId,
      period: {
        key: "this_fy",
        from: "2026-04-01" as IsoDate,
        to: "2027-03-31" as IsoDate,
      },
    };

    let cashAccId: string;
    try {
      const accounts = await txService.listAccounts(scope);
      const cashAcc = accounts.find((a) => a.name === "Cash")!;
      cashAccId = cashAcc.id;
      const capitalAcc = accounts.find(
        (a) => a.reservedKey === "capital_account" || a.name.includes("Capital"),
      )!;
      const expenseAcc = accounts.find((a) => a.nature === "expense")!;
      const journalFlow = ENTRY_FLOWS.find((f) => f.id === "adjustment")!;

      await txService.postFlow(scope, {
        flow: journalFlow,
        partyAccountId: "",
        cashAccountId: "",
        toAccountId: "",
        date: "2026-05-01" as IsoDate,
        dueDate: null,
        creditPeriodDays: null,
        narration: "Capital contribution for operations",
        reference: "CAP-W3-1",
        items: [],
        journal: [
          { accountId: cashAcc.id, debit: "75000.00", credit: "0.00" },
          { accountId: capitalAcc.id, debit: "0.00", credit: "75000.00" },
        ],
        amount: "75000.00",
        allocations: [],
        stock: [],
      });

      await txService.postFlow(scope, {
        flow: journalFlow,
        partyAccountId: "",
        cashAccountId: "",
        toAccountId: "",
        date: "2026-05-12" as IsoDate,
        dueDate: null,
        creditPeriodDays: null,
        narration: "Monthly warehouse rent payment",
        reference: "EXP-W3-2",
        items: [],
        journal: [
          { accountId: expenseAcc.id, debit: "15000.00", credit: "0.00" },
          { accountId: cashAcc.id, debit: "0.00", credit: "15000.00" },
        ],
        amount: "15000.00",
        allocations: [],
        stock: [],
      });
    } finally {
      await sql.end();
    }

    // 1. Desktop 1440px: Ledger Report
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(
      `${app}/reports/ledger?period=this_fy&account=${cashAccId}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(page.getByText("Opening balance").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Total debit").first()).toBeVisible();
    await expect(page.getByText("Closing balance").first()).toBeVisible();
    await expect(page.getByText(/Capital contribution for operations/i)).toBeVisible();
    await expect(page.getByText(/60,000\.00/).first()).toBeVisible();

    await page.screenshot({
      path: "../../docs/workhub/screens/u3/ledger-report-1440.png",
    });

    // Test TableFilterBar search filtering on Ledger Report
    await page.getByPlaceholder(/Search voucher #/i).fill("warehouse rent");
    await expect(page.getByText(/Monthly warehouse rent payment/i)).toBeVisible();
    await expect(
      page.getByText(/Capital contribution for operations/i),
    ).toHaveCount(0);
    await page.getByPlaceholder(/Search voucher #/i).fill("");

    // 2. Desktop 1440px: Chart of Accounts Report (/reports/chart-of-accounts)
    await page.goto(`${app}/reports/chart-of-accounts?period=this_fy`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText("Assets").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Liabilities").first()).toBeVisible();
    await expect(page.getByText("Equity").first()).toBeVisible();
    await expect(page.getByText("Income").first()).toBeVisible();
    await expect(page.getByText("Expenses").first()).toBeVisible();
    await expect(page.getByText(/Trial balance variance: ₹0\.00/i)).toBeVisible();

    await page.screenshot({
      path: "../../docs/workhub/screens/u3/coa-report-1440.png",
    });

    // 3. /accounts, /books/accounts, /money/chart-of-accounts (all show 5 root cards + Tree report tab)
    for (const route of ["/accounts", "/books/accounts", "/money/chart-of-accounts"]) {
      await page.goto(`${app}${route}`, { waitUntil: "domcontentloaded" });
      await expect(page.getByText("Equity").first()).toBeVisible({ timeout: 15_000 });
    }
    await page.getByRole("button", { name: "Tree report" }).click();
    await expect(page.getByRole("treegrid")).toBeVisible();

    // 4. Tablet 1024px & Mobile 390px screenshots
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`${app}/reports/chart-of-accounts?period=this_fy`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByRole("treegrid")).toBeVisible();
    await page.screenshot({
      path: "../../docs/workhub/screens/u3/coa-report-tablet-1024.png",
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      `${app}/reports/ledger?period=this_fy&account=${cashAccId}`,
      { waitUntil: "domcontentloaded" },
    );
    await expect(page.getByText("Closing balance").first()).toBeVisible();
    await page.screenshot({
      path: "../../docs/workhub/screens/u3/ledger-mobile-390.png",
    });
  });
});
