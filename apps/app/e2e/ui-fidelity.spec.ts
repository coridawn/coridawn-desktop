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

test.describe("UI Fidelity & Contrast Spec (C1, C2, C3, C4)", () => {
  test("C1 + C2 + C4: Shell, sidebar (expanded & collapsed), frame inset/radius, nav row height, assistant panel geometry, and contrast at 1440x900", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInAs(page.context(), { role: "owner", name: "Fidelity Owner" });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);

    await page.goto(`${app}/dashboard`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);

    // C4: No Next.js dev overlays
    await expect(
      page.locator("nextjs-portal, [data-nextjs-toast], [data-nextjs-dialog]"),
    ).toHaveCount(0);

    // C1: axe-core color-contrast WCAG AA
    const axe = await new AxeBuilder({ page })
      .withRules(["color-contrast"])
      .analyze();
    expect(
      axe.violations,
      "axe-core color-contrast violations on /dashboard",
    ).toEqual([]);

    // C2.1: Sidebar expanded width 216 +/- 4px
    const sidebarContainer = page.locator('[data-slot="sidebar-container"]');
    await expect(sidebarContainer).toBeVisible();
    const sbBox = await sidebarContainer.boundingBox();
    expect(sbBox).not.toBeNull();
    expect(sbBox!.width).toBeGreaterThanOrEqual(212);
    expect(sbBox!.width).toBeLessThanOrEqual(220);

    // C2.2: Main frame inset 5 +/- 1px on top, right, bottom & radius 12 +/- 2px
    const mainFrame = page.locator('[data-layer="L1"]').first();
    await expect(mainFrame).toBeVisible();
    const frameMetrics = await mainFrame.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = window.getComputedStyle(el);
      return {
        top: Math.round(r.top),
        right: Math.round(window.innerWidth - r.right),
        bottom: Math.round(window.innerHeight - r.bottom),
        radius: parseFloat(s.borderTopLeftRadius) || 0,
        bg: s.backgroundColor,
      };
    });
    expect(frameMetrics.top).toBeGreaterThanOrEqual(4);
    expect(frameMetrics.top).toBeLessThanOrEqual(6);
    expect(frameMetrics.right).toBeGreaterThanOrEqual(4);
    expect(frameMetrics.right).toBeLessThanOrEqual(6);
    expect(frameMetrics.bottom).toBeGreaterThanOrEqual(4);
    expect(frameMetrics.bottom).toBeLessThanOrEqual(6);
    expect(frameMetrics.radius).toBeGreaterThanOrEqual(10);
    expect(frameMetrics.radius).toBeLessThanOrEqual(14);
    expect(frameMetrics.bg).toBe("rgb(255, 255, 255)");

    // C2.3: Nav row height 36-39px
    const firstNavRow = page.locator("[data-sidebar-nav-item]").first();
    await expect(firstNavRow).toBeVisible();
    const navBox = await firstNavRow.boundingBox();
    expect(navBox).not.toBeNull();
    expect(navBox!.height).toBeGreaterThanOrEqual(36);
    expect(navBox!.height).toBeLessThanOrEqual(39);

    // C2.4: Card radius 12 +/- 2px and no nested [data-slot="card"]
    const cardStats = await page.evaluate(() => {
      const cards = Array.from(document.querySelectorAll('[data-slot="card"]'));
      const radii = cards.map(
        (c) => parseFloat(window.getComputedStyle(c).borderTopLeftRadius) || 0,
      );
      const nestedCount = cards.filter((c) =>
        c.parentElement?.closest('[data-slot="card"]'),
      ).length;
      const primaryCount = document.querySelectorAll(
        "main [data-primary-cta]",
      ).length;
      return { radii, nestedCount, primaryCount };
    });
    expect(
      cardStats.nestedCount,
      "Nested [data-slot=card] inside another",
    ).toBe(0);
    expect(
      cardStats.primaryCount,
      "At most one [data-primary-cta] per view",
    ).toBeLessThanOrEqual(1);
    for (const r of cardStats.radii) {
      expect(r).toBeGreaterThanOrEqual(10);
      expect(r).toBeLessThanOrEqual(14);
    }

    // C2.5: Open Assistant panel -> verify separate frame with 5 +/- 1px gap and 22-25% width
    const askAiBtn = page
      .locator('[data-ai-trigger], button[aria-label*="Assistant" i]')
      .first();
    await askAiBtn.click();
    const aiPanel = page.locator("[data-ai-panel]");
    await expect(aiPanel).toHaveAttribute("data-state", "open");
    await page.waitForTimeout(300);

    const panelMetrics = await page.evaluate(() => {
      const frame = document.querySelector('[data-layer="L1"]')!;
      const panel = document.querySelector("[data-ai-panel]")!;
      const fr = frame.getBoundingClientRect();
      const pr = panel.getBoundingClientRect();
      const ps = window.getComputedStyle(panel);
      return {
        gap: Math.round(pr.left - fr.right),
        widthPct: (pr.width / window.innerWidth) * 100,
        rightInset: Math.round(window.innerWidth - pr.right),
        radius: parseFloat(ps.borderTopLeftRadius) || 0,
        bg: ps.backgroundColor,
      };
    });
    expect(panelMetrics.gap).toBeGreaterThanOrEqual(4);
    expect(panelMetrics.gap).toBeLessThanOrEqual(6);
    expect(panelMetrics.widthPct).toBeGreaterThanOrEqual(22);
    expect(panelMetrics.widthPct).toBeLessThanOrEqual(25);
    expect(panelMetrics.rightInset).toBeGreaterThanOrEqual(4);
    expect(panelMetrics.rightInset).toBeLessThanOrEqual(6);
    expect(panelMetrics.radius).toBeGreaterThanOrEqual(10);
    expect(panelMetrics.radius).toBeLessThanOrEqual(14);
    expect(panelMetrics.bg).toBe("rgb(255, 255, 255)");

    // Close assistant panel and test collapsed sidebar width 75 +/- 3px
    await askAiBtn.click();
    const collapseBtn = page.getByRole("button", { name: /Collapse sidebar/i });
    await collapseBtn.click();
    await page.waitForTimeout(300);
    const collapsedBox = await sidebarContainer.boundingBox();
    expect(collapsedBox).not.toBeNull();
    expect(collapsedBox!.width).toBeGreaterThanOrEqual(72);
    expect(collapsedBox!.width).toBeLessThanOrEqual(78);
  });

  test("C1 + C2 + C3 + C4: Sign-in, Onboarding, and /dev/ui primary button capsule (44-48px, pill radius), contrast, and zero banned words", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Check /sign-in (unauthenticated accounts root)
    await page.goto(`${accounts}/`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(400);

    const signInAxe = await new AxeBuilder({ page })
      .withRules(["color-contrast"])
      .analyze();
    expect(signInAxe.violations, "axe color-contrast on /sign-in").toEqual([]);

    const signInPrimary = page.locator("[data-primary-cta]").first();
    await expect(signInPrimary).toBeVisible();
    const btnMetrics = await signInPrimary.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const s = window.getComputedStyle(el);
      return {
        height: Math.round(r.height),
        radius: parseFloat(s.borderTopLeftRadius) || 0,
      };
    });
    expect(btnMetrics.height).toBeGreaterThanOrEqual(44);
    expect(btnMetrics.height).toBeLessThanOrEqual(48);
    expect(btnMetrics.radius).toBeGreaterThanOrEqual(22);

    // 2. Authenticate and check /dev/ui
    await signInAs(page.context(), {
      role: "owner",
      name: "Fidelity Gallery Owner",
    });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);

    await page.goto(`${app}/dev/ui`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(500);

    const devAxe = await new AxeBuilder({ page })
      .withRules(["color-contrast"])
      .analyze();
    expect(devAxe.violations, "axe color-contrast on /dev/ui").toEqual([]);

    const devBodyText = await page.locator("body").innerText();
    expect(devBodyText).not.toMatch(
      /\b(voucher|vouchers|ledger|ledgers|posthog|shopify|sidekick|tally|vyapar|busy)\b/i,
    );
  });
});
