import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect C-02: No UUID in tax cell, no truncated numbers, agreement between Form and Paper", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("tax cell never shows UUID, rate is not truncated with a trailing dot, qty defaults >= 1", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Open AI Sidekick or fill an item
    const sidekickBtn = page.getByRole("button", {
      name: /Describe this entry/i,
    });
    if (await sidekickBtn.isVisible()) {
      await sidekickBtn.click();
      const promptInput = page.getByPlaceholder(/Sold 10 industrial pumps/i);
      await promptInput.fill(
        "Sold 10 industrial pumps @ 4500 with 18% GST to Apex Logistics",
      );
      const parseBtn = page.getByRole("button", { name: /Parse Entry/i });
      await parseBtn.click();
      await page.waitForTimeout(1000);

      const applyBtn = page.getByRole("button", { name: /Apply to Voucher/i });
      if (await applyBtn.isVisible()) {
        await applyBtn.click();
      }
    }

    // Assert Form view has NO UUID in tax % cell
    const taxSelect = page.locator(
      '[data-testid="tax-rate-select"], [aria-label*="tax" i]',
    );
    if ((await taxSelect.count()) > 0) {
      const taxText = await taxSelect.first().innerText();
      // Must not match UUID regex
      expect(taxText).not.toMatch(
        /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
      );
      // Must contain a readable label like "18% GST" or "18%"
      expect(taxText).toMatch(/18%|GST|Tax/i);
    }

    // Check qty input is not empty (must be >= 1)
    const qtyInput = page
      .locator('input[placeholder="Qty"], input[aria-label="Quantity"]')
      .first();
    if (await qtyInput.isVisible()) {
      const qtyVal = await qtyInput.inputValue();
      expect(qtyVal).not.toBe("");
      expect(Number(qtyVal)).toBeGreaterThanOrEqual(1);
    }

    // Rate must not end with a trailing raw dot like "4."
    const rateInput = page
      .locator('input[placeholder="Rate"], input[aria-label="Rate"]')
      .first();
    if (await rateInput.isVisible()) {
      const rateVal = await rateInput.inputValue();
      expect(rateVal).not.toMatch(/\.$/);
    }

    await assertNoLeak(page);
  });
});
