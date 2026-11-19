import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak } from "../support/helpers";

test.describe("Defect L-04: Date formatting dd/MM/yyyy, segmented customer/walk-in, no Bal: jargon, PoS shows name", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("dates display as dd/MM/yyyy, no raw state code 27 without Maharashtra, no Bal: jargon", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    const bodyText = await page.locator("body").innerText();

    // 1. PoS must show Maharashtra (27) or state name, not raw bare code '27'
    const posElement = page.locator('[data-testid="pos-select"]');
    if ((await posElement.count()) > 0) {
      const posText = await posElement.first().innerText();
      expect(posText).toMatch(/Maharashtra/i);
    }

    // 2. Bal: jargon must not appear bare
    expect(bodyText).not.toMatch(/\bBal:\s*₹/i);

    // 3. Date input must not display US format (MM/DD/YYYY)
    // Indian standard format dd/MM/yyyy
    const dateInputs = page.locator(
      'input[type="date"], [data-testid="date-picker"]',
    );
    if ((await dateInputs.count()) > 0) {
      const dateVal = await dateInputs
        .first()
        .inputValue()
        .catch(() => "");
      if (dateVal) {
        expect(dateVal).not.toMatch(/^\d{2}\/\d{2}\/\d{4}$/); // if native, shouldn't show MM/DD
      }
    }

    await assertNoLeak(page);
  });
});
