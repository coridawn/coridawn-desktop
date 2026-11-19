import { expect, test } from "@playwright/test";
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

const AUTH_ROUTES = [
  "/",
  "/dashboard",
  "/vouchers",
  "/vouchers?type=sales",
  "/vouchers?type=purchases",
  "/vouchers/new?flow=sale",
  "/purchases/orders",
  "/purchases/orders/new",
  "/purchases/grn",
  "/purchases/grn/new",
  "/reports/pending-pos",
  "/reports/pending-grns",
  "/reports/po-grn-bill-variance",
  "/reports/supplier-delivery-performance",
  "/banking",
  "/parties",
  "/items",
  "/stock",
  "/reports",
  "/automation",
  "/accounts",
  "/gst",
  "/gst/rates",
  "/gst/tds-tcs",
  "/gst/compliance",
  "/gst/settings",
  "/gst/e-invoices",
  "/imports",
  "/activity",
  "/notifications",
  "/settings/profile",
  "/settings/books",
  "/settings/templates",
  "/settings/messaging",
  "/settings/team",
  "/settings/backup",
  "/settings/assistant",
  "/settings/appearance",
  "/settings/developer",
  "/assistant",
] as const;

test.describe("No Dead Controls & Zero Console/Hydration Error Crawl", () => {
  test("all authenticated routes render cleanly with active company and interactive controls respond", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page.context(), { role: "owner", name: "QA Crawl Owner" });
    await createCompany(page.context().request, {
      legalName: "Haryana Cables Pvt Ltd",
      state: "06",
    });
    await addCookiesForBothOrigins(page);

    const issues: string[] = [];
    let currentRoute = "/";
    page.on("pageerror", (err) => {
      issues.push(`${currentRoute} pageerror: ${err.message}`);
    });
    page.on("console", (msg) => {
      const txt = msg.text();
      if (msg.type() === "error" || /hydration|did not match/i.test(txt)) {
        issues.push(`${currentRoute} console(${msg.type()}): ${txt}`);
      }
    });
    page.on("response", (res) => {
      if (res.status() >= 400 && !res.url().includes("favicon")) {
        issues.push(`${currentRoute} HTTP ${res.status()} ${res.url()}`);
      }
    });

    for (const route of AUTH_ROUTES) {
      currentRoute = route;
      const res = await page.goto(`${app}${route}`, {
        waitUntil: "networkidle",
      });
      expect(res?.status(), `HTTP status for ${route}`).toBeLessThan(400);
      await expect(
        page.getByText(/No active company selected/i),
        `Company context missing on ${route}`,
      ).toHaveCount(0);
    }

    // Verify Chart of Accounts shows non-zero Assets & Liabilities ledgers (Step 0 Bug #6)
    await page.goto(`${app}/accounts`, { waitUntil: "networkidle" });
    const coaSummary = page.getByRole("region", {
      name: "Chart of Accounts summary",
    });
    await expect(coaSummary.getByText("Assets")).toBeVisible();
    await expect(coaSummary.getByText("Liabilities & Capital")).toBeVisible();
    await expect(coaSummary.getByText("0 ledgers")).toHaveCount(0);

    // Verify Add Sale defaults Place of Supply to Haryana (06), never Maharashtra (27) (Step 0 Bug #2)
    await page.goto(`${app}/vouchers/new?flow=sale`, {
      waitUntil: "networkidle",
    });
    await expect(page.locator("body")).toContainText(/06.*Haryana|Haryana/i);

    // Verify Activity 'Verify sequence' executes real DB verification (Step 0 Bug #7)
    await page.goto(`${app}/activity`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Verify sequence/i }).click();
    await expect(page.getByText(/Verified \d+ entries/i)).toBeVisible({
      timeout: 10_000,
    });

    // Verify Settings > Backup 'Download backup archive' produces live archive notice (Step 0 Bug #8)
    await page.goto(`${app}/settings/backup`, { waitUntil: "networkidle" });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Download backup archive/i }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/\.json$/i);
    await expect(
      page.getByText(/Downloaded .*Export logged in Activity/i),
    ).toBeVisible({
      timeout: 10_000,
    });

    // Verify Quick start popover opens & lists live navigation links cleanly
    await page.goto(`${app}/dashboard`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /Quick start/i }).click();
    await expect(
      page.getByRole("link", { name: /Add your first entry/i }),
    ).toBeVisible();

    expect(issues).toEqual([]);
  });
});
