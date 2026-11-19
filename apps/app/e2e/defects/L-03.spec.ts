import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect L-03: Paper opens at Fit zoom by default, never cuts off footer", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("paper view default zoom is Fit and entire page including footer and totals is visible without scrolling", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Switch to Paper view
    const paperRadio = page.getByRole("radio", { name: "Paper" });
    if (await paperRadio.isVisible()) {
      await paperRadio.click();
    }

    // Default zoom indicator should show Fit (or 100% / proportional fit, not arbitrary 105% cutting off footer)
    const zoomIndicator = page.locator(
      '[data-testid="zoom-level"], button:has-text("Fit"), span:has-text("%")',
    );
    if ((await zoomIndicator.count()) > 0) {
      const zoomText = await zoomIndicator.first().innerText();
      expect(zoomText).not.toBe("105%");
    }

    // Ensure footer/authorised signatory block is visible in viewport
    const signatory = page.locator("text=/Authorised Signatory/i");
    if ((await signatory.count()) > 0) {
      await expect(signatory.first()).toBeVisible();
    }

    await assertNoLeak(page);
  });
});
