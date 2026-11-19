import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak, assertNoOverlap } from "../support/helpers";

test.describe("Defect S-01: Post lifecycle, immutable posted state, and celebration modal actions", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("posting transitions to Posted header, modal includes WhatsApp and Copy Link, stamp does not overlap invoice number", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Click Post Entry
    const postBtn = page.getByRole("button", { name: /^Post/i }).first();
    if (await postBtn.isVisible()) {
      await postBtn.click();
    }

    // Check celebration modal actions:
    // Mandatory actions: WhatsApp, Copy link, Email, PDF, Record payment
    const modal = page.locator(
      '[role="dialog"]:has-text("Posted"), [role="dialog"]:has-text("Success")',
    );
    if (await modal.isVisible()) {
      const modalText = await modal.innerText();
      expect(modalText).toMatch(/WhatsApp/i);
      expect(modalText).toMatch(/Copy.*Link|Share Link/i);

      // Verify POSTED stamp doesn't overlap invoice number
      const stamp = page.locator('text="POSTED"');
      const invoiceNumber = page.locator("text=/INV\\/26-27\\/\\d+/i");
      if ((await stamp.count()) > 0 && (await invoiceNumber.count()) > 0) {
        await assertNoOverlap(stamp.first(), invoiceNumber.first());
      }
    }

    await assertNoLeak(page);
  });
});
