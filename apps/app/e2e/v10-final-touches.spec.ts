import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const SCREENSHOT_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../docs/v10/screenshots",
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

test.describe("Workstream G E2E: V10 Final Touches & Screenshots", () => {
  test("verifies COA, Add Account, New Party, Column Manager persistence, GST redesign, Contextual Sales/Purchases nav, and Settings sidebar", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    await signInAs(page.context(), { role: "owner", name: "V10 QA Owner" });
    await createCompany(page.context().request, {
      legalName: "V10 Precision Engineers Pvt Ltd",
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    // 1. Chart of Accounts two-pane tree view
    await page.goto(`${app}/accounts`, { waitUntil: "networkidle" });
    await expect(page.getByText(/groups · \d+ ledgers/i)).toBeVisible();
    await expect(page.getByText("Sundry Debtors").first()).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "01-coa-tree-view.png"),
      fullPage: false,
    });

    // 2. Add Account dialog with required group + opening balance
    await page.getByRole("button", { name: "Add account" }).click();
    const accDlg = page.getByRole("dialog");
    await expect(accDlg).toBeVisible();
    await accDlg.locator("#account-name").fill("Factory Power & Fuel");
    await accDlg.locator("#account-code").fill("EXP-PWR");
    // Open AccountGroupPicker inside dialog and select Indirect Expenses
    await accDlg.locator("#ledger-group-picker").click();
    await page
      .getByPlaceholder("Search groups or path…")
      .fill("Indirect Expenses");
    await page
      .getByRole("option", { name: /Indirect Expenses/i })
      .first()
      .click();
    const obInput = accDlg.locator("#add-account-opening-balance");
    await expect(obInput).toBeVisible();
    await obInput.fill("12500.00");
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "02-add-account-dialog.png"),
      fullPage: false,
    });
    await accDlg.getByRole("button", { name: "Save account" }).click();
    await expect(accDlg).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText("Factory Power & Fuel").first()).toBeVisible();

    // 3. New party dialog with Account Classification + Opening Balance
    await page.goto(`${app}/parties`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "New party" }).click();
    const partyDlg = page.getByRole("dialog");
    await expect(partyDlg).toBeVisible();
    await partyDlg.locator("#party-name").fill("Mehta Steel Traders");
    await partyDlg.locator("#party-opening-balance").fill("25000.00");
    await expect(partyDlg.getByText(/Account classification/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "03-new-party-dialog.png"),
      fullPage: false,
    });
    await partyDlg.getByRole("button", { name: "Create party" }).click();
    await expect(partyDlg).toBeHidden({ timeout: 15_000 });
    await expect(page.getByText("Mehta Steel Traders").first()).toBeVisible();

    // Verify customer sits under Sundry Debtors classification
    await expect(page.getByText(/Sundry Debtors/).first()).toBeVisible();

    // 4. Column Manager persistence on Parties
    await page.getByTestId("column-manager-trigger").click();
    await expect(page.getByText("Customize columns")).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "04-column-manager.png"),
      fullPage: false,
    });
    // Toggle GSTIN column on, wait for DB persistence, and verify after reload
    await page.getByRole("checkbox", { name: "GSTIN" }).click();
    await expect(page.getByText("Saved automatically per table")).toBeVisible({
      timeout: 10_000,
    });
    await expect(
      page.getByRole("columnheader", { name: /GSTIN/i }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await page.reload({ waitUntil: "networkidle" });
    await expect(
      page.getByRole("columnheader", { name: /GSTIN/i }),
    ).toBeVisible();

    // 5. Redesigned /gst page
    await page.goto(`${app}/gst`, { waitUntil: "networkidle" });
    await expect(page.getByText("Output tax", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Input tax credit", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Net payable", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText(/Return preparation checklist/i)).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "05-gst-overview.png"),
      fullPage: false,
    });
    await page.getByRole("tab", { name: "HSN summary" }).click();
    await expect(
      page.getByText(/Outward supplies grouped by HSN/i),
    ).toBeVisible();

    // 6. Contextual Sales nav + Add entry menu
    await page.goto(`${app}/vouchers?type=sales`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Add entry" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Add sale" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Add purchase bill" }),
    ).toHaveCount(0);
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "06-sales-menu.png"),
      fullPage: false,
    });
    await page.keyboard.press("Escape");

    // 7. Contextual Purchases nav + Add entry menu
    await page.goto(`${app}/vouchers?type=purchases`, {
      waitUntil: "networkidle",
    });
    await page.getByRole("button", { name: "Add entry" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Add purchase bill" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "New purchase order" }),
    ).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Add sale" })).toHaveCount(
      0,
    );
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "07-purchases-menu.png"),
      fullPage: false,
    });
    await page.keyboard.press("Escape");

    // 8. Shopify-style Settings secondary sidebar
    await page.goto(`${app}/settings/profile`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("button", { name: "Back to app" }),
    ).toBeVisible();
    await expect(page.getByPlaceholder("Search settings...")).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "08-settings-sidebar.png"),
      fullPage: false,
    });
    await page.getByPlaceholder("Search settings...").fill("books");
    await expect(
      page.getByRole("link", { name: "Books & periods" }),
    ).toBeVisible();
  });
});
