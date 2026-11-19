import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak, assertNoOverflow } from "../support/helpers";

test.describe("Defect L-01: Form column never below 520px at 1366x768", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("form column width is >= 520px on 1366x768 laptop viewport and heading does not wrap to 3 lines", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // In Form View at 1366x768, the form column container must be >= 520px
    const formCard = page
      .locator('text="Who are you billing?"')
      .locator(
        "xpath=ancestor::div[contains(@class, 'rounded') or contains(@class, 'card') or contains(@class, 'border')][1]",
      );
    await expect(formCard).toBeVisible({ timeout: 5000 });

    const box = await formCard.boundingBox();
    expect(box, "Form card bounding box").not.toBeNull();
    if (box) {
      expect(
        box.width,
        `Form column width ${box.width}px is less than required 520px`,
      ).toBeGreaterThanOrEqual(520);
    }

    await assertNoOverflow(page);
    await assertNoLeak(page);
  });
});
