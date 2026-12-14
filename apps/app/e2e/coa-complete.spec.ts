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

test.describe("Step 4 E2E: Chart of Accounts Complete", () => {
  test("renders Schedule III ledgers, hierarchical tree view, code/head creation, merge preview, and archive toggle", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page.context(), { role: "owner", name: "CoA QA Owner" });
    await createCompany(page.context().request, {
      legalName: "Vardhman Precisions Pvt Ltd",
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    await page.goto(`${app}/books/accounts`, { waitUntil: "networkidle" });
    await expect(page.getByText("Retained Earnings")).toBeVisible();
    await expect(page.getByText("PF Payable")).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Balance Sheet" }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Profit & Loss" }).first(),
    ).toBeVisible();

    // Create two accounts with code & Schedule III head
    for (const acc of [
      { name: "Travel Conveyance", code: "EXP-TRV", head: "Other Expenses" },
      {
        name: "Local Taxi Reimbursement",
        code: "EXP-TAX",
        head: "Other Expenses",
      },
    ]) {
      await page.getByRole("button", { name: "Add account" }).click();
      const chooser = page.getByRole("dialog");
      await expect(chooser).toBeVisible();
      await chooser.getByRole("button", { name: /Ledger account/ }).click();
      const dlg = page.getByRole("dialog");
      await expect(dlg).toBeVisible();
      await dlg.locator("#account-name").fill(acc.name);
      await dlg.locator("#account-code").fill(acc.code);
      await dlg.locator("#account-schedule-iii").fill(acc.head);
      await dlg.getByPlaceholder("Choose account group…").click();
      await page
        .getByRole("option", { name: /Expenses/i })
        .first()
        .click();
      await dlg.getByRole("button", { name: "Save account" }).click();
      await expect(dlg).toBeHidden({ timeout: 10_000 });
    }

    // Search filter finds new account & code
    await page
      .getByPlaceholder(/Search groups, ledgers, or codes/)
      .fill("EXP-TRV");
    await expect(page.getByText("Travel Conveyance")).toBeVisible();
    await page.getByPlaceholder(/Search groups, ledgers, or codes/).fill("");

    // Archive zero-balance account via the row menu and verify Show archived toggle
    await page
      .getByRole("button", {
        name: "More actions for Local Taxi Reimbursement",
      })
      .click();
    await page.getByRole("menuitem", { name: "Archive account" }).click();
    await expect(page.getByText("Local Taxi Reimbursement")).toBeHidden({
      timeout: 10_000,
    });
    await page.getByRole("button", { name: /Show archived \(1\)/i }).click();
    await expect(page.getByText("Local Taxi Reimbursement")).toBeVisible();
    await page.getByRole("button", { name: /Hide archived \(1\)/i }).click();

    // Create a second active account in same group and open Merge dialog -> verify Merge preview renders
    await page.getByRole("button", { name: "Add account" }).click();
    await page.getByRole("button", { name: /Ledger account/ }).click();
    const dlg2 = page.getByRole("dialog");
    await dlg2.locator("#account-name").fill("Domestic Travel");
    await dlg2.getByPlaceholder("Choose account group…").click();
    await page
      .getByRole("option", { name: /Expenses/i })
      .first()
      .click();
    await dlg2.getByRole("button", { name: "Save account" }).click();
    await expect(dlg2).toBeHidden({ timeout: 10_000 });

    await page
      .getByRole("button", { name: "More actions for Domestic Travel" })
      .click();
    await page.getByRole("menuitem", { name: "Merge into another" }).click();
    const mergeDialog = page.getByRole("dialog");
    await expect(mergeDialog.getByText("Merge preview")).toBeVisible({
      timeout: 10_000,
    });
    await mergeDialog.getByRole("button", { name: "Cancel" }).click();

    // Switch to Flat ledgers view
    await page.getByRole("button", { name: "Flat ledgers" }).click();
    await expect(page.getByText(/Total \(\d+ ledgers?\)/i)).toBeVisible();
  });
});
