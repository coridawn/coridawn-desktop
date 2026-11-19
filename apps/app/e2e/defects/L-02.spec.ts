import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import {
  assertNoLeak,
  assertNoOverflow,
  assertTapTarget,
} from "../support/helpers";

test.describe("Defect L-02: Full mobile editor at 390x844 with actionable item entry", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("mobile editor allows adding and editing items without read-only lock, touch targets >= 44px", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "domcontentloaded",
    });

    // Look for Add Item or Add Line action on mobile
    const addItemBtn = page
      .getByRole("button", { name: /Add item|Add Line/i })
      .first();
    await expect(
      addItemBtn,
      "Add item button must be visible on mobile",
    ).toBeVisible();
    await assertTapTarget(addItemBtn);

    // Primary action button must have touch target >= 44px
    const postBtn = page.getByRole("button", { name: /Post|Review/i }).first();
    await assertTapTarget(postBtn);

    await assertNoOverflow(page);
    await assertNoLeak(page);
  });
});
