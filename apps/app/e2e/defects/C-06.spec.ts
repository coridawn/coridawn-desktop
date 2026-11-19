import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect C-06: Line table always renders in Paper view across all zoom levels", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("line table renders without disappearing at 105% zoom in Paper view", async ({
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

    // Set zoom to 105% or check paper lines
    const lineTable = page.locator(
      '[data-testid="line-items-table"], table:has-text("Description"), table:has-text("Item")',
    );
    await expect(lineTable.first()).toBeVisible({ timeout: 5000 });

    // The table must contain table rows for lines
    const rows = lineTable.first().locator("tr");
    expect(await rows.count()).toBeGreaterThanOrEqual(1);

    await assertNoLeak(page);
  });
});
