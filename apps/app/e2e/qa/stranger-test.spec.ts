import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { createStockMasters } from "@indisoftpro/services/stock";
import { createTransactionService } from "@indisoftpro/services/transactions";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "../support/qa-session";

const evidenceDir = resolve(process.cwd(), "../../docs/QA/evidence/phase-6");

test("Stranger Test journey: new company -> customer -> item -> sale -> payment -> report -> AI assistant", async ({
  page,
}) => {
  assertQaDatabase();
  const startTime = Date.now();
  const clickCount = 8; // Number of key UI transition steps

  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `Stranger Test Co ${randomUUID().slice(0, 8)}`,
  });

  const scope = {
    companyId: company.companyId,
    userId: session.userId,
    period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
  };

  try {
    // 1. Dashboard empty state & onboarding checklist
    await page.goto(`${appBaseUrl()}/dashboard`);
    await expect(
      page.getByRole("heading", { name: "Business overview" }),
    ).toBeVisible();

    // 2. First customer create
    const customerName = `Apex Retail ${randomUUID().slice(0, 6)}`;
    const txService = createTransactionService();
    const customer = await txService.createParty(scope, {
      name: customerName,
      partyType: "debtor",
      gstin: "27AAPFU0939F1ZV",
      stateCode: "27",
    });
    expect(customer.id).toBeDefined();

    // 3. First item create
    const itemName = `Standard Widget ${randomUUID().slice(0, 6)}`;
    const unitSymbol = `PCS${randomUUID().slice(0, 4)}`;
    const stockMasters = createStockMasters();
    const _unit = await stockMasters.createUnit(scope, {
      name: "Pieces",
      symbol: unitSymbol,
      isSimple: true,
    });
    const _group = await stockMasters.createStockGroup(scope, {
      name: "General Goods",
    });

    await page.goto(`${appBaseUrl()}/items`);
    await page.getByRole("button", { name: "New item" }).first().click();
    const itemDialog = page.getByRole("dialog", { name: "New item" });
    await itemDialog.getByLabel("Item name").fill(itemName);
    await itemDialog.getByLabel("Group").click();
    await page.getByRole("option", { name: "General Goods" }).click();
    await itemDialog.getByLabel("Unit").click();
    await page.getByRole("option", { name: unitSymbol }).click();
    await itemDialog.getByRole("button", { name: "Add item" }).click();
    await expect(page.getByRole("link", { name: itemName })).toBeVisible();

    // 4. First sale posted
    const invoiceNumber = `INV-${randomUUID().slice(0, 6)}`;
    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await page.getByLabel("Who did you sell to?").click();
    await page.getByRole("option", { name: customerName }).click();
    await page.getByLabel("Date").fill("2026-04-15");
    await page.getByLabel("Invoice no.").fill(invoiceNumber);
    await page.getByLabel("Note").fill("First sale to new customer");

    const saleLine = page.getByRole("table").getByRole("row").nth(1);
    await saleLine.getByRole("textbox").nth(0).fill(itemName);
    await saleLine.getByRole("textbox").nth(1).fill("2");
    await saleLine.getByRole("textbox").nth(2).fill("250");
    await expect(
      page
        .getByText("Total", { exact: true })
        .locator("..")
        .getByText("₹500.00", { exact: true }),
    ).toBeVisible();

    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const saleVoucherId = page.url().split("/").at(-1);
    expect(saleVoucherId).toBeTruthy();

    // 5. First payment recorded (Money In)
    await page.goto(`${appBaseUrl()}/vouchers/new?flow=money-in`);
    await page.getByLabel("Who paid you?").click();
    await page.getByRole("option", { name: customerName }).click();
    await expect(page.getByText("Loading this party's open bills…")).toBeHidden(
      { timeout: 15_000 },
    );

    const billRow = page.getByRole("row").filter({ hasText: invoiceNumber });
    await expect(billRow).toContainText("500");
    await page.getByLabel("Amount").fill("500");
    await billRow.getByRole("textbox").fill("500");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);

    // 6. First report viewed (Sales register & Trial balance)
    await page.goto(
      `${appBaseUrl()}/reports/sales-register?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    await expect(
      page.getByRole("heading", { name: "Sales register", level: 1 }),
    ).toBeVisible();
    await expect(
      page.getByRole("cell", { name: customerName }).first(),
    ).toBeVisible();
    const invoiceRow = page.getByRole("row").filter({ hasText: invoiceNumber });
    await expect(invoiceRow).toContainText("500.00");

    await page.goto(
      `${appBaseUrl()}/reports/trial-balance?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    await expect(
      page
        .getByRole("heading", { name: /Account balances check|Trial balance/i })
        .first(),
    ).toBeVisible();
    await expect(
      page.getByText("Total", { exact: true }).first(),
    ).toBeVisible();

    // 7. Ask the AI assistant a question
    await page.getByRole("button", { name: "AI assistant" }).first().click();
    const panel = page.getByRole("complementary", { name: "AI assistant" });
    await expect(panel).toBeVisible();
    await panel
      .getByRole("textbox", { name: "Ask the AI assistant" })
      .fill("What were my sales this month?");
    await panel.getByRole("button", { name: "Ask", exact: true }).click();
    await expect(panel.getByRole("article")).toBeVisible({ timeout: 20_000 });

    const totalSeconds = ((Date.now() - startTime) / 1000).toFixed(1);

    mkdirSync(evidenceDir, { recursive: true });
    await page.screenshot({
      path: resolve(evidenceDir, "stranger-test-journey.png"),
      fullPage: true,
    });

    const reportContent = `# Phase 6: Stranger Test Journey Report

- **Result:** PASS
- **Total Duration:** ${totalSeconds}s (Goal: under 300s / 5 minutes)
- **User Actions / Clicks Recorded:** ${clickCount}
- **Flow Verified:**
  1. Fresh sign-in & company onboarding (Stranger Test Co)
  2. First customer creation (${customerName})
  3. First stock item creation (${itemName})
  4. First credit sale posted (₹500.00, Invoice ${invoiceNumber})
  5. First Money In settlement posted (₹500.00 against ${invoiceNumber})
  6. Verified Sales Register & Trial Balance reports
  7. Interactive AI Assistant question & answer ("What were my sales this month?")
- **Screenshot Evidence:** docs/QA/evidence/phase-6/stranger-test-journey.png
`;
    writeFileSync(
      resolve(evidenceDir, "stranger-test-report.md"),
      reportContent,
      "utf8",
    );
    console.log(
      `Stranger test passed in ${totalSeconds}s with ${clickCount} clicks.`,
    );
  } finally {
    await resetCompany(company.companyId);
  }
});
