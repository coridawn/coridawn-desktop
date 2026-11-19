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

test.describe("Step 2 E2E: Charges Master, Duplicate Safety, Statutory TDS/TCS & Service Vouchers", () => {
  test("creates charge master, blocks/warns duplicates, and renders /gst/tds-tcs with ITA 2025 schedules", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page.context(), { role: "owner", name: "Charges QA Owner" });
    await createCompany(page.context().request, {
      legalName: "Shakti Engineering & Freight Pvt Ltd",
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    // 1. Open /gst/tds-tcs -> verify ITA 2025 rate schedule & create a Charge Master
    await page.goto(`${app}/gst/tds-tcs`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: /FY 2026.*TDS \/ TCS Rate Schedule/i }),
    ).toBeVisible();
    await expect(page.getByText(/Freight & Forwarding/i).first()).toBeVisible();

    await page.getByRole("button", { name: /New charge/i }).click();
    const dlg = page.getByRole("dialog");
    await expect(dlg).toBeVisible();
    // Test duplicate warning against seeded "Freight & Forwarding"
    await dlg.locator("#master-charge-name").fill("Freight Forwarding");
    await expect(dlg.getByText(/Duplicate already in your books/i)).toBeVisible(
      {
        timeout: 5_000,
      },
    );

    // Save a unique landed-cost charge
    await dlg.locator("#master-charge-name").fill("Transit Insurance Premium");
    await dlg.getByRole("button", { name: /Save charge/i }).click();
    await expect(dlg).toBeHidden({ timeout: 10_000 });
    await expect(page.getByText("Transit Insurance Premium")).toBeVisible();

    // 2. Duplicate warning on /parties New Party dialog + PAN / TDS section inputs
    await page.goto(`${app}/parties`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "New party" }).click();
    const partyDialog = page.getByRole("dialog");
    await partyDialog.getByRole("combobox").first().click();
    await page.getByRole("option", { name: "Supplier" }).click();
    await partyDialog.locator("#party-name").fill("Shree Contractor Agency");
    await partyDialog.locator("#party-pan").fill("AABCS1234F");
    await partyDialog.getByRole("button", { name: "Create party" }).click();
    await expect(partyDialog).toBeHidden({ timeout: 10_000 });

    // Trigger "Duplicate" check when re-entering normalized equivalent
    await page.getByRole("button", { name: "New party" }).click();
    const dupDialog = page.getByRole("dialog");
    await dupDialog.getByRole("combobox").first().click();
    await page.getByRole("option", { name: "Supplier" }).click();
    await dupDialog.locator("#party-name").fill("Shree Contractor");
    await expect(
      dupDialog.getByText(/Duplicate already in your books/i),
    ).toBeVisible({
      timeout: 5_000,
    });
    await dupDialog.getByRole("button", { name: "Cancel" }).click();

    // 3. Purchase voucher with Service mode + TDS section selector + New Charge picker
    await page.goto(`${app}/vouchers/new?flow=purchase`, {
      waitUntil: "networkidle",
    });
    const serviceLabel = page.getByText(
      /Service entry \(SAC, no stock movement\)/i,
    );
    await expect(serviceLabel).toBeVisible();
    await serviceLabel.click();
    await expect(page.locator("#service-billing-mode")).toBeVisible();

    // Check Add Charge & TDS section controls inside TotalsStack render human labels, never raw UUIDs
    await page.getByRole("button", { name: "Add Charge" }).click();
    const chargeSelect = page
      .getByRole("combobox")
      .filter({ hasText: /Freight & Forwarding|Select charge/i })
      .first();
    await expect(chargeSelect).toBeVisible();
    const chargeText = await chargeSelect.innerText();
    expect(chargeText).toContain("Freight & Forwarding");
    expect(chargeText).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);

    await page.getByRole("button", { name: "TDS" }).click();
    await expect(
      page.getByRole("combobox", { name: "TDS section" }),
    ).toBeVisible();
  });
});
