import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak, assertNoOverflow } from "../support/helpers";

const FLOWS = [
  {
    id: "sale",
    name: "Sales Invoice",
    type: "sale",
    defaultTitle: "TAX INVOICE",
  },
  {
    id: "purchase",
    name: "Purchase Bill",
    type: "purchase",
    defaultTitle: "PURCHASE BILL",
  },
  {
    id: "sale-return",
    name: "Credit Note",
    type: "sale-return",
    defaultTitle: "CREDIT NOTE",
  },
  {
    id: "purchase-return",
    name: "Debit Note",
    type: "purchase-return",
    defaultTitle: "DEBIT NOTE",
  },
  {
    id: "money-in",
    name: "Receipt Voucher",
    type: "money-in",
    defaultTitle: "RECEIPT VOUCHER",
  },
  {
    id: "money-out",
    name: "Payment Voucher",
    type: "money-out",
    defaultTitle: "PAYMENT VOUCHER",
  },
  {
    id: "adjustment",
    name: "Journal Voucher",
    type: "adjustment",
    defaultTitle: "JOURNAL VOUCHER",
  },
  {
    id: "transfer",
    name: "Contra Voucher",
    type: "transfer",
    defaultTitle: "CONTRA VOUCHER",
  },
] as const;

test.describe("Phase R11: Voucher Type Matrix Across Form Factors", () => {
  test.setTimeout(45000);
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  for (const flow of FLOWS) {
    test(`R11-DESKTOP: ${flow.name} (${flow.id}) loads cleanly at 1366x768 without overflow`, async ({
      page,
    }) => {
      const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
      await page.setViewportSize({ width: 1366, height: 768 });

      const res = await page.goto(`${appUrl}/vouchers/new?type=${flow.type}`, {
        waitUntil: "domcontentloaded",
      });
      expect(res?.status()).toBe(200);
      await page
        .locator("main")
        .first()
        .waitFor({ state: "visible", timeout: 15000 });

      // Verify no leak & no horizontal scrollbar overflow
      await assertNoLeak(page);
      await assertNoOverflow(page);

      // Verify page/document title or header exists
      const hasHeading = await page
        .locator("h1, h2, [data-testid='document-title']")
        .first()
        .isVisible();
      expect(hasHeading).toBe(true);

      // Verify post button is present and visible
      const postBtn = page
        .locator("button:visible")
        .filter({ hasText: /Post|Save/i })
        .first();
      await expect(postBtn).toBeVisible();
    });

    test(`R11-MOBILE: ${flow.name} (${flow.id}) renders actionable layout at 390x844 without overflow`, async ({
      page,
    }) => {
      const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
      await page.setViewportSize({ width: 390, height: 844 });

      const res = await page.goto(`${appUrl}/vouchers/new?type=${flow.type}`, {
        waitUntil: "domcontentloaded",
      });
      expect(res?.status()).toBe(200);
      await page
        .locator("main")
        .first()
        .waitFor({ state: "visible", timeout: 15000 });

      await assertNoLeak(page);
      await assertNoOverflow(page);

      // Verify touch actionability on mobile (save/post action in bottom bar reachable)
      const actionBtn = page
        .locator("div.fixed.bottom-0 button:visible, button:visible")
        .filter({ hasText: /Post|Save/i })
        .first();
      await expect(actionBtn).toBeVisible();
    });
  }
});
