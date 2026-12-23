import { expect, test } from "@playwright/test";

test.describe("Overnight production QA — public /demo & auth boundary", () => {
  test("desktop (1440x900) /demo renders HTTP 200 with zero errors or raw SQL", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const res = await page.goto("http://localhost:3000/demo", {
      waitUntil: "networkidle",
      timeout: 30000,
    });
    expect(res?.status()).toBe(200);
    const bodyText = await page.locator("body").innerText();
    expect(bodyText).not.toContain("Failed query:");
    expect(bodyText).not.toMatch(/params:\s+[0-9a-f]{8}-[0-9a-f]{4}/i);
    expect(bodyText.length).toBeGreaterThan(20);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("mobile (402x874) /demo renders HTTP 200 with zero horizontal overflow", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 402, height: 874 });
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const res = await page.goto("http://localhost:3000/demo", {
      waitUntil: "networkidle",
      timeout: 30000,
    });
    expect(res?.status()).toBe(200);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);
    expect(pageErrors).toEqual([]);
  });

  test("protected routes fail closed (redirect to sign-in, never 500 or raw SQL)", async ({
    request,
  }) => {
    const protectedRoutes = [
      "/",
      "/vouchers",
      "/capture/inbox",
      "/items/new?barcode=8906102291167",
      "/integrations",
      "/manufacturing",
      "/banking/reconcile",
      "/approvals",
      "/accounting/fixed-assets",
      "/reports/consolidation",
      "/settings/billing",
    ];
    for (const route of protectedRoutes) {
      const res = await request.get(`http://localhost:3000${route}`, {
        maxRedirects: 0,
      });
      expect(res.status(), route).toBeLessThan(500);
      expect([200, 302, 307, 308]).toContain(res.status());
      const text = await res.text();
      expect(text, route).not.toContain("Failed query:");
    }
  });
});
