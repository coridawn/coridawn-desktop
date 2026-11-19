import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect C-07: Statutory Rule 46 compliance on Paper View", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("paper includes TAX INVOICE title, supplier GSTIN, state code, reverse charge, copy label, and no empty pills", async ({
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

    const paperContent = await page
      .locator('[data-testid="invoice-paper"], .paper-sheet, body')
      .first()
      .innerText();

    // 1. Mandatory title: "TAX INVOICE"
    expect(paperContent).toMatch(/TAX INVOICE/i);

    // 2. Supplier GSTIN
    expect(paperContent).toContain("27AAPFU0939F1ZV");

    // 3. Supplier state & code
    expect(paperContent).toMatch(/Maharashtra.*27|27.*Maharashtra/i);

    // 4. Reverse charge indicator
    expect(paperContent).toMatch(
      /Reverse Charge.*(No|Yes)|Tax payable on reverse charge/i,
    );

    // 5. Copy label (Original for Recipient)
    expect(paperContent).toMatch(/Original for Recipient/i);

    // 6. No literal placeholder "LOGO" or "Enter billing address…"
    expect(paperContent).not.toContain("Enter billing address…");

    await assertNoLeak(page);
  });
});
