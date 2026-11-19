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

test.describe("Step 6 E2E: Settings Rebuild, Multi-Role RBAC & Company Lifecycle", () => {
  test("verifies live setup checklist, External CA role & sessions, custom domain, and typed 30-day grace deletion", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await signInAs(page.context(), {
      role: "owner",
      name: "Lifecycle QA Owner",
    });
    const created = await createCompany(page.context().request, {
      legalName: "Kaveri Precision Castings Pvt Ltd",
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    // 1. /settings/profile: Live DB Setup Checklist
    await page.goto(`${app}/settings/profile`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: "Company setup checklist" }),
    ).toBeVisible();
    await expect(page.getByText(/\/ 5 complete/i)).toBeVisible();
    await expect(
      page.getByText("Configure Business Name, State & GSTIN"),
    ).toBeVisible();

    // 2. /settings/team: 5-role Permission Matrix (including External CA) + Active Sessions
    await page.goto(`${app}/settings/team`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: "Role permission matrix" }),
    ).toBeVisible();
    await expect(page.getByText("External CA (Read-Only)")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Active login sessions" }),
    ).toBeVisible();

    // 3. /settings/developer: Custom Domain + Typed Company Name Danger Zone
    await page.goto(`${app}/settings/developer`, { waitUntil: "networkidle" });
    await page.locator("#custom-domain").fill("books.kaveri-qa.in");
    await page.getByRole("button", { name: "Save domain" }).click();
    await expect(page.getByText(/Add the TXT record below/i)).toBeVisible({
      timeout: 10_000,
    });

    await page
      .getByLabel("Type company name to confirm deletion")
      .fill("Kaveri Precision Castings Pvt Ltd");
    await page
      .getByRole("button", { name: /Schedule delete \(30-day grace\)/i })
      .click();
    await expect(
      page.getByText(/Scheduled for permanent purge after/i),
    ).toBeVisible({ timeout: 10_000 });

    await page
      .getByRole("button", { name: "Cancel scheduled deletion" })
      .click();
    await expect(
      page.getByText(/Scheduled company deletion cancelled/i),
    ).toBeVisible({ timeout: 10_000 });

    // 4. Multi-role RBAC: sign in as viewer on same company -> write controls locked
    await signInAs(page.context(), {
      role: "viewer",
      companyId: created.companyId,
      name: "External CA Auditor QA",
    });
    await addCookiesForBothOrigins(page);

    await page.goto(`${app}/books/accounts`, { waitUntil: "networkidle" });
    await expect(page.getByRole("button", { name: "Add account" })).toHaveCount(
      0,
    );

    await page.goto(`${app}/settings/profile`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("button", { name: "Save business profile" }),
    ).toHaveCount(0);
  });
});
