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

test.describe("Sandbox.co.in Statutory Verification Flows (Offline Deterministic Mode)", () => {
  test("verifies /gst/settings IRP configuration, /parties IFSC/PAN/Udyam/Bank verification, /gst/compliance vendor track, and /gst/tds-tcs Sec. 206AA guard", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page.context(), {
      role: "owner",
      name: "Sandbox E2E Owner",
    });
    await createCompany(page.context().request, {
      legalName: "Siddhi Precision Assemblies Pvt Ltd",
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    // 1. /gst/settings: configure Sandbox GSP mode + NIC IRP credentials
    await page.goto(`${app}/gst/settings`, { waitUntil: "networkidle" });
    await expect(
      page.getByText(/Sandbox\.co\.in GSP & NIC IRP Credentials/i),
    ).toBeVisible();
    await page.locator("#irp-username").fill("SIDDHI_IRP_API");
    await page.locator("#irp-password").fill("secret_irp_pass_123");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Saved.")).toBeVisible({ timeout: 10_000 });
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.locator("#irp-username")).toHaveValue("SIDDHI_IRP_API");
    await expect(page.locator("#irp-password")).toHaveValue("");

    // 2. /parties: IFSC Lookup, Verify PAN, Verify Udyam, Verify Beneficiary
    await page.goto(`${app}/parties`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "New party" }).click();
    const dlg = page.getByRole("dialog");
    await expect(dlg).toBeVisible();
    await dlg.locator("#party-name").fill("Kaveri Steel Castings Pvt Ltd");
    await dlg.locator("#party-ifsc").fill("HDFC0000001");
    await dlg.getByRole("button", { name: "Lookup" }).click();
    await expect(dlg.locator("#party-bank-name")).toHaveValue(/HDFC/i, {
      timeout: 10_000,
    });

    await dlg.locator("#party-bank-account").fill("123456789012");
    await dlg.getByRole("button", { name: "Verify Beneficiary" }).click();
    await expect(dlg.getByText(/Account Active/i)).toBeVisible({
      timeout: 10_000,
    });

    await dlg.locator("#party-pan").fill("ABCPZ1230N");
    await dlg.getByRole("button", { name: "Verify PAN" }).click();
    await expect(dlg.getByText(/PAN is Inoperative/i)).toBeVisible({
      timeout: 10_000,
    });

    await dlg.locator("#party-msme").fill("UDYAM-MH-18-0001234");
    await dlg.getByRole("button", { name: "Verify Udyam" }).click();
    await expect(dlg.getByText(/Sec\. 43B\(h\) applies/i)).toBeVisible({
      timeout: 10_000,
    });
    await dlg.getByRole("button", { name: "Cancel" }).click();

    // 3. /gst/compliance: Vendor Return Track (Sec. 16(2)(aa))
    await page.goto(`${app}/gst/compliance`, { waitUntil: "networkidle" });
    await page.getByRole("tab", { name: "GSTR-2B Reconciliation" }).click();
    await page.locator("#vendor-track-gstin").fill("27AAPFU0939F1ZV");
    await page.getByRole("button", { name: "Check Return Track" }).click();
    await expect(page.getByText(/ITC Safe/i).first()).toBeVisible({
      timeout: 10_000,
    });
    await page.locator("#vendor-track-gstin").fill("27AABCA1234F1Z9");
    await page.getByRole("button", { name: "Check Return Track" }).click();
    await expect(page.getByText(/ITC at Risk/i).first()).toBeVisible({
      timeout: 10_000,
    });

    // 4. /gst/tds-tcs: PAN Verification & Sec. 206AA Alert
    await page.goto(`${app}/gst/tds-tcs`, { waitUntil: "networkidle" });
    await page.getByLabel("Deductee PAN").fill("ABCPZ1230N");
    await page.getByRole("button", { name: "Verify PAN" }).click();
    await expect(page.getByText(/Sec\. 206AA \(20%\)/i)).toBeVisible({
      timeout: 10_000,
    });
  });
});
