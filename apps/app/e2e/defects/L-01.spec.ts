import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak, assertNoOverflow } from "../support/helpers";

test.describe("Defect L-01: Paper canvas column never below 520px at 1366x768", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("paper canvas width is >= 520px on 1366x768 laptop viewport without horizontal overflow", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    const paperCanvas = page.getByTestId("voucher-paper").first();
    await expect(paperCanvas).toBeVisible({ timeout: 5000 });

    const box = await paperCanvas.boundingBox();
    expect(box, "Paper canvas bounding box").not.toBeNull();
    if (box) {
      expect(
        box.width,
        `Paper canvas width ${box.width}px is less than required 520px`,
      ).toBeGreaterThanOrEqual(520);
    }

    await assertNoOverflow(page);
    await assertNoLeak(page);
  });
});
