import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { createDb, schema } from "@indisoftpro/db";
import { randomUUID } from "node:crypto";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect Y-01: Truthful pay page without unverifiable claims or internal pricing leaks", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("pay page contains dynamic QR, seller GSTIN, and zero claims of 'RBI Compliant' or 'platform fee'", async ({
    page,
  }) => {
    const db = createDb();
    const token = randomUUID();

    const [vch] = await db
      .insert(schema.voucher)
      .values({
        companyId: fixture.companyId,
        voucherType: "sales_invoice",
        voucherNumber: "INV/26-27/0001",
        date: "2026-11-13",
        status: "posted",
        totalAmount: "53100.00",
        createdBy: "system-test",
      })
      .returning();

    await db.insert(schema.voucherPaymentLink).values({
      companyId: fixture.companyId,
      voucherId: vch?.id,
      voucherNumber: "INV/26-27/0001",
      externalLinkId: token,
      paymentUrl: `https://sandbox.cashfree.com/pay/${token}`,
      amount: "53100.00",
      status: "active",
      createdBy: "system-test",
    });

    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.goto(`${appUrl}/pay/${token}`, { waitUntil: "networkidle" });

    const bodyText = await page.locator("body").innerText();

    // 1. Unverifiable claims MUST be absent
    expect(bodyText).not.toMatch(/RBI Compliant/i);
    expect(bodyText).not.toMatch(/256-Bit/i);
    expect(bodyText).not.toMatch(/platform fee/i);

    // 2. Seller GSTIN must be present
    expect(bodyText).toContain(fixture.gstin);

    // 3. Dynamic QR canvas or image must be present
    const qrImage = page.locator(
      'img[alt*="QR" i], canvas, svg:has-text("QR")',
    );
    expect(await qrImage.count()).toBeGreaterThanOrEqual(1);

    await assertNoLeak(page);
  });
});
