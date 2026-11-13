import { expect, test } from "@playwright/test";
import { setupQaCompany, teardownQaCompany, type QaCompanyFixture } from "../support/qa-company-setup";
import { createDb, schema } from "@indisoftpro/db";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect C-04: Pay page reads exact server-computed outstanding amount", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("pay page matches voucher total of ₹47.00 and does not show fabricated ₹53,100.00", async ({
    page,
  }) => {
    const db = createDb();
    const token = randomUUID();

    // Create a voucher with total amount 47.00
    const [vch] = await db
      .insert(schema.voucher)
      .values({
        companyId: fixture.companyId,
        voucherType: "sales_invoice",
        voucherNumber: "INV/26-27/0047",
        date: "2026-11-13",
        status: "posted",
        totalAmount: "47.00",
        createdBy: "system-test",
      })
      .returning();

    await db.insert(schema.voucherPaymentLink).values({
      companyId: fixture.companyId,
      voucherId: vch?.id,
      voucherNumber: "INV/26-27/0047",
      externalLinkId: token,
      paymentUrl: `https://sandbox.cashfree.com/pay/${token}`,
      amount: "47.00",
      status: "active",
      createdBy: "system-test",
    });

    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.goto(`${appUrl}/pay/${token}`, { waitUntil: "networkidle" });

    // Pay page MUST show ₹47.00 and NEVER show ₹53,100.00
    const bodyText = await page.locator("body").innerText();
    expect(bodyText).toContain("47.00");
    expect(bodyText).not.toContain("53,100.00");

    await assertNoLeak(page);
  });
});
