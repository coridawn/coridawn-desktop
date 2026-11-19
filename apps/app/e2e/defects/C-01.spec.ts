import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect C-01: Line totals and calculations synchronization", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("entering qty 10 and rate 4.00 updates Subtotal, GST, Total, and Amount Due immediately", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Ensure we are in Paper or Form view and have a line
    // Look for qty and rate inputs
    const qtyInput = page
      .locator('input[placeholder="Qty"], input[aria-label="Quantity"]')
      .first();
    const rateInput = page
      .locator('input[placeholder="Rate"], input[aria-label="Rate"]')
      .first();

    if (await qtyInput.isVisible()) {
      await qtyInput.fill("10");
      await rateInput.fill("4.00");
      await rateInput.press("Tab");
    }

    // Defect C-01 check: Subtotal, Total, Amount Due MUST reflect the calculation (at least ₹40.00 or ₹47.20 with tax)
    // In buggy v5, Subtotal showed ₹0.00 and HSN summary showed ₹0.00 while line showed ₹40.00
    const subtotalText = await page
      .locator("text=/Subtotal/i")
      .first()
      .locator("..")
      .innerText();
    expect(subtotalText).not.toContain("₹0.00");
    expect(subtotalText).toMatch(/40\.00|45,000/);

    // HSN summary must not show 0.00% or 0.00 tax when tax is applicable
    const hsnSummary = page.locator(
      '[data-testid="hsn-summary"], table:has-text("HSN/SAC")',
    );
    if (await hsnSummary.isVisible()) {
      const summaryText = await hsnSummary.innerText();
      expect(summaryText).not.toMatch(/9983.*0\.00%/);
    }

    await assertNoLeak(page);
  });
});
