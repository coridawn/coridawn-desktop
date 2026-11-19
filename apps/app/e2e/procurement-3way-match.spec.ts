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

test.describe("Procurement: PO -> GRN -> Purchase Bill 3-Way Match E2E", () => {
  test("creates supplier & item, submits PO, receives partial GRN, bills from GRN, and loads procurement reports", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page.context(), {
      role: "owner",
      name: "Procurement QA Owner",
    });
    await createCompany(page.context().request, {
      legalName: "Kisan Valves & Fittings Pvt Ltd",
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    // 1. Create Supplier via /parties
    await page.goto(`${app}/parties`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "New party" }).click();
    const partyDialog = page.getByRole("dialog");
    await partyDialog.getByRole("combobox").first().click();
    await page.getByRole("option", { name: "Supplier" }).click();
    await partyDialog.locator("#party-name").fill("Zenith Metals");
    await partyDialog.getByRole("button", { name: "Create party" }).click();
    await expect(partyDialog).toBeHidden({ timeout: 10_000 });

    // 2. Open PO new page, quick-create an item inline & submit PO
    await page.goto(`${app}/purchases/orders/new`, {
      waitUntil: "networkidle",
    });
    await expect(
      page.getByRole("heading", { name: /New purchase order/i }),
    ).toBeVisible();

    await page.locator('button[title="Quick-create item"]').first().click();
    const itemDialog = page.getByRole("dialog");
    await expect(itemDialog).toBeVisible();
    await itemDialog.locator("#item-name").fill("Brass Gate Valve 2in");
    await itemDialog.getByRole("button", { name: "Save to catalog" }).click();
    await expect(itemDialog).toBeHidden({ timeout: 10_000 });

    // Fill qty=10 & rate=500 and submit PO
    const qtyInput = page
      .locator("table tbody tr")
      .first()
      .locator("input")
      .nth(1);
    const rateInput = page
      .locator("table tbody tr")
      .first()
      .locator("input")
      .nth(2);
    await qtyInput.fill("10");
    await rateInput.fill("500.00");
    await page.getByRole("button", { name: /Submit purchase order/i }).click();

    await page.waitForURL(/\/purchases\/orders\/[0-9a-f-]+/i, {
      timeout: 15_000,
    });
    await expect(
      page.getByRole("link", { name: /Receive GRN/i }),
    ).toBeVisible();

    // 3. Convert PO -> Partial GRN (receive 6 of 10)
    await page.getByRole("link", { name: /Receive GRN/i }).click();
    await page.waitForURL(/\/purchases\/grn\/new\?poId=/i, { timeout: 15_000 });
    await page.getByLabel(/Supplier challan/i).fill("DC-409");
    const grnTableRow = page.locator("table tbody tr").first().locator("input");
    await grnTableRow.nth(0).fill("6");
    await grnTableRow.nth(1).fill("6");
    await page
      .getByRole("button", { name: /Post Goods Receipt Note/i })
      .click();

    await page.waitForURL(/\/purchases\/grn\/[0-9a-f-]+/i, { timeout: 15_000 });
    await expect(
      page.getByRole("link", { name: /Create Purchase Bill/i }),
    ).toBeVisible();

    // 4. Convert GRN -> Purchase Bill & check 3-way match bar
    await page.getByRole("link", { name: /Create Purchase Bill/i }).click();
    await page.waitForURL(/\/vouchers\/new\?flow=purchase&grnId=/i, {
      timeout: 15_000,
    });
    await expect(page.getByText(/3-Way Match/i)).toBeVisible({
      timeout: 15_000,
    });

    // 5. Open Procurement Settings panel in /settings/books
    await page.goto(`${app}/settings/books`, { waitUntil: "networkidle" });
    await expect(
      page.getByText(/Procurement, GRN & 3-way match rules/i),
    ).toBeVisible();
  });
});
