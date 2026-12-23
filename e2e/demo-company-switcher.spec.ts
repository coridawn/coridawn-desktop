import { expect, test } from "@playwright/test";
import {
  DEMO_E2E_APP_URL,
  DEMO_E2E_COMPANIES,
  DEMO_E2E_ROUTES,
} from "./fixtures/demo-e2e-config";

test.describe("P4-03 Discord-Style Demo Workspace Switcher", () => {
  test("switches cleanly across all 3 demo companies by click and keyboard", async ({
    page,
  }) => {
    await page.goto(`${DEMO_E2E_APP_URL}${DEMO_E2E_ROUTES.home}`, {
      waitUntil: "networkidle",
    });

    const rail = page.locator("[data-demo-workspace-rail]");
    await expect(rail).toBeVisible();

    for (const company of DEMO_E2E_COMPANIES) {
      const btn = rail.locator(`[data-workspace-slug="${company.slug}"]`);
      await expect(btn).toBeVisible();
      await btn.click();
      await expect(btn).toHaveAttribute("aria-pressed", "true");
      await expect(btn).toHaveAttribute("data-active", "true");
    }

    // Keyboard shortcut switching: "1" -> Apex Distributors
    await page.keyboard.press("1");
    await expect(
      rail.locator('[data-workspace-slug="apex-distributors"]'),
    ).toHaveAttribute("aria-pressed", "true");

    // Keyboard shortcut switching: "3" -> Verma Advisory
    await page.keyboard.press("3");
    await expect(
      rail.locator('[data-workspace-slug="verma-advisory"]'),
    ).toHaveAttribute("aria-pressed", "true");
  });
});
