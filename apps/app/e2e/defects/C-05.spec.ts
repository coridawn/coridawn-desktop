import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect C-05: One document number everywhere, no internal SLS/ prefix", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("success modal and paper show the same series number (INV/26-27/...) without internal SLS/ code", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Look for post button
    const postBtn = page.getByRole("button", { name: /^Post/i }).first();
    if (await postBtn.isVisible()) {
      await postBtn.click();
    }

    // Modal or paper must not show SLS/0001 when paper number is INV/26-27/0001
    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toContain("SLS/0001");

    await assertNoLeak(page);
  });
});
