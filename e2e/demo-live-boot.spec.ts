import { expect, test } from "@playwright/test";
import {
  DEMO_E2E_APP_URL,
  DEMO_E2E_COMPANIES,
  DEMO_E2E_ROUTES,
} from "./fixtures/demo-e2e-config";

test.describe("P4-03 Zero-Signup Live Demo Boot", () => {
  test("renders Try Live Demo launcher with 3 companies and reset disclosure", async ({
    page,
  }) => {
    const res = await page.goto(
      `${DEMO_E2E_APP_URL}${DEMO_E2E_ROUTES.tryLiveDemo}`,
      { waitUntil: "domcontentloaded" },
    );
    expect(res?.status()).toBeLessThan(500);

    const card = page.locator("[data-try-live-demo]");
    await expect(card).toBeVisible();
    await expect(card).toContainText(/Try Live Demo/i);
    await expect(card).toContainText(/reset/i);

    for (const company of DEMO_E2E_COMPANIES) {
      await expect(
        page.locator(`[data-demo-company-option="${company.slug}"]`),
      ).toBeVisible();
      await expect(card).toContainText(company.legalName);
    }
  });

  test("launches sandboxed session with demo badge and zero signup redirect", async ({
    page,
  }) => {
    await page.goto(`${DEMO_E2E_APP_URL}${DEMO_E2E_ROUTES.tryLiveDemo}`, {
      waitUntil: "networkidle",
    });

    const launchBtn = page.locator('[data-launch-demo="apex-distributors"]');
    await expect(launchBtn).toBeVisible();
    await launchBtn.click();

    await page.waitForURL((url) => !url.pathname.includes("/sign-in"), {
      timeout: 30_000,
    });
    await expect(page.locator("[data-demo-badge]")).toBeVisible();

    const cookies = await page.context().cookies(DEMO_E2E_APP_URL);
    const hasDemoCookie = cookies.some(
      (c) =>
        c.name === "coridawn_demo_session" ||
        c.name.includes("session_token"),
    );
    expect(hasDemoCookie).toBe(true);
  });
});
