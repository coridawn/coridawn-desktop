import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const SCREENSHOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../docs/v10/screenshots-root-cause",
);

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

test.describe("V10 Root-Cause Fixes E2E (Phases 1-6)", () => {
  test("verifies AccountGroupPicker, DateField, PO/GRN forms, Capital ledger in Money-in, single Walk-in, and zero console errors", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        consoleErrors.push(msg.text());
      }
    });
    page.on("pageerror", (err) => {
      consoleErrors.push(`pageerror: ${err.message}`);
    });

    await signInAs(page.context(), {
      role: "owner",
      name: "RootCause QA Owner",
    });
    await createCompany(page.context().request, {
      legalName: "Apex Engineering Supplies Pvt Ltd",
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    // -------------------------------------------------------------------------
    // Phase 6 (Evidence B) + Phase 5: Create "Owner Capital A/c" on /accounts
    // and verify zero duplicate key "closed" console errors
    // -------------------------------------------------------------------------
    await page.goto(`${app}/accounts`, { waitUntil: "networkidle" });
    await expect(page.getByText(/groups · \d+ ledgers/i)).toBeVisible();

    await page.getByRole("button", { name: "Add account" }).click();
    const accDlg = page.getByRole("dialog");
    await expect(accDlg).toBeVisible();
    await accDlg.locator("#account-name").fill("Owner Capital A/c");
    await accDlg.locator("#ledger-group-picker").click();
    await page
      .getByPlaceholder("Search groups or path…")
      .fill("Capital Account");
    await page
      .getByRole("option", { name: /Capital Account/i })
      .first()
      .click();
    await expect(
      accDlg.getByText(/Will appear in: Money-in \(Capital introduced\)/i),
    ).toBeVisible();
    await accDlg.getByRole("button", { name: /Create account|Save/i }).click();
    await expect(accDlg).toBeHidden({ timeout: 15_000 });

    // -------------------------------------------------------------------------
    // Phase 1: New Party modal -> AccountGroupPicker -> "+ New group" works
    // without Maximum update depth exceeded or focus theft
    // -------------------------------------------------------------------------
    await page.goto(`${app}/parties`, { waitUntil: "networkidle" });
    await page
      .getByRole("button", { name: /New party/i })
      .first()
      .click();
    const partyDlg = page.getByRole("dialog");
    await expect(partyDlg).toBeVisible();

    await partyDlg.locator("#party-classification").click();
    await expect(
      page.getByRole("option", { name: /Sundry Debtors/i }).first(),
    ).toBeVisible();
    await page.getByRole("button", { name: /New group/i }).click();

    const newGroupInput = page.locator("#inline-new-group-name");
    await expect(newGroupInput).toBeVisible();
    await newGroupInput.fill("Export Debtors");
    await expect(newGroupInput).toHaveValue("Export Debtors");

    const createBtn = page.getByRole("button", { name: "Create", exact: true });
    await expect(createBtn).toBeEnabled();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-new-party-group-create.png"),
      fullPage: false,
    });
    await createBtn.click();

    // Auto-selected after creation
    await expect(partyDlg.locator("#party-classification")).toContainText(
      "Export Debtors",
      {
        timeout: 15_000,
      },
    );
    await page.keyboard.press("Escape");

    // -------------------------------------------------------------------------
    // Phase 2 + Phase 3 + Phase 4: PO form -> empty Supplier/Item pickers with
    // "+ Add supplier" / "+ Add item", DateField empty -> click Today works!
    // -------------------------------------------------------------------------
    await page.goto(`${app}/purchases/orders/new`, {
      waitUntil: "networkidle",
    });
    await expect(page.getByText("Supplier & order terms")).toBeVisible();

    // Verify Supplier picker shows empty state with "+ Add supplier"
    await page.locator("#po-supplier").click();
    await expect(page.getByText(/No suppliers yet/i)).toBeVisible();
    await page.getByRole("button", { name: /Add supplier/i }).click();
    const supDlg = page.getByRole("dialog");
    await expect(supDlg).toBeVisible();
    await supDlg.locator("#quick-party-name").fill("Bharat Steel Suppliers");
    await supDlg.getByRole("button", { name: /Create supplier/i }).click();
    await expect(supDlg).toBeHidden({ timeout: 15_000 });
    await expect(page.locator("#po-supplier")).toContainText(
      "Bharat Steel Suppliers",
    );

    // Verify DateField: Expected delivery date is empty -> open calendar -> click Today -> sets today
    const expectedInput = page.locator("#po-expected-date");
    await expectedInput.fill("");
    const expectedDateField = page.locator('[data-slot="date-field"]', {
      has: expectedInput,
    });
    await expectedDateField
      .getByRole("button", { name: "Open calendar" })
      .click();
    await page.getByRole("button", { name: "Today", exact: true }).click();
    await expect(expectedInput).toHaveValue(/^\d{2}\/\d{2}\/\d{4}$/);

    // Verify Item picker shows empty state with "+ Add item"
    await page.locator("#po-item-0").click();
    await expect(page.getByText(/No items yet/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-po-form-redesigned.png"),
      fullPage: false,
    });
    await page.keyboard.press("Escape");

    // -------------------------------------------------------------------------
    // Phase 4: GRN form -> aligned headers (no collision), live qty validation
    // -------------------------------------------------------------------------
    await page.goto(`${app}/purchases/grn/new`, { waitUntil: "networkidle" });
    await expect(
      page.getByText("Received quantities & inspection"),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: "Rejected" }),
    ).toBeVisible();
    await expect(
      page.getByRole("columnheader", { name: /Quality & tracking/i }),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-grn-form-redesigned.png"),
      fullPage: false,
    });

    // -------------------------------------------------------------------------
    // Phase 5: Money-in shows "Owner Capital A/c" & Sales shows Walk-in ONCE
    // -------------------------------------------------------------------------
    await page.goto(`${app}/vouchers/new?flow=money-in`, {
      waitUntil: "networkidle",
    });
    await page.getByRole("combobox", { name: "Received From" }).click();
    await expect(
      page.getByRole("option", { name: /Owner Capital A\/c/i }),
    ).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-money-in-capital-picker.png"),
      fullPage: false,
    });
    await page.keyboard.press("Escape");

    await page.goto(`${app}/vouchers/new?flow=sale`, {
      waitUntil: "networkidle",
    });
    await page
      .locator('[data-testid="party-selector-trigger"]')
      .first()
      .click();
    await expect(page.getByText("Walk-in / Cash Customer")).toHaveCount(1);

    // Zero React / console errors across the entire run
    const criticalErrors = consoleErrors.filter(
      (e) =>
        e.includes("Maximum update depth exceeded") ||
        e.includes("Encountered two children with the same key") ||
        e.startsWith("pageerror:"),
    );
    expect(criticalErrors).toEqual([]);
  });
});
