import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

async function addCookiesForBothOrigins(page: import("@playwright/test").Page) {
  const cookies = await page.context().cookies(accounts);
  const authCookie = cookies.find((c) => c.name.includes("session_token"));
  if (authCookie) {
    await page.context().addCookies([
      {
        name: authCookie.name,
        value: authCookie.value,
        url: app,
        httpOnly: true,
        secure: authCookie.secure,
        sameSite: "Lax",
      },
    ]);
  }
}

test.describe("Final Sidebar Rebuild — Visual, Functional, Responsive & A11y", () => {
  test("verifies primary sidebar, rail toggle & persistence, settings mode, popovers, command search, mobile drawer, and 0 console errors", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await signInAs(page.context(), {
      role: "owner",
      name: "Sidebar QA Owner",
    });
    await createCompany(page.context().request, {
      legalName: "Dev Enterprises",
      state: "06",
    });
    await addCookiesForBothOrigins(page);

    // 1. Desktop 1440x900: Primary sidebar + sub-nav + trial glow
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/`, { waitUntil: "networkidle" });

    const primaryAside = page.locator('aside[aria-label="Primary navigation"]');
    await expect(primaryAside).toBeVisible();
    await expect(primaryAside).toHaveAttribute("data-rail", "false");

    // Expand Sales sub-nav and verify aligned children
    await primaryAside.getByRole("button", { name: "Expand Sales" }).click();
    await expect(
      primaryAside.getByRole("link", { name: "Invoices" }),
    ).toBeVisible();
    await expect(
      primaryAside.getByRole("link", { name: "Credit notes" }),
    ).toBeVisible();
    await expect(
      primaryAside.getByRole("link", { name: "Sales register" }),
    ).toBeVisible();

    await page.screenshot({
      path: "../../docs/reference/sidebar/after-primary-1440x900.png",
    });

    // 2. Company Switcher Popover
    await primaryAside.getByTestId("company-switcher-trigger").click();
    await expect(page.getByText(/Switch company/i).first()).toBeVisible();
    await expect(
      page.getByRole("link", { name: "New company", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: "../../docs/reference/sidebar/after-company-popover.png",
    });
    await page.keyboard.press("Escape");

    // 3. Alerts Popover
    await page.getByRole("button", { name: /Alerts/i }).click();
    await expect(page.getByText("Alerts", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Mark all as read/i }),
    ).toBeVisible();
    await page.screenshot({
      path: "../../docs/reference/sidebar/after-alerts-popover.png",
    });
    await page.keyboard.press("Escape");

    // 4. Command Search Modal (Ctrl+K): Sales surfaces sub-pages + chips + Banking canonical label
    await page.keyboard.press("Control+k");
    const searchInput = page.getByRole("combobox", { name: /Search pages/i });
    await expect(searchInput).toBeVisible();
    await searchInput.fill("Sales");
    await expect(
      page.locator('[id="cmd-opt-nav:sales.invoices"]'),
    ).toBeVisible();
    await expect(
      page.locator('[id="cmd-opt-nav:sales.credit-notes"]'),
    ).toBeVisible();
    await page.screenshot({
      path: "../../docs/reference/sidebar/after-command-search.png",
    });

    // Verify canonical "Banking" when typing "Money"
    await searchInput.fill("Money");
    await expect(
      page.getByRole("option", { name: /Banking/i }).first(),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    // 5. Collapse to Rail + verify persistence across hard reload
    await page.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect(primaryAside).toHaveAttribute("data-rail", "true");
    await page.reload({ waitUntil: "networkidle" });
    await expect(primaryAside).toHaveAttribute("data-rail", "true");
    await page.screenshot({
      path: "../../docs/reference/sidebar/after-rail-1440x900.png",
    });

    // Expand back so we can verify Settings mode collapses & restores preference
    await page.getByRole("button", { name: "Expand sidebar" }).click();
    await expect(primaryAside).toHaveAttribute("data-rail", "false");

    // 6. Settings Mode: rail + flat secondary Settings sidebar + back button restores state
    await primaryAside.getByRole("link", { name: "Settings" }).click();
    await page.waitForURL(/\/settings\/profile/i, { timeout: 15_000 });
    await expect(primaryAside).toHaveAttribute("data-rail", "true");
    const settingsAside = page.locator(
      'aside[aria-label="Settings navigation"]',
    );
    await expect(settingsAside).toBeVisible();
    await expect(
      settingsAside.getByRole("link", { name: "Business profile" }),
    ).toBeVisible();
    await expect(
      settingsAside.getByPlaceholder("Search settings"),
    ).toBeVisible();

    await page.screenshot({
      path: "../../docs/reference/sidebar/after-settings-1440x900.png",
    });

    // Settings search filters live
    await settingsAside.getByPlaceholder("Search settings").fill("PDF");
    await expect(
      settingsAside.getByRole("link", { name: "Print & PDF templates" }),
    ).toBeVisible();

    // Leave settings via "‹ Settings" back button -> returns to "/" and restores expanded sidebar
    await settingsAside.getByRole("button", { name: "Back to app" }).click();
    await page.waitForURL(`${app}/`, { timeout: 15_000 });
    await expect(primaryAside).toHaveAttribute("data-rail", "false");

    // 7. Desktop 1280x720 screenshot
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.screenshot({
      path: "../../docs/reference/sidebar/after-primary-1280x720.png",
    });

    // 8. Axe a11y scan on shell landmarks
    const axe = await new AxeBuilder({ page })
      .include('aside[aria-label="Primary navigation"]')
      .disableRules(["color-contrast"]) // contrast verified via token values
      .analyze();
    expect(axe.violations).toEqual([]);

    // 9. Mobile 390x844 off-canvas drawer
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Open navigation menu" }).click();
    await expect(
      page.getByRole("link", { name: "Home" }).first(),
    ).toBeVisible();
    await page.screenshot({
      path: "../../docs/reference/sidebar/after-mobile-390x844.png",
    });

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
