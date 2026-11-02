import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { createAndPostVoucher } from "@indisoftpro/kernel";
import { createTransactionService } from "@indisoftpro/services/transactions";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  ensurePhaseThreeSevenEvidenceDirectory,
  resetCompany,
  signInAs,
} from "../support/qa-session";

test("reports preserve posted values, exports, prints, and register cap", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Sales Report ${randomUUID()}`,
  });

  try {
    const partyName = `=QA report customer ${randomUUID()}`;
    const invoiceNumber = `RPT-${randomUUID().slice(0, 8)}`;
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const service = createTransactionService();
    await service.createParty(scope, {
      name: partyName,
      partyType: "debtor",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await page.getByLabel("Who did you sell to?").click();
    await page.getByRole("option", { name: partyName }).click();
    await page.getByLabel("Date").fill("2026-04-10");
    await page.getByLabel("Invoice no.").fill(invoiceNumber);
    const saleLine = page.getByRole("table").getByRole("row").nth(1);
    await saleLine.getByRole("textbox").nth(0).fill("Report test service");
    await saleLine.getByRole("textbox").nth(1).fill("1");
    await saleLine.getByRole("textbox").nth(2).fill("250");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);

    const voucherId = page.url().split("/").at(-1);
    if (!voucherId) throw new Error("The report fixture sale has no voucher id.");
    const rows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          status: string;
          voucher_number: string;
          reference_no: string | null;
          total_amount: string;
        }>(sql`
          SELECT status, voucher_number, reference_no, total_amount::text
          FROM voucher
          WHERE company_id = ${company.companyId}::uuid
            AND id = ${voucherId}::uuid
        `),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      status: "posted",
      reference_no: invoiceNumber,
      total_amount: "250.00",
    });
    const voucherNumber = rows[0]?.voucher_number;
    if (!voucherNumber) {
      throw new Error("The posted report fixture has no voucher number.");
    }

    await page.goto(
      `${appBaseUrl()}/reports/sales-register?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    await expect(
      page.getByRole("heading", { name: "Sales register", level: 1 }),
    ).toBeVisible();
    const invoiceRow = page.getByRole("row").filter({ hasText: invoiceNumber });
    await expect(invoiceRow).toContainText("250.00");

    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      }
    });

    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(
      page.getByRole("button", { name: "Export" }),
    ).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "Sales register", level: 1 }),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "sales-register-print.png",
      ),
      fullPage: true,
    });
    await page.emulateMedia({ media: "screen" });

    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "sales-register.png",
      ),
      fullPage: true,
    });

    await page.goto(
      `${appBaseUrl()}/reports/receivables?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    const outstandingBill = page
      .getByRole("row")
      .filter({ hasText: invoiceNumber });
    await expect(outstandingBill).toContainText(partyName);
    await expect(outstandingBill).toContainText("250.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "receivables.png",
      ),
      fullPage: true,
    });
    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      };
    });
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "Customers owe you", level: 1 }),
    ).toBeVisible();
    await expect(outstandingBill).toContainText("250.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "receivables-print.png",
      ),
    });
    await page.emulateMedia({ media: "screen" });

    await page.getByRole("button", { name: "Export" }).click();
    const receivablesDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const receivablesDownload = await receivablesDownloadPromise;
    const receivablesPath = await receivablesDownload.path();
    if (!receivablesPath) {
      throw new Error("The receivables CSV download has no local path.");
    }
    const receivablesCsv = await readFile(receivablesPath, "utf8");
    expect(receivablesCsv).toContain("Customers owe you");
    expect(receivablesCsv).toContain("Total,250.00,");

    await page.goto(
      `${appBaseUrl()}/reports/sales-register?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    await page.getByRole("button", { name: "Export" }).click();
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^sales-register-.*\.csv$/);
    const downloadPath = await download.path();
    if (!downloadPath) throw new Error("The sales register CSV was not saved.");
    const csv = await readFile(downloadPath, "utf8");
    expect(csv).toContain(invoiceNumber);
    expect(csv).toContain("250.00");
    const csvInvoiceRow = csv
      .split(/\r?\n/)
      .find((line) => line.includes(invoiceNumber));
    if (!csvInvoiceRow) throw new Error("The invoice row was missing from CSV.");
    const csvCells = csvInvoiceRow.split(",");
    expect(csvCells[2]).toBe(`'${partyName}`);
    expect(csvCells[3]).toBe(invoiceNumber);
    expect(csvCells[5]).toBe("250.00");

    await page.goto(
      `${appBaseUrl()}/reports/trial-balance?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    const trialBalanceTotal = page.getByRole("row").last();
    await expect(trialBalanceTotal.getByRole("cell").nth(6)).toContainText(
      "250.00",
    );
    await expect(trialBalanceTotal.getByRole("cell").nth(7)).toContainText(
      "250.00",
    );
    await page.getByRole("button", { name: "Export" }).click();
    const trialBalanceDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const trialBalanceDownload = await trialBalanceDownloadPromise;
    const trialBalanceCsvPath = await trialBalanceDownload.path();
    if (!trialBalanceCsvPath) {
      throw new Error("The Trial balance CSV download has no local path.");
    }
    const trialBalanceCsv = await readFile(trialBalanceCsvPath, "utf8");
    expect(trialBalanceCsv).toContain(partyName);
    const partyBalanceRow = trialBalanceCsv
      .split(/\r?\n/)
      .find((line) => line.includes(partyName));
    if (!partyBalanceRow) {
      throw new Error("The customer balance row was missing from Trial balance CSV.");
    }
    expect(partyBalanceRow).toContain("250.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "trial-balance.png",
      ),
      fullPage: true,
    });

    await page.goto(
      `${appBaseUrl()}/reports/profit-loss?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    await expect(
      page.getByRole("row").filter({ hasText: "Total Income" }),
    ).toContainText("250.00");
    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      };
    });
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "Did I make money?", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("row").filter({ hasText: "Total Income" }),
    ).toContainText("250.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "profit-loss-print.png",
      ),
      fullPage: true,
    });
    await page.emulateMedia({ media: "screen" });
    await page.getByRole("button", { name: "Export" }).click();
    const profitLossDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const profitLossDownload = await profitLossDownloadPromise;
    const profitLossCsvPath = await profitLossDownload.path();
    if (!profitLossCsvPath) {
      throw new Error("The P&L CSV download has no local path.");
    }
    const profitLossCsv = await readFile(profitLossCsvPath, "utf8");
    expect(profitLossCsv).toContain("Did I make money?");
    const totalIncomeRow = profitLossCsv
      .split(/\r?\n/)
      .find((line) => line.startsWith("Total Income,"));
    if (!totalIncomeRow) {
      throw new Error("The total income row was missing from P&L CSV.");
    }
    expect(totalIncomeRow).toContain("250.00");

    await page.goto(
      `${appBaseUrl()}/reports/balance-sheet?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    await expect(
      page.getByRole("row").filter({ hasText: "Total Assets" }),
    ).toContainText("250.00");
    await expect(
      page.getByRole("row").filter({ hasText: "Total Liabilities and capital" }),
    ).toContainText("250.00");
    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      };
    });
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "What you own and owe", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("row").filter({ hasText: "Total Assets" }),
    ).toContainText("250.00");
    await expect(
      page.getByRole("row").filter({ hasText: "Total Liabilities and capital" }),
    ).toContainText("250.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "balance-sheet-print.png",
      ),
    });
    await page.emulateMedia({ media: "screen" });

    await page.getByRole("button", { name: "Export" }).click();
    const balanceSheetDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const balanceSheetDownload = await balanceSheetDownloadPromise;
    const balanceSheetPath = await balanceSheetDownload.path();
    if (!balanceSheetPath) {
      throw new Error("The balance-sheet CSV download has no local path.");
    }
    const balanceSheetCsv = await readFile(balanceSheetPath, "utf8");
    expect(balanceSheetCsv).toContain("What you own and owe");
    expect(balanceSheetCsv).toContain("Total Assets,250.00");
    expect(balanceSheetCsv).toContain("Total Liabilities and capital,250.00");

    await page.goto(
      `${appBaseUrl()}/reports/trial-balance?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      };
    });
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "Account balances check", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("row").last()).toContainText("250.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "trial-balance-print.png",
      ),
      fullPage: true,
    });
    await page.emulateMedia({ media: "screen" });

    await page.goto(
      `${appBaseUrl()}/reports/trial-balance?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    await page.getByRole("link", { name: partyName, exact: true }).click();
    await expect(page).toHaveURL(
      /\/reports\/ledger\?period=custom&from=2026-04-01&to=2027-03-31&account=/,
    );
    await page.getByRole("combobox", { name: "Account" }).click();
    await page.getByRole("option", { name: partyName }).click();
    await expect(
      page.getByRole("combobox", { name: "Account" }),
    ).toContainText(partyName);
    await expect(page).toHaveURL(/account=[0-9a-f-]+/);
    await expect(page.getByRole("columnheader", { name: "Debit" })).toBeVisible();
    await page.getByRole("switch", { name: "Accounting view" }).click();
    await expect(page).toHaveURL(/view=simple/);
    await expect(page.getByRole("columnheader", { name: "Amount" })).toBeVisible();
    await expect(page.getByRole("table").last()).toContainText("250.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "ledger-drilldown.png",
      ),
      fullPage: true,
    });
    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      };
    });
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "Account history", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("table").last()).toContainText("250.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "ledger-print.png",
      ),
    });
    await page.emulateMedia({ media: "screen" });

    await page.getByRole("button", { name: "Export" }).click();
    const ledgerDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const ledgerDownload = await ledgerDownloadPromise;
    const ledgerCsvPath = await ledgerDownload.path();
    if (!ledgerCsvPath) {
      throw new Error("The ledger CSV download has no local path.");
    }
    const ledgerCsv = await readFile(ledgerCsvPath, "utf8");
    expect(ledgerCsv).toContain("Account history");
    expect(ledgerCsv).toContain(partyName);
    expect(ledgerCsv).toContain(voucherNumber);
    expect(ledgerCsv).toContain("250.00");

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=money-in`);
    await page.getByLabel("Who paid you?").click();
    await page.getByRole("option", { name: partyName }).click();
    await expect(
      page.getByText("Loading this party's open bills…"),
    ).toBeHidden({ timeout: 15_000 });
    const billRow = page.getByRole("row").filter({ hasText: invoiceNumber });
    await page.getByLabel("Amount").fill("50");
    await billRow.getByRole("textbox").fill("50");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);

    await page.goto(
      `${appBaseUrl()}/reports/cash-bank?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    const receiptRow = page.getByRole("row").filter({ hasText: partyName });
    await expect(receiptRow).toContainText("50.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "cash-bank.png",
      ),
      fullPage: true,
    });
    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      };
    });
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "Cash and bank book", level: 1 }),
    ).toBeVisible();
    await expect(receiptRow).toContainText("50.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "cash-bank-print.png",
      ),
    });
    await page.emulateMedia({ media: "screen" });

    await page.getByRole("button", { name: "Export" }).click();
    const cashBankDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const cashBankDownload = await cashBankDownloadPromise;
    const cashBankPath = await cashBankDownload.path();
    if (!cashBankPath) {
      throw new Error("The cash-and-bank CSV download has no local path.");
    }
    const cashBankCsv = await readFile(cashBankPath, "utf8");
    expect(cashBankCsv).toContain("Cash and bank book");
    const receiptCsvRow = cashBankCsv
      .split(/\r?\n/)
      .find((line) => line.includes(partyName));
    if (!receiptCsvRow) {
      throw new Error("The receipt row was missing from cash-and-bank CSV.");
    }
    const receiptCsvCells = receiptCsvRow.split(",");
    expect(receiptCsvCells[3]).toBe(`'${partyName}`);
    expect(receiptCsvCells[4]).toBe("50.00");

    await page.goto(
      `${appBaseUrl()}/reports/day-book?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    const dayBookTotal = page.getByRole("row").last();
    await expect(dayBookTotal.getByRole("cell").nth(5)).toContainText(
      "300.00",
    );
    await expect(dayBookTotal.getByRole("cell").nth(6)).toContainText(
      "300.00",
    );
    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      };
    });
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
    await expect(
      page.getByRole("heading", {
        name: "Everything entered today",
        level: 1,
      }),
    ).toBeVisible();
    await expect(dayBookTotal.getByRole("cell").nth(5)).toContainText(
      "300.00",
    );
    await expect(dayBookTotal.getByRole("cell").nth(6)).toContainText(
      "300.00",
    );
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "day-book-print.png",
      ),
    });
    await page.emulateMedia({ media: "screen" });

    await page.getByRole("button", { name: "Export" }).click();
    const dayBookDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const dayBookDownload = await dayBookDownloadPromise;
    const dayBookDownloadPath = await dayBookDownload.path();
    if (!dayBookDownloadPath) {
      throw new Error("The day-book CSV download has no local path.");
    }
    const dayBookCsv = await readFile(dayBookDownloadPath, "utf8");
    expect(dayBookCsv).toContain("Everything entered today");
    const dayBookTotalRow = dayBookCsv
      .split(/\r?\n/)
      .find((line) => line.includes(" vouchers,"));
    if (!dayBookTotalRow) {
      throw new Error("The day-book total row was missing from CSV.");
    }
    expect(dayBookTotalRow.match(/300\.00/g)).toHaveLength(2);

    await page.goto(
      `${appBaseUrl()}/reports/sales-register?period=custom&from=2026-04-01&to=2026-04-09`,
    );
    await expect(
      page.getByText("No figures for this period", { exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "empty-period.png",
      ),
      fullPage: true,
    });

    await page.getByRole("combobox", { name: "Period" }).click();
    await page.getByRole("option", { name: "This month" }).click();
    await expect(page).toHaveURL(/period=this_month&compare=0/);
    await page
      .getByRole("switch", { name: "Compare to previous period" })
      .click();
    await expect(page).toHaveURL(/period=this_month&compare=1/);
    await page.getByRole("combobox", { name: "Period" }).click();
    await page.getByRole("option", { name: "This financial year" }).click();
    await expect(page).toHaveURL(/period=this_fy&compare=1/);
    await page.getByRole("combobox", { name: "Period" }).click();
    await page.getByRole("option", { name: "This financial quarter" }).click();
    await expect(page).toHaveURL(/period=this_quarter&compare=1/);

    const supplierName = `QA report supplier ${randomUUID()}`;
    const billNumber = `PUR-${randomUUID().slice(0, 8)}`;
    await service.createParty(scope, {
      name: supplierName,
      partyType: "creditor",
    });
    await page.goto(`${appBaseUrl()}/vouchers/new?flow=purchase`);
    await page.getByLabel("Who did you buy from?").click();
    await page.getByRole("option", { name: supplierName }).click();
    await page.getByLabel("Date").fill("2026-04-12");
    await page.getByLabel("Supplier bill no.").fill(billNumber);
    const purchaseLine = page.getByRole("table").getByRole("row").nth(1);
    await purchaseLine.getByRole("textbox").nth(0).fill("QA report supplies");
    await purchaseLine.getByRole("textbox").nth(1).fill("1");
    await purchaseLine.getByRole("textbox").nth(2).fill("80");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);

    await page.goto(
      `${appBaseUrl()}/reports/purchase-register?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    const purchaseRow = page.getByRole("row").filter({ hasText: billNumber });
    await expect(purchaseRow).toContainText(supplierName);
    await expect(purchaseRow).toContainText("80.00");
    await page.getByRole("button", { name: "Export" }).click();
    const purchaseDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const purchaseDownload = await purchaseDownloadPromise;
    expect(purchaseDownload.suggestedFilename()).toMatch(
      /^purchase-register-.*\.csv$/,
    );
    const purchaseDownloadPath = await purchaseDownload.path();
    if (!purchaseDownloadPath) {
      throw new Error("The purchase register CSV was not saved.");
    }
    const purchaseCsv = await readFile(purchaseDownloadPath, "utf8");
    const purchaseCsvRow = purchaseCsv
      .split(/\r?\n/)
      .find((line) => line.includes(billNumber));
    if (!purchaseCsvRow) {
      throw new Error("The supplier bill row was missing from CSV.");
    }
    const purchaseCsvCells = purchaseCsvRow.split(",");
    expect(purchaseCsvCells[2]).toBe(supplierName);
    expect(purchaseCsvCells[3]).toBe(billNumber);
    expect(purchaseCsvCells[5]).toBe("80.00");

    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      };
    });
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "Purchase register", level: 1 }),
    ).toBeVisible();
    await expect(purchaseRow).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "purchase-register-print.png",
      ),
      fullPage: true,
    });
    await page.emulateMedia({ media: "screen" });
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "purchase-register.png",
      ),
      fullPage: true,
    });

    await page.goto(
      `${appBaseUrl()}/reports/payables?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    const outstandingPayable = page
      .getByRole("row")
      .filter({ hasText: billNumber });
    await expect(outstandingPayable).toContainText(supplierName);
    await expect(outstandingPayable).toContainText("80.00");
    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      };
    });
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "You owe suppliers", level: 1 }),
    ).toBeVisible();
    await expect(outstandingPayable).toContainText("80.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "payables-print.png",
      ),
    });
    await page.emulateMedia({ media: "screen" });

    await page.getByRole("button", { name: "Export" }).click();
    const payablesDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const payablesDownload = await payablesDownloadPromise;
    const payablesPath = await payablesDownload.path();
    if (!payablesPath) {
      throw new Error("The payables CSV download has no local path.");
    }
    const payablesCsv = await readFile(payablesPath, "utf8");
    expect(payablesCsv).toContain("You owe suppliers");
    expect(payablesCsv).toContain("Total,80.00,");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "payables.png",
      ),
      fullPage: true,
    });

    test.setTimeout(120_000);
    const capPeriod = {
      key: "custom" as const,
      from: "2026-04-01",
      to: "2027-03-31",
    };
    const capScope = {
      companyId: company.companyId,
      userId: session.userId,
      period: capPeriod,
    };
    const capParty = await service.createParty(capScope, {
      name: `QA cap customer ${randomUUID()}`,
      partyType: "debtor",
    });
    const accounts = await service.listAccounts(capScope);
    const sales = accounts.find((account) => account.name === "Sales Account");
    if (!sales) {
      throw new Error("The register-cap fixture has no Sales Account.");
    }

    await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      async (tx) => {
        for (let index = 1; index <= 500; index += 1) {
          await createAndPostVoucher(tx, {
            companyId: company.companyId,
            userId: session.userId,
            voucherType: "sales",
            date: "2026-04-15",
            isInvoice: true,
            partyName: capParty.name,
            referenceNo: `CAP-${index}`,
            lines: [
              {
                accountId: capParty.id,
                debit: "1.00",
                credit: "0.00",
                ledgerName: capParty.name,
                isParty: true,
              },
              {
                accountId: sales.id,
                debit: "0.00",
                credit: "1.00",
                ledgerName: sales.name,
              },
            ],
          });
        }
      },
    );

    await page.goto(
      `${appBaseUrl()}/reports/sales-register?period=custom&from=${capPeriod.from}&to=${capPeriod.to}`,
    );
    await expect(
      page.getByRole("heading", { name: "Sales register", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByText("Showing the first 500 of 501 documents.", {
        exact: true,
      }),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeSevenEvidenceDirectory(),
        "sales-register-row-cap.png",
      ),
    });
  } finally {
    await resetCompany(company.companyId);
  }
});
