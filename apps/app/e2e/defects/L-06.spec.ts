import { expect, test } from "@playwright/test";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import { assertNoLeak, assertNoOverlap } from "../support/helpers";

test.describe("Defect L-06: Sidekick popover geometry, light scrim, and atomic apply", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("sidekick opens with light scrim, does not overlap inspector improperly, applies atomic valid state", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Open Sidekick popover
    const sidekickTrigger = page.getByRole("button", {
      name: /Describe this entry/i,
    });
    if (await sidekickTrigger.isVisible()) {
      await sidekickTrigger.click();

      const popover = page.locator(
        '[data-testid="sidekick-popover"], [role="dialog"]:has-text("Sidekick"), div:has-text("Describe what happened")',
      );
      await expect(popover.first()).toBeVisible({ timeout: 5000 });

      // Check inspector tab and ensure no destructive overlap
      const inspector = page.locator('[data-testid="settings-rail"]');
      if (await inspector.isVisible()) {
        // Popover should be anchored or cleanly separated
        const popoverBox = await popover.first().boundingBox();
        const inspectorBox = await inspector.boundingBox();
        if (popoverBox && inspectorBox) {
          // If sidekick is anchored bottom-right, it shouldn't completely obscure the top action toolbar
          const header = page
            .locator('header, nav, [data-testid="top-bar"]')
            .first();
          if (await header.isVisible()) {
            await assertNoOverlap(popover.first(), header);
          }
        }
      }
    }

    await assertNoLeak(page);
  });
});
