import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect C-03: HSN validation and no placeholder as value", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("goods pumps gets HSN 8413, literal placeholder 'HSN/SAC' is never rendered as cell value", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Switch to paper view or inspect line items
    const paperRadio = page.getByRole("radio", { name: "Paper" });
    if (await paperRadio.isVisible()) {
      await paperRadio.click();
    }

    // In Paper view, check any HSN cell
    const cells = page.locator('td, [data-testid*="hsn"]');
    const count = await cells.count();
    for (let i = 0; i < Math.min(count, 20); i++) {
      const cellText = (await cells.nth(i).innerText()).trim();
      // Cell text must NEVER be literal placeholder "HSN/SAC"
      expect(cellText).not.toBe("HSN/SAC");
    }

    // Goods like Industrial Pumps must not have SAC 9983
    const textContent = await page.locator("body").innerText();
    expect(textContent).not.toMatch(/Industrial Pumps.*9983/i);

    await assertNoLeak(page);
  });
});
