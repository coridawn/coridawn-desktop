import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const qaSecret = process.env.QA_SESSION_SECRET ?? "";
const screensDir = resolve(process.cwd(), "../../docs/launch/screens");

test.describe("Phase 1: Authentication, Passkeys, Email OTP, Domains & Account Security", () => {
  test("verifies sign-in UI, open-redirect protection, email 6-digit OTP signup, WebAuthn passkey enroll + login, signed-in /sign-in redirect, and multi-tab logout", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    mkdirSync(screensDir, { recursive: true });

    const context = await browser.newContext();
    const page = await context.newPage();

    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    // Setup Chromium virtual WebAuthn authenticator on primary page
    const cdp = await context.newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    const { authenticatorId } = await cdp.send(
      "WebAuthn.addVirtualAuthenticator",
      {
        options: {
          protocol: "ctap2",
          transport: "internal",
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      },
    );

    try {
      // 1. Defect 1.1(b): Unauthenticated visit preserves return_to
      await page.goto(`${appUrl}/sales?status=overdue`, {
        waitUntil: "networkidle",
      });
      expect(page.url()).toContain(`${accountsUrl}/sign-in`);
      expect(decodeURIComponent(page.url())).toContain(
        "return_to=/sales?status=overdue",
      );

      // 2. Defect 1.1(f): Open redirect rejected
      await page.goto(
        `${accountsUrl}/sign-in?return_to=${encodeURIComponent("https://evil.example/phish")}`,
        { waitUntil: "networkidle" },
      );
      expect(page.url()).toBe(`${accountsUrl}/sign-in`);
      await page.goto(
        `${accountsUrl}/sign-in?return_to=${encodeURIComponent("//evil.example/phish")}`,
        { waitUntil: "networkidle" },
      );
      expect(page.url()).toBe(`${accountsUrl}/sign-in`);

      // Capture redesigned Sign-In screenshot
      await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
      await page.screenshot({
        path: resolve(screensDir, "p1-signin.png"),
        fullPage: false,
      });

      // Production build must never show dev-only Demo Workspaces buttons
      await expect(
        page.getByRole("button", { name: /Enter Aranya Crafts/i }),
      ).toHaveCount(0);

      // Continue with email button disabled until valid email
      const continueBtn = page.getByRole("button", {
        name: "Continue with email",
      });
      await expect(continueBtn).toBeDisabled();

      const email = `p1-test-${randomUUID().slice(0, 8)}@example.test`;
      await page.getByLabel("Email").fill("not-an-email");
      await expect(continueBtn).toBeDisabled();
      await page.getByLabel("Email").fill(email);
      await expect(continueBtn).toBeEnabled();
      await continueBtn.click();

      // Wait for OTP code screen
      await expect(page.getByText(`sent to ${email}`)).toBeVisible();

      // Read OTP from QA sink
      const otpRes = await page.request.get(
        `${accountsUrl}/api/qa-auth/latest-otp?email=${encodeURIComponent(email)}`,
        { headers: { "x-qa-secret": qaSecret } },
      );
      expect(otpRes.ok()).toBe(true);
      const otpJson = (await otpRes.json()) as { latestOtp: string | null };
      expect(otpJson.latestOtp).toMatch(/^\d{6}$/);

      // Type 6-digit OTP into first digit slot -> Base UI OTPField auto-advances and auto-submits into Create your account
      const firstDigit = page.getByRole("textbox", { name: "6-digit code" });
      await firstDigit.click();
      await firstDigit.pressSequentially(otpJson.latestOtp!, { delay: 20 });

      await expect(
        page.getByRole("heading", { name: "Create your account" }),
      ).toBeVisible({ timeout: 15_000 });
      await page.getByLabel("Full name").fill("Riya Sharma");
      await page.getByRole("checkbox").check();
      await page.getByRole("button", { name: "Create account" }).click();

      // Should land on /enroll-passkey ("Faster, safer login")
      await page.waitForURL(/\/enroll-passkey/, { timeout: 15_000 });
      await expect(
        page.getByRole("heading", { name: "Faster, safer login" }),
      ).toBeVisible();
      await page.screenshot({
        path: resolve(screensDir, "p1-enroll-passkey.png"),
        fullPage: false,
      });

      // Add passkey using virtual authenticator
      await page.getByRole("button", { name: "Add passkey" }).click();
      await page.waitForURL((u) => !u.pathname.includes("/enroll-passkey"), {
        timeout: 20_000,
      });

      // Verify /account Security Page
      await page.goto(`${accountsUrl}/account`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: "Account and security" }),
      ).toBeVisible();
      await expect(page.getByText("This device")).toBeVisible();
      await expect(page.getByText(email)).toBeVisible();
      await page.screenshot({
        path: resolve(screensDir, "p1-account-security.png"),
        fullPage: false,
      });

      // Defect 1.1(a): Authenticated user visiting /sign-in is redirected immediately
      const signInWhileAuthedRes = await page.goto(`${accountsUrl}/sign-in`, {
        waitUntil: "domcontentloaded",
      });
      expect(signInWhileAuthedRes).not.toBeNull();
      expect(page.url()).not.toContain("/sign-in");

      // Create second tab on app & verify Cache-Control no-store on app route
      const tab2 = await context.newPage();
      const appTabRes = await tab2.goto(`${appUrl}/sales`, {
        waitUntil: "domcontentloaded",
      });
      expect(appTabRes?.headers()["cache-control"] ?? "").toContain("no-store");

      // Multi-tab logout from /account
      await page.goto(`${accountsUrl}/account`, { waitUntil: "networkidle" });
      await page.getByRole("button", { name: /Riya Sharma/i }).click();
      await page.getByRole("button", { name: "Log out" }).click();
      await page.waitForURL(/\/sign-in/, { timeout: 15_000 });

      // Session is revoked server-side -> /api/auth/session-status reports authenticated=false
      const statusAfter = await page.request.get(
        `${appUrl}/api/auth/session-status`,
      );
      const statusJson = (await statusAfter.json()) as {
        authenticated: boolean;
      };
      expect(statusJson.authenticated).toBe(false);

      // Sign back in via Passkey ("Sign in with passkey")
      await page.getByRole("button", { name: "Sign in with passkey" }).click();
      await page.waitForURL((u) => !u.pathname.includes("/sign-in"), {
        timeout: 20_000,
      });

      const statusPasskey = await page.request.get(
        `${accountsUrl}/api/auth/session-status`,
      );
      expect(
        ((await statusPasskey.json()) as { authenticated: boolean })
          .authenticated,
      ).toBe(true);

      await tab2.close();
      expect(pageErrors).toEqual([]);
    } finally {
      await cdp
        .send("WebAuthn.removeVirtualAuthenticator", { authenticatorId })
        .catch(() => {});
      await context.close();
    }
  });
});
