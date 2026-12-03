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

test.describe("CPC & Paper-Only Voucher Studio Overhaul E2E", () => {
  test("verifies padded CPC drawers, management tables, 4-tab reporting suite, paper-only canvas, zero-blink typing, per-line CPC split, and clean print layout", async ({
    page,
  }) => {
    test.setTimeout(240_000);

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      const text = msg.text();
      if (msg.type() === "error" || /hydrat/i.test(text)) {
        consoleErrors.push(text);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    await signInAs(page.context(), {
      role: "owner",
      name: "CPC Overhaul QA Owner",
    });
    await createCompany(page.context().request, {
      legalName: "Coridawn Overhaul Mfg Pvt Ltd",
    });
    await addCookiesForBothOrigins(page);

    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Enable CPC via 3-step setup wizard
    await page.goto(`${app}/accounting/cost-centres/wizard`, {
      waitUntil: "networkidle",
    });
    await expect(
      page.getByRole("heading", { name: "Cost & profit centres setup" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page
      .getByRole("button", { name: /Manufacturing Production/ })
      .click();
    await page.getByRole("button", { name: "Next", exact: true }).click();
    await page.getByRole("button", { name: "Finish & enable" }).click();

    await page.waitForURL(/\/accounting\/cost-centres$/, { timeout: 25_000 });
    await page.waitForLoadState("networkidle");

    // 2. Verify KPI summary strip & padded New Cost Centre drawer
    await expect(page.getByText("Active centres")).toBeVisible();
    await expect(page.getByText("Allocated revenue")).toBeVisible();
    await expect(page.getByText("Allocated cost")).toBeVisible();
    await expect(page.getByText("Unallocated transactions")).toBeVisible();

    await page.getByRole("button", { name: "New cost centre" }).click();
    await expect(
      page.getByRole("heading", { name: "New cost centre" }),
    ).toBeVisible();

    const ccInput = page.locator("#cpc-form-name");
    await expect(ccInput).toBeVisible();
    const ccBox = await ccInput.boundingBox();
    const dialogBox = await page
      .getByRole("dialog", { name: "New cost centre" })
      .boundingBox();
    expect(ccBox).not.toBeNull();
    expect(dialogBox).not.toBeNull();
    expect(ccBox!.x - dialogBox!.x).toBeGreaterThanOrEqual(16);

    await ccInput.fill("QA Hub Warehouse");
    await page.getByRole("button", { name: "Auto-generate" }).click();
    await expect(page.locator("#cpc-form-code")).not.toHaveValue("");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("QA Hub Warehouse").first()).toBeVisible({
      timeout: 15_000,
    });

    // 3. Verify Profit Centres workspace & drawer padding
    await page.goto(`${app}/accounting/profit-centres`, {
      waitUntil: "networkidle",
    });
    await expect(page.getByText("Active centres")).toBeVisible();
    await page.getByRole("button", { name: "New profit centre" }).click();
    await expect(
      page.getByRole("heading", { name: "New profit centre" }),
    ).toBeVisible();

    const pcInput = page.locator("#cpc-form-name");
    const pcBox = await pcInput.boundingBox();
    const pcDialogBox = await page
      .getByRole("dialog", { name: "New profit centre" })
      .boundingBox();
    expect(pcBox!.x - pcDialogBox!.x).toBeGreaterThanOrEqual(16);

    await pcInput.fill("QA South Hub");
    await page.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("QA South Hub").first()).toBeVisible({
      timeout: 15_000,
    });

    // 4. Verify Unified 4-Tab CPC Financial Reporting Suite
    await page.goto(`${app}/reports/cost-profit-centres`, {
      waitUntil: "networkidle",
    });
    await expect(
      page.getByRole("tab", { name: "Profit Centre P&L" }),
    ).toBeVisible();
    await page.getByRole("tab", { name: "Cost Centre Summary" }).click();
    await page.getByRole("tab", { name: "Allocation Matrix" }).click();
    await page.getByRole("tab", { name: /Data Purity & Audit/ }).click();
    await page.getByRole("tab", { name: "Profit Centre P&L" }).click();

    // 5. Purchase Bill Entry: Paper-Only Canvas, Zero-Blink Typing, Split-by-line & Print
    await page.goto(`${app}/purchases/bills/new`, {
      waitUntil: "networkidle",
    });
    await expect(page.getByTestId("voucher-paper").first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("radio", { name: "Form" })).toHaveCount(0);
    await expect(page.getByRole("radio", { name: "Paper" })).toHaveCount(0);

    // Decluttered right inspector tabs (Books & CPC + Document, no duplicate Collect tab on Purchase Bill)
    const rail = page.getByTestId("settings-rail");
    await expect(rail.getByRole("tab", { name: "Books & CPC" })).toBeVisible();
    await expect(rail.getByRole("tab", { name: "Document" })).toBeVisible();
    await expect(rail.getByRole("tab", { name: "Collect" })).toHaveCount(0);

    // Zero-blink & zero-focus-loss test across autosave debounce window
    await page.getByRole("button", { name: "Notes" }).click();
    const notesInput = page.locator('textarea[aria-label="Notes"]');
    await expect(notesInput).toBeVisible();
    await expect(notesInput).toBeFocused();
    await notesInput.pressSequentially(
      "Urgent warehouse delivery note REF-1234",
      {
        delay: 30,
      },
    );
    // Record exact DOM node identity before waiting past background autosave
    await notesInput.evaluate((el) => {
      (
        window as unknown as { __overhaulActiveNode?: Element }
      ).__overhaulActiveNode = el;
    });
    await page.waitForTimeout(1600);
    const sameElementAndFocused = await page.evaluate(() => {
      const saved = (window as unknown as { __overhaulActiveNode?: Element })
        .__overhaulActiveNode;
      return Boolean(saved && document.activeElement === saved);
    });
    expect(sameElementAndFocused).toBe(true);
    await page.keyboard.type(" verified", { delay: 20 });
    await expect(notesInput).toHaveValue(
      "Urgent warehouse delivery note REF-1234 verified",
    );

    // Split by line switch reveals per-line Cost / Profit column
    const splitSwitch = page.getByRole("switch", {
      name: "Split cost and profit centres by line",
    });
    await expect(splitSwitch).toBeVisible();
    const isChecked = await splitSwitch.getAttribute("aria-checked");
    if (isChecked !== "true") {
      await splitSwitch.click();
    }
    await expect(
      page.getByTestId("line-items-table").getByText("Cost / Profit"),
    ).toBeVisible();

    // Print CSS check: zero horizontal overflow and UI chrome hidden
    await page.emulateMedia({ media: "print" });
    const printAudit = await page.evaluate(() => {
      const paper = document.querySelector(
        '[data-testid="voucher-paper"]',
      ) as HTMLElement | null;
      const noPrintNodes = Array.from(
        document.querySelectorAll(".voucher-no-print"),
      );
      const hiddenCount = noPrintNodes.filter(
        (el) => getComputedStyle(el).display === "none",
      ).length;
      const emptyPrintNodes = Array.from(
        document.querySelectorAll('[data-print-empty="true"]'),
      );
      const hiddenEmptyCount = emptyPrintNodes.filter(
        (el) => getComputedStyle(el).display === "none",
      ).length;
      return {
        hasPaper: Boolean(paper),
        scrollWidth: paper ? paper.scrollWidth : 0,
        clientWidth: paper ? paper.clientWidth : 0,
        noPrintTotal: noPrintNodes.length,
        noPrintHidden: hiddenCount,
        emptyTotal: emptyPrintNodes.length,
        emptyHidden: hiddenEmptyCount,
      };
    });
    await page.emulateMedia({ media: "screen" });

    expect(printAudit.hasPaper).toBe(true);
    expect(printAudit.scrollWidth).toBeLessThanOrEqual(
      printAudit.clientWidth + 2,
    );
    expect(printAudit.noPrintHidden).toBe(printAudit.noPrintTotal);
    expect(printAudit.emptyHidden).toBe(printAudit.emptyTotal);

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
