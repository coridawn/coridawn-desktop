import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, withTenantTx } from "@indisoftpro/db";
import { createGstService } from "@indisoftpro/services/gst";
import { createTransactionService } from "@indisoftpro/services/transactions";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  ensurePhaseThreeEightEvidenceDirectory,
  resetCompany,
  signInAs,
} from "../support/qa-session";

test("mock e-invoice generation and cancellation stay visibly non-filed", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Mock E-Invoice ${randomUUID()}`,
    gstin: "27AAPFU0939F1ZV",
    state: "27",
  });

  try {
    const partyName = `QA invoice customer ${randomUUID()}`;
    const invoiceNumber = `MOCK-${randomUUID().slice(0, 8)}`;
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const transactions = createTransactionService();
    await transactions.createParty(scope, {
      name: partyName,
      partyType: "debtor",
    });
    await createGstService().saveSettings(scope, {
      einvoiceApplicable: true,
      einvoiceThreshold: null,
      ewayApplicable: false,
      ewayThreshold: null,
      thresholdSource: null,
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await page.getByLabel("Who did you sell to?").click();
    await page.getByRole("option", { name: partyName }).click();
    await page.getByLabel("Date").fill("2026-04-10");
    await page.getByLabel("Invoice no.").fill(invoiceNumber);
    const saleLine = page.getByRole("table").getByRole("row").nth(1);
    await saleLine.getByRole("textbox").nth(0).fill("QA invoice service");
    await saleLine.getByRole("textbox").nth(1).fill("1");
    await saleLine.getByRole("textbox").nth(2).fill("125");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const voucherId = page.url().split("/").at(-1);
    if (!voucherId) throw new Error("The QA invoice has no voucher id.");
    const voucherNumber = await page
      .getByRole("heading", { level: 1 })
      .textContent();
    if (!voucherNumber)
      throw new Error("The QA invoice has no voucher number.");

    await withTenantTx(createSql(), company.companyId, session.userId, (tx) =>
      tx.execute(sql`
          INSERT INTO e_invoice (
            company_id, voucher_id, status, provider, error, payload
          )
          VALUES (
            ${company.companyId}::uuid,
            ${voucherId}::uuid,
            'failed',
            'mock',
            'QA simulated provider outage',
            '{}'::jsonb
          )
        `),
    );
    await page.reload();

    const documents = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Tax documents" }) });
    await expect(documents.getByText("Failed", { exact: true })).toBeVisible();
    await expect(
      documents.getByText("QA simulated provider outage"),
    ).toBeVisible();
    await documents.getByRole("button", { name: "Retry e-invoice" }).click();
    await expect(
      documents.getByText("Generated", { exact: true }),
    ).toBeVisible();
    await expect(
      documents.getByText("MOCK", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      documents.getByRole("img", { name: "Mock e-invoice QR" }),
    ).toBeVisible();
    await expect(
      documents.getByText("Sandbox. Not filed with the government."),
    ).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeEightEvidenceDirectory(),
        "mock-einvoice-generated.png",
      ),
      fullPage: true,
    });

    const generated = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          status: string;
          provider: string;
          irn: string | null;
          error: string | null;
        }>(sql`
          SELECT status, provider, irn, error
          FROM e_invoice
          WHERE company_id = ${company.companyId}::uuid
            AND voucher_id = ${voucherId}::uuid
        `),
    );
    expect(generated).toHaveLength(1);
    expect(generated[0]).toMatchObject({
      status: "generated",
      provider: "mock",
      error: null,
    });
    expect(generated[0]?.irn).toBeTruthy();

    await documents.getByRole("button", { name: "Cancel e-invoice" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Reason").fill("QA-only cancellation exercise");
    await dialog.getByRole("button", { name: "Cancel e-invoice" }).click();
    await expect(
      documents.getByText("Cancelled", { exact: true }),
    ).toBeVisible();
    await expect(documents.getByText("MOCK", { exact: true })).toBeVisible();
    await expect(
      documents.getByText("Cancelled: QA-only cancellation exercise"),
    ).toBeVisible();

    const cancelled = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          status: string;
          provider: string;
          irn: string | null;
          cancel_reason: string | null;
        }>(sql`
          SELECT status, provider, irn, cancel_reason
          FROM e_invoice
          WHERE company_id = ${company.companyId}::uuid
            AND voucher_id = ${voucherId}::uuid
        `),
    );
    expect(cancelled).toEqual([
      {
        status: "cancelled",
        provider: "mock",
        irn: generated[0]?.irn,
        cancel_reason: "QA-only cancellation exercise",
      },
    ]);

    await page.goto(
      `${appBaseUrl()}/gst/e-invoices?period=custom&from=2026-04-01&to=2027-03-31`,
    );
    const invoiceRow = page.getByRole("row").filter({ hasText: voucherNumber });
    await expect(
      invoiceRow.getByText("Cancelled", { exact: true }),
    ).toBeVisible();
    await expect(invoiceRow.getByText("MOCK", { exact: true })).toBeVisible();
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeEightEvidenceDirectory(),
        "mock-einvoice-queue.png",
      ),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});

test("e-invoice generation explains a missing seller GSTIN without creating a record", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Missing GSTIN ${randomUUID()}`,
    state: "27",
  });

  try {
    const partyName = `QA invoice customer ${randomUUID()}`;
    const invoiceNumber = `INVALID-${randomUUID().slice(0, 8)}`;
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const transactions = createTransactionService();
    await transactions.createParty(scope, {
      name: partyName,
      partyType: "debtor",
    });
    await createGstService().saveSettings(scope, {
      einvoiceApplicable: true,
      einvoiceThreshold: null,
      ewayApplicable: false,
      ewayThreshold: null,
      thresholdSource: null,
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await page.getByLabel("Who did you sell to?").click();
    await page.getByRole("option", { name: partyName }).click();
    await page.getByLabel("Date").fill("2026-04-10");
    await page.getByLabel("Invoice no.").fill(invoiceNumber);
    const saleLine = page.getByRole("table").getByRole("row").nth(1);
    await saleLine.getByRole("textbox").nth(0).fill("QA validation service");
    await saleLine.getByRole("textbox").nth(1).fill("1");
    await saleLine.getByRole("textbox").nth(2).fill("125");
    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const voucherId = page.url().split("/").at(-1);
    if (!voucherId) throw new Error("The QA invoice has no voucher id.");

    const documents = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Tax documents" }) });
    await expect(
      documents.getByRole("button", { name: "Generate e-invoice" }),
    ).toBeVisible();
    await documents.getByRole("button", { name: "Generate e-invoice" }).click();
    await expect(
      documents.getByText("The company GSTIN is missing."),
    ).toBeVisible();
    await expect(
      documents.getByRole("button", { name: "Generate e-invoice" }),
    ).toBeVisible();

    const records = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count
          FROM e_invoice
          WHERE company_id = ${company.companyId}::uuid
            AND voucher_id = ${voucherId}::uuid
        `),
    );
    expect(records[0]?.count).toBe("0");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeEightEvidenceDirectory(),
        "einvoice-missing-seller-gstin.png",
      ),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});
