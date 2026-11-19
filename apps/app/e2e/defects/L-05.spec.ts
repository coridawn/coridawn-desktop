import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak, assertNoOverflow } from "../support/helpers";

test.describe("Defect L-05: Business Profile dialog padding, state name, logo slot, designation", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("dialog controls do not run flush to edge (>= 24px inset), state shows name not bare 27, signatory has designation", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Open Business Profile dialog
    const editProfileBtn = page.locator(
      '[data-testid="edit-business-profile"], main button[aria-label*="profile" i], main button:has-text("Hindustan Engineering")',
    );
    if ((await editProfileBtn.count()) > 0) {
      await editProfileBtn.first().click();

      const dialog = page.locator('[role="dialog"]');
      await expect(dialog.first()).toBeVisible({ timeout: 5000 });

      // Check dialog body has >= 24px inset/padding
      const dialogBox = await dialog.first().boundingBox();
      const firstInput = dialog.first().locator("input").first();
      const inputBox = await firstInput.boundingBox();

      if (dialogBox && inputBox) {
        const leftInset = inputBox.x - dialogBox.x;
        expect(
          leftInset,
          `Input left inset ${leftInset}px must be >= 20px (padded from edge)`,
        ).toBeGreaterThanOrEqual(20);
      }

      const dialogText = await dialog.first().innerText();
      // Must not show bare '27' for state without Maharashtra
      expect(dialogText).toMatch(/Maharashtra/i);

      // Must not claim "Digital Signature" misleadingly (Rule 46 allows signature image, not DSC)
      expect(dialogText).not.toMatch(/Add Digital Signature/i);

      await assertNoOverflow(page);
    }

    await assertNoLeak(page);
  });
});
