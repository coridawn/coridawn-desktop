import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

async function addCookiesForBothOrigins(
  page: import("@playwright/test").Page,
) {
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

test.describe("Sidebar Fix Pass — Baseline Defect Reproduction (B1-B8)", () => {
  test("captures before screenshots and reproduces B1-B7 failures on baseline", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await signInAs(page.context(), {
      role: "owner",
      name: "Repro Owner",
    });
    await createCompany(page.context().request, {
      legalName: "Repro Co",
      state: "06",
    });
    await addCookiesForBothOrigins(page);

    await page.setViewportSize({ width: 1366, height: 768 });

    // 1. Home expanded (before-home-expanded.png)
    await page.goto(`${app}/`, { waitUntil: "networkidle" });
    await page.screenshot({
      path: "../../docs/nav/screens/fix/before-home-expanded.png",
    });

    const primaryAside = page.locator('aside[aria-label="Primary navigation"]');
    const primaryExpandedWidth = await primaryAside.evaluate(
      (el) => el.getBoundingClientRect().width,
    );

    // 2. Click Sales -> /vouchers?type=sales (before-sales-section.png)
    await primaryAside.getByRole("link", { name: "Sales" }).click();
    await page.waitForURL(/\/vouchers\?type=sales/i);
    await page.waitForLoadState("networkidle");
    await page.screenshot({
      path: "../../docs/nav/screens/fix/before-sales-section.png",
    });

    // 3. Hard load /vouchers (before-vouchers.png)
    await page.goto(`${app}/vouchers`, { waitUntil: "networkidle" });
    await page.screenshot({
      path: "../../docs/nav/screens/fix/before-vouchers.png",
    });

    // 4. Hard load /gst -> Accounting section (before-accounting-section.png)
    await page.goto(`${app}/gst`, { waitUntil: "networkidle" });
    await page.screenshot({
      path: "../../docs/nav/screens/fix/before-accounting-section.png",
    });

    // Now assert the invariants that B1-B7 violate on baseline:
    const issues: string[] = [];

    // B2 check: on /vouchers?type=sales, count aria-current="page" in primaryAside
    await page.goto(`${app}/vouchers?type=sales`, { waitUntil: "networkidle" });
    const activeOnSales = await primaryAside
      .locator('[aria-current="page"]')
      .count();
    if (activeOnSales !== 1) {
      issues.push(
        `B2 reproduced on /vouchers?type=sales: ${activeOnSales} primary items carry aria-current="page"`,
      );
    }

    // B2 check: on /vouchers, count aria-current="page" in primaryAside
    await page.goto(`${app}/vouchers`, { waitUntil: "networkidle" });
    const activeOnVouchers = await primaryAside
      .locator('[aria-current="page"]')
      .count();
    if (activeOnVouchers !== 1) {
      issues.push(
        `B2 reproduced on /vouchers: ${activeOnVouchers} primary items carry aria-current="page"`,
      );
    }

    // B4 check: H1 on /vouchers should be "All transactions", not "All entries"
    const h1Text = (await page.locator("main h1").first().textContent())?.trim();
    if (h1Text !== "All transactions") {
      issues.push(`B4 reproduced on /vouchers: H1 is "${h1Text}" instead of "All transactions"`);
    }

    // B5 check: rail + section width vs primary expanded width
    const railWidth = await primaryAside.evaluate(
      (el) => el.getBoundingClientRect().width,
    );
    const sectionAside = page.locator(
      'aside[aria-label$="navigation"]:not([aria-label="Primary navigation"])',
    );
    const sectionWidth = await sectionAside.evaluate(
      (el) => el.getBoundingClientRect().width,
    );
    if (Math.abs(railWidth + sectionWidth - primaryExpandedWidth) > 2) {
      issues.push(
        `B5 reproduced: rail(${railWidth}) + section(${sectionWidth}) = ${railWidth + sectionWidth} != expanded(${primaryExpandedWidth})`,
      );
    }

    // B7 check: Primary Business/Books headings missing
    await page.goto(`${app}/`, { waitUntil: "networkidle" });
    const hasBusinessHeading = await primaryAside.getByText("Business", { exact: true }).count();
    const hasBooksHeading = await primaryAside.getByText("Books", { exact: true }).count();
    if (hasBusinessHeading === 0 || hasBooksHeading === 0) {
      issues.push(
        `B7 reproduced: Business(${hasBusinessHeading}) / Books(${hasBooksHeading}) headings missing`,
      );
    }

    // Expect zero issues (will fail on baseline cleanly reporting all reproduced defects)
    expect(issues).toEqual([]);
  });
});
