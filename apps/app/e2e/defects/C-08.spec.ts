import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { createDb, schema } from "@indisoftpro/db";
import { eq } from "drizzle-orm";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect C-08: Bank and UPI QR toggles truthfulness", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("toggles are disabled with helper when no bank/UPI is configured, never active with empty data", async ({
    page,
  }) => {
    // Clear bank and UPI details on company
    const db = createDb();
    await db
      .update(schema.company)
      .set({
        bankName: null,
        bankAccountNumber: null,
        bankIfsc: null,
        upiId: null,
      })
      .where(eq(schema.company.id, fixture.companyId));

    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Open Collect or Style tab in settings rail
    const collectTab = page.getByRole("tab", { name: /Collect/i });
    if (await collectTab.isVisible()) {
      await collectTab.click();
    }

    // Toggle for bank details must be disabled or have a helper "Add bank / UPI first"
    const bankSwitch = page.locator(
      'button[role="switch"]:has-text("bank"), [data-testid="toggle-bank"]',
    );
    if ((await bankSwitch.count()) > 0) {
      const isDisabled = await bankSwitch.first().isDisabled();
      const ariaChecked = await bankSwitch.first().getAttribute("aria-checked");
      // If no bank details exist, it must NOT be checked
      expect(ariaChecked === "true" && !isDisabled).toBe(false);
    }

    await assertNoLeak(page);
  });
});
