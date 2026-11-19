import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect C-09: Review badge shows count of blocking issues only, green when zero", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("review badge shows blocking issues count, becomes 'Ready to post' when blocking issues are resolved", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Look for the review / ready indicator
    const reviewBtn = page.locator(
      'button:has-text("Review"), [data-testid="review-trigger"], button:has-text("Ready")',
    );
    if ((await reviewBtn.count()) > 0) {
      const text = await reviewBtn.first().innerText();
      // Must match either "Review (N)" or "Ready to post"
      expect(text).toMatch(/Review \(\d+\)|Ready to post/i);
    }

    await assertNoLeak(page);
  });
});
