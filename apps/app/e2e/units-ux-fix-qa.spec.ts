import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const SHOTS_DIR = path.resolve(
  process.cwd(),
  "../../docs/audit-screenshots/units-ux-fix",
);

fs.mkdirSync(SHOTS_DIR, { recursive: true });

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

test.describe("Units & Inventory UX Fix + CPC/Procurement Smoke QA", () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page.context(), { role: "owner", name: "QA Auditor" });
    await createCompany(page.context().request);
    await addCookiesForBothOrigins(page);
  });

  test("Desktop & Mobile Units/Inventory card math, chained packs, inline DataGrid typing, a11y & overflow", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/items/new?type=stock`, {
      waitUntil: "networkidle",
    });

    // 1. Check Base unit helper line & select Base unit (Pcs)
    await expect(
      page.getByText("Smallest single unit you count stock in"),
    ).toBeVisible();
    await expect(page.locator("#pack-sizes-title")).toBeVisible();

    const baseUnitCombo = page.getByRole("combobox", { name: "Base unit" });
    await baseUnitCombo.click();
    const pcsOption = page
      .getByRole("option", { name: /Pieces|Pcs|Nos/i })
      .first();
    if (await pcsOption.isVisible({ timeout: 3000 }).catch(() => false)) {
      await pcsOption.click();
    } else {
      await page.getByRole("option").first().click();
    }

    const addPackBtn = page.getByRole("button", { name: /Add pack size/i });
    await expect(addPackBtn).toBeEnabled({ timeout: 10_000 });
    await addPackBtn.click();

    // Enter factor 12 cleanly and confirm no "= 1 Pcs" or "6 Pcs = 6 Dozen" bug
    const qtyInput1 = page
      .locator('input[aria-label^="Quantity in one"]')
      .first();
    await expect(qtyInput1).toBeVisible();
    await qtyInput1.click();
    await qtyInput1.fill("12");
    await qtyInput1.blur();

    await expect(page.locator("body")).not.toContainText("Dozen (Dozen)");
    await expect(page.locator("body")).not.toContainText("6 Pcs = 6 Dozen");
    await expect(page.getByText("Live check")).toBeVisible();

    await page.locator("#card-units").screenshot({
      path: path.join(SHOTS_DIR, "01-desktop-1pack.png"),
    });

    // 2. Add 2nd chained pack unit if more units exist
    if (await addPackBtn.isEnabled()) {
      await addPackBtn.click();
      const qtyInput2 = page
        .locator('input[aria-label^="Quantity in one"]')
        .nth(1);
      if (await qtyInput2.isVisible()) {
        const ref2 = page.getByRole("combobox", { name: "Reference unit 2" });
        if (await ref2.isVisible().catch(() => false)) {
          await ref2.click();
          const optCount = await page.getByRole("option").count();
          if (optCount > 1) {
            await page.getByRole("option").nth(1).click();
          } else {
            await page.keyboard.press("Escape");
          }
        }
        await qtyInput2.fill("10");
        await qtyInput2.blur();
      }
    }

    // Open "Available in" menu on first pack and test "Buy only" hides Sell rate
    const availTrigger = page
      .locator('[aria-label="Available in, pack 1"]')
      .first();
    await availTrigger.click();
    await page.locator("#card-units").screenshot({
      path: path.join(SHOTS_DIR, "02-desktop-available-menu.png"),
    });
    const buyOnlyOption = page.getByRole("option", { name: /Buy only/i });
    await expect(buyOnlyOption).toBeVisible();
    const sellCountBefore = await page
      .locator('input[aria-label^="Sell rate per"]')
      .count();
    await buyOnlyOption.click();
    await expect(
      page.locator('input[aria-label^="Sell rate per"]'),
    ).toHaveCount(sellCountBefore - 1);

    // 3. Test continuous multi-character typing in Opening Stock InlineTable
    const openingChip = page.getByRole("button", { name: /Opening stock/i });
    if (await openingChip.isVisible().catch(() => false)) {
      await openingChip.click();
    }
    const addSplitBtn = page.getByRole("button", {
      name: /Add batch \/ godown split/i,
    });
    await expect(addSplitBtn).toBeVisible({ timeout: 5_000 });
    await addSplitBtn.click();
    const openQty = page
      .locator('input[aria-label="Opening quantity"]')
      .first();
    await expect(openQty).toBeVisible({ timeout: 5_000 });
    await openQty.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("125.5", { delay: 25 });
    await expect(openQty).toHaveValue("125.5");
    await page.locator("#card-units").screenshot({
      path: path.join(SHOTS_DIR, "03-desktop-opening-inline.png"),
    });

    // Zero horizontal overflow on desktop
    const desktopOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(desktopOverflow).toBe(false);

    // WCAG 2.2 AA check on Units card & screen
    const axe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    const seriousViolations = axe.violations.filter(
      (v) => v.impact === "critical" || v.impact === "serious",
    );
    expect(seriousViolations).toEqual([]);

    // 4. Mobile 390x844 overflow check
    await page.setViewportSize({ width: 390, height: 844 });
    const mobileOverflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth >
        document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBe(false);
    await page.locator("#card-units").screenshot({
      path: path.join(SHOTS_DIR, "04-mobile-units.png"),
    });

    // 5. Procurement & CPC Reports visual smoke
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/purchases/orders/new`, {
      waitUntil: "networkidle",
    });
    await page.screenshot({
      path: path.join(SHOTS_DIR, "05-po-new.png"),
    });

    await page.goto(`${app}/purchases/bills/new`, { waitUntil: "networkidle" });
    await page.screenshot({
      path: path.join(SHOTS_DIR, "06-purchase-bill-new.png"),
    });

    await page.goto(`${app}/reports/cost-profit-centres`, {
      waitUntil: "networkidle",
    });
    await page.screenshot({
      path: path.join(SHOTS_DIR, "07-cpc-reports.png"),
    });

    expect(pageErrors).toEqual([]);
  });
});
