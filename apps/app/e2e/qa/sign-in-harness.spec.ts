import { expect, test } from "@playwright/test";
import {
  appBaseUrl,
  createCompany,
  ensurePhaseOneEvidenceDirectory,
  signInAs,
} from "../support/qa-session";

test.describe("test-only sign-in harness", () => {
  test("owner creates a company and opens its dashboard", async ({ page }) => {
    await signInAs(page.context(), { role: "owner", name: "QA Owner" });
    const company = await createCompany(page.context().request);

    await page.goto(`${appBaseUrl()}/dashboard`);
    await expect(
      page.getByRole("heading", { name: "Business overview" }),
    ).toBeVisible();

    const evidenceDir = ensurePhaseOneEvidenceDirectory();
    await page.screenshot({
      path: `${evidenceDir}/owner-dashboard.png`,
      fullPage: true,
    });

    const sessionResponse = await page
      .context()
      .request.get(
        `${process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301"}/api/auth/get-session`,
      );
    expect(sessionResponse.ok()).toBeTruthy();
    const sessionBody: unknown = await sessionResponse.json();
    expect(sessionBody).toMatchObject({
      session: { activeCompanyId: company.companyId },
    });
  });

  test("viewer cannot save or post a voucher", async ({ page }) => {
    await signInAs(page.context(), { role: "owner", name: "QA Company Owner" });
    const company = await createCompany(page.context().request);
    await signInAs(page.context(), {
      role: "viewer",
      companyId: company.companyId,
      name: "QA Viewer",
    });

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await expect(page.getByRole("heading", { name: /sale/i })).toBeVisible();
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(
      page.getByText("View-only role cannot record or modify vouchers.", {
        exact: true,
      }),
    ).toBeVisible();
  });
});
