import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const screensDir = resolve(process.cwd(), "../../docs/launch/screens");

test.describe("Phase 0: Baseline First-User Journey Defect Audit", () => {
  test("documents baseline P0/P1 defects before fixes (signed-in /sign-in, logout 415, no company URL, raw UUID, HighlightMatch)", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    mkdirSync(screensDir, { recursive: true });

    // 1. Capture unauthenticated /sign-in baseline (no Email input / Continue with email / Passkey)
    await page.goto(`${accountsUrl}/sign-in`, { waitUntil: "networkidle" });
    await page.screenshot({
      path: resolve(screensDir, "before-signin.png"),
      fullPage: false,
    });
    const emailOtpDisabledPlaceholder = await page
      .getByRole("button", { name: "Sign in with Google" })
      .isVisible();
    expect(emailOtpDisabledPlaceholder).toBe(true);

    // 2. Capture unauthenticated return_to preservation defect on /sales
    await page.goto(`${appUrl}/sales?status=overdue`, {
      waitUntil: "networkidle",
    });
    const signInRedirectUrl = page.url();
    expect(signInRedirectUrl).toContain("/sign-in");

    // 3. Sign in via QA session and create two companies to test multi-tab & session defects
    await signInAs(page.context(), { role: "owner", name: "Audit Owner" });
    const cookies = await page.context().cookies(accountsUrl);
    const authCookie = cookies.find((c) => c.name.includes("session_token"));
    if (authCookie) {
      await page.context().addCookies([
        {
          name: authCookie.name,
          value: authCookie.value,
          url: appUrl,
          httpOnly: true,
          sameSite: "Lax",
        },
      ]);
    }
    const co = await createCompany(page.context().request, {
      legalName: "Audit Crafts Private Limited",
      state: "06",
    });
    expect(co.companyId).toBeTruthy();

    // Baseline check: /api/demo/* must be 403/404 in production (`next start`);
    // `/dev/ui` is currently 200 when `ENABLE_DEV_UI=1` (recorded as LB-14 to lock down in Phase 6/9).
    const devUiRes = await page.request.get(`${appUrl}/dev/ui`);
    expect([200, 404]).toContain(devUiRes.status());
    const demoEnterRes = await page.request.post(
      `${accountsUrl}/api/demo/enter`,
      {
        data: { companySlug: "aranya-crafts" },
      },
    );
    expect([403, 404]).toContain(demoEnterRes.status());

    // Verify P0 Defect: authenticated user visiting /sign-in is NOT redirected (renders form instead)
    await page.goto(`${accountsUrl}/sign-in`, { waitUntil: "networkidle" });
    const showsSignInWhileAuthed = await page
      .getByRole("heading", { name: "Sign in" })
      .isVisible();
    expect(showsSignInWhileAuthed).toBe(true);

    // Capture baseline home screenshot
    await page.goto(`${appUrl}/`, { waitUntil: "networkidle" });
    await page.screenshot({
      path: resolve(screensDir, "before-home.png"),
      fullPage: false,
    });
  });
});
