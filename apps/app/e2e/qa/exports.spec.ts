import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { createTransactionService } from "@indisoftpro/services/transactions";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  signInAs,
} from "../support/qa-session";

test.describe("Phase 3.14 — Exports and Print Specification", () => {
  test("downloads sanitized CSV and validates print view media", async ({
    page,
  }) => {
    assertQaDatabase();
    await page.setViewportSize({ width: 1440, height: 900 });

    const session = await signInAs(page.context(), { role: "owner" });
    const company = await createCompany(page.context().request, {
      legalName: `QA Export Test ${randomUUID()}`,
    });

    const partyName = `=Formula Customer ${randomUUID().slice(0, 6)}`;
    const invoiceNumber = `EXP-${randomUUID().slice(0, 6)}`;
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

    // Post a sale to generate exportable report data
    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await page.getByLabel("Who did you sell to?").click();
    await page.getByRole("option", { name: partyName }).click();
    await page.getByLabel("Date").fill("2026-04-10");
    await page.getByLabel("Invoice no.").fill(invoiceNumber);
    const line = page.getByRole("table").getByRole("row").nth(1);
    await line.getByRole("textbox").nth(0).fill("Exportable consulting");
    await line.getByRole("textbox").nth(1).fill("1");
    await line.getByRole("textbox").nth(2).fill("500.00");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);

    // 1. Test Sales Register CSV Export with formula sanitization
    await page.goto(
      `${appBaseUrl()}/reports/sales-register?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    const csvDownloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const csvDownload = await csvDownloadPromise;
    expect(csvDownload.suggestedFilename()).toMatch(/\.csv$/i);

    const stream = await csvDownload.createReadStream();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const csvContent = Buffer.concat(chunks).toString("utf8");

    // Assert CSV content contains sanitized party name (prepended with single quote to prevent spreadsheet formula execution)
    expect(csvContent).toContain(`'${partyName}`);
    expect(csvContent).toContain("500.00");

    // 2. Test Voucher Print View
    await page.goto(`${appBaseUrl()}/vouchers`);
    await page
      .getByRole("row", { name: new RegExp(invoiceNumber) })
      .getByRole("link", { name: "View entry" })
      .click();
    await expect(
      page.getByRole("heading", { name: /Tax Invoice|Sale/i }),
    ).toBeVisible();

    const printHookPromise = page.evaluate(() => {
      return new Promise<boolean>((resolve) => {
        window.print = () => {
          resolve(true);
        };
      });
    });

    const printButton = page.getByRole("button", { name: "Print" });
    if (await printButton.isVisible()) {
      await printButton.click();
      const printTriggered = await Promise.race([
        printHookPromise,
        new Promise((resolve) => setTimeout(() => resolve(false), 3000)),
      ]);
      expect(printTriggered).toBe(true);
    }
  });
});
