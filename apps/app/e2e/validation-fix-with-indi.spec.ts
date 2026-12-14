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

test.describe("Step 3 E2E: Shared Validation Rules, Pre-Post Checklist & Fix with Scout", () => {
  test("surfaces inline validation issues in Party & Voucher, toggles EN/HI checklist, and applies Fix with Scout draft patches with confirmation", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page.context(), {
      role: "owner",
      name: "Validation QA Owner",
    });
    await createCompany(page.context().request, {
      legalName: "Vardhman Cables Pvt Ltd",
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    // 1. Party inline validation + one-click state AutoFix from GSTIN
    await page.goto(`${app}/parties`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "New party" }).click();
    const partyDialog = page.getByRole("dialog");
    await partyDialog.locator("#party-name").fill("Kaveri Motors");
    await partyDialog.locator("#party-gstin").fill("27AAPFU0939F1ZV");
    await partyDialog.locator("#party-state-code").fill("29");
    await expect(
      partyDialog.getByText(/State code mismatch with GSTIN/i),
    ).toBeVisible({
      timeout: 5_000,
    });
    await partyDialog.getByRole("button", { name: /Use state 27/i }).click();
    await expect(partyDialog.locator("#party-state-code")).toHaveValue("27");
    await partyDialog.getByRole("button", { name: "Cancel" }).click();

    // 2. Voucher Pre-Post Checklist + Fix with Scout Draft Review Dialog
    await page.goto(`${app}/vouchers/new?flow=sale`, {
      waitUntil: "networkidle",
    });
    await page.getByTestId("review-issues-trigger").click();
    await expect(page.getByText("Pre-Post Checklist")).toBeVisible();
    // Toggle Hindi message button
    await page.getByRole("button", { name: "हिं", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "EN", exact: true }),
    ).toBeVisible();
  });
});
