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

test.describe("Step 5 E2E: GSTIN Auto-Fetch, Compliance & MSME, GSTR-2B, E-Invoice Honest GSP State & Hindi Toggle", () => {
  test("verifies GSTIN auto-fetch, MSME supplier creation, Compliance & MSME workspace, GSTR-2B matching, and language switcher", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page.context(), { role: "owner", name: "India First QA" });
    await createCompany(page.context().request, {
      legalName: "Deshmukh Tools & Spares Pvt Ltd",
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    // 1. /parties: Create MSME supplier using Auto-fetch GSTIN + Verify GSTINs
    await page.goto(`${app}/parties`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "New party" }).click();
    const dlg = page.getByRole("dialog");
    await expect(dlg).toBeVisible();
    await dlg.getByRole("combobox").first().click();
    await page.getByRole("option", { name: "Supplier" }).click();

    await dlg.locator("#party-name").fill("Narmada Precision Micro Works");
    await dlg.locator("#party-gstin").fill("27AABCA1234F1Z9");
    await dlg.getByRole("button", { name: "Auto-fetch" }).click();
    await expect(dlg.locator("#party-pan")).toHaveValue("AABCA1234F", {
      timeout: 5_000,
    });
    await dlg.locator("#party-msme").fill("UDYAM-MH-18-0007788");
    await dlg.getByRole("combobox", { name: "MSME Category" }).click();
    await page.getByRole("option", { name: /Micro \(43B\(h\)/i }).click();
    await dlg.getByRole("button", { name: "Create party" }).click();
    await expect(dlg).toBeHidden({ timeout: 10_000 });

    await page.getByRole("button", { name: "Verify GSTINs" }).click();
    await expect(
      page.getByText(/Bulk GSTIN Verification Complete/i),
    ).toBeVisible({ timeout: 10_000 });

    // 2. /gst/compliance: MSME Sec. 43B(h), Statutory Calendar & GSTR-2B JSON reconciliation
    await page.goto(`${app}/gst/compliance`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: /Compliance & MSME/i }),
    ).toBeVisible();

    await page.getByRole("tab", { name: "Statutory Calendar" }).click();
    await expect(
      page.getByText(/GSTR-1 Outward Supplies Statement/i),
    ).toBeVisible();

    await page.getByRole("tab", { name: "GSTR-2B Reconciliation" }).click();
    await page
      .locator("#gstr2b-raw")
      .fill(
        JSON.stringify({
          data: {
            docdata: {
              b2b: [
                {
                  ctin: "27AABCA1234F1Z9",
                  trdnm: "Narmada Precision Micro Works",
                  inv: [
                    {
                      inum: "NP-404",
                      dt: "10-11-2026",
                      txval: 2000,
                      igst: 0,
                      cgst: 180,
                      sgst: 180,
                    },
                  ],
                },
              ],
            },
          },
        }),
      );
    await page
      .getByRole("button", { name: /Reconcile GSTR-2B vs Books/i })
      .click();
    await expect(page.getByText(/Missing in Books: 1/i)).toBeVisible({
      timeout: 10_000,
    });

    // 3. /gst/e-invoices: Honest Connect GSP banner & MOCK label
    await page.goto(`${app}/gst/e-invoices`, { waitUntil: "networkidle" });
    await expect(
      page.getByText(/Connect GSP for Live NIC IRP/i),
    ).toBeVisible();

    // 4. /gst hub links & Hindi sidebar toggle
    await page.goto(`${app}/gst`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("link", { name: /Compliance & MSME/i }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /Tally XML/i })).toBeVisible();

    await page
      .getByRole("button", { name: /Language: English/i })
      .click();
    await expect(page.getByText("रिपोर्ट्स")).toBeVisible({ timeout: 10_000 });
    // Toggle back to English so clean default remains
    await page.getByRole("button", { name: /भाषा: हिन्दी/i }).click();
    await expect(page.getByText("Reports").first()).toBeVisible({
      timeout: 10_000,
    });
  });
});
