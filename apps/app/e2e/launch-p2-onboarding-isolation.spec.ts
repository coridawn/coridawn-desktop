import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const qaSecret = process.env.QA_SESSION_SECRET ?? "";
const screensDir = resolve(process.cwd(), "../../docs/launch/screens");

async function signUpViaEmailOtp(params: {
  page: import("@playwright/test").Page;
  email: string;
  fullName: string;
  alreadyOnSignIn?: boolean;
}) {
  const { page, email, fullName, alreadyOnSignIn = false } = params;
  if (!alreadyOnSignIn) {
    await page.goto(`${accountsUrl}/sign-in`, { waitUntil: "networkidle" });
  } else {
    await page.waitForURL(/\/sign-in/, { timeout: 15_000 });
  }
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Continue with email" }).click();
  await expect(page.getByText(`sent to ${email}`)).toBeVisible();

  const otpRes = await page.request.get(
    `${accountsUrl}/api/qa-auth/latest-otp?email=${encodeURIComponent(email)}`,
    { headers: { "x-qa-secret": qaSecret } },
  );
  expect(otpRes.ok()).toBe(true);
  const otpJson = (await otpRes.json()) as { latestOtp: string | null };
  expect(otpJson.latestOtp).toMatch(/^\d{6}$/);

  const firstDigit = page.getByRole("textbox", { name: "6-digit code" });
  await firstDigit.click();
  await firstDigit.pressSequentially(otpJson.latestOtp!, { delay: 20 });

  await expect(
    page.getByRole("heading", { name: "Create your account" }),
  ).toBeVisible({ timeout: 15_000 });
  await page.getByLabel("Full name").fill(fullName);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Create account" }).click();

  await page.waitForURL(/\/enroll-passkey/, { timeout: 15_000 });
  await page.getByRole("button", { name: "Not now" }).click();
}

test.describe("Phase 2: Company-Scoped URLs, 4-Step Resumable Onboarding, Company Chooser & Team Invitations", () => {
  test("verifies 4-step resumable onboarding, sample data seeding, Company Chooser, concurrent multi-tab /c/{handle} isolation, 404 non-member guard, and CA invite acceptance", async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    mkdirSync(screensDir, { recursive: true });

    const suffix = randomUUID().slice(0, 6);
    const ownerEmail = `p2-owner-${suffix}@example.test`;
    const handleA = `kaveri-traders-${suffix}`;
    const handleB = `narmada-foods-${suffix}`;
    const caEmail = `p2-ca-${suffix}@example.test`;

    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));

    try {
      // 1. Sign up fresh user and skip passkey enrollment -> lands on /onboarding
      await signUpViaEmailOtp({
        page,
        email: ownerEmail,
        fullName: "Meenakshi Iyer",
      });
      await page.waitForURL(/\/onboarding/, { timeout: 20_000 });

      // Step 1: Industry
      await expect(
        page.getByRole("heading", { name: "What do you sell?" }),
      ).toBeVisible({ timeout: 15_000 });
      await page.screenshot({
        path: resolve(screensDir, "p2-onboarding-step1.png"),
        fullPage: false,
      });
      await page.getByRole("button", { name: "Continue" }).click();

      // Step 2: Goals
      await expect(
        page.getByRole("heading", { name: "What would you like help with?" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Continue" }).click();

      // Step 3: Business details + Handle + Reload Resumability
      await expect(
        page.getByRole("heading", { name: "Tell us about your business" }),
      ).toBeVisible();
      await page
        .getByLabel("Business Legal Name *")
        .fill(`Kaveri Traders ${suffix} Pvt Ltd`);
      await page
        .getByLabel("Trade Name (optional)")
        .fill(`Kaveri Traders ${suffix}`);
      await expect(page.getByLabel("Workspace URL Handle")).toHaveValue(
        handleA,
      );

      // Reload mid-step -> resumes directly on Step 3 with fields preserved
      await page.waitForTimeout(450);
      await page.reload({ waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: "Tell us about your business" }),
      ).toBeVisible({ timeout: 15_000 });
      await expect(page.getByLabel("Workspace URL Handle")).toHaveValue(
        handleA,
      );
      await page.screenshot({
        path: resolve(screensDir, "p2-onboarding-step3.png"),
        fullPage: false,
      });
      await page.getByRole("button", { name: "Continue" }).click();

      // Step 4: Starting point -> select Explore with sample data
      await expect(
        page.getByRole("heading", { name: "Bring your existing records" }),
      ).toBeVisible();
      await page.getByText("Explore with sample data").click();
      await page.screenshot({
        path: resolve(screensDir, "p2-onboarding-step4.png"),
        fullPage: false,
      });
      await page.getByRole("button", { name: "Continue" }).click();

      // Lands directly on /c/{handleA}
      await page.waitForURL(new RegExp(`/c/${handleA}`), { timeout: 30_000 });

      // Sample data check on /c/{handleA}/items
      await page.goto(`${appUrl}/c/${handleA}/items`, {
        waitUntil: "networkidle",
      });
      await expect(
        page.getByText("Stainless Water Bottle 1L (Sample)"),
      ).toBeVisible({ timeout: 15_000 });

      // 2. Create second company via /onboarding?new=1
      await page.goto(`${accountsUrl}/onboarding?new=1`, {
        waitUntil: "networkidle",
      });
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("button", { name: "Continue" }).click();
      await page
        .getByLabel("Business Legal Name *")
        .fill(`Narmada Foods ${suffix} LLP`);
      await page
        .getByLabel("Trade Name (optional)")
        .fill(`Narmada Foods ${suffix}`);
      await expect(page.getByLabel("Workspace URL Handle")).toHaveValue(
        handleB,
      );
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByText(/Explore with sample data/i).click();
      await page.getByRole("button", { name: "Continue" }).click();
      await page.waitForURL(new RegExp(`/c/${handleB}`), { timeout: 30_000 });

      // 3. Company Chooser on /choose (and root / since user has 2 companies)
      await page.goto(`${appUrl}/`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: "Choose a company" }),
      ).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(`Kaveri Traders ${suffix}`)).toBeVisible();
      await expect(page.getByText(`Narmada Foods ${suffix}`)).toBeVisible();
      await page.screenshot({
        path: resolve(screensDir, "p2-company-chooser.png"),
        fullPage: false,
      });

      // 4. Multi-tab simultaneous operation isolation in the SAME browser context
      const tabB = await context.newPage();
      await Promise.all([
        page.goto(`${appUrl}/c/${handleA}/vouchers/new?type=sale`, {
          waitUntil: "networkidle",
        }),
        tabB.goto(`${appUrl}/c/${handleB}/vouchers/new?type=sale`, {
          waitUntil: "networkidle",
        }),
      ]);

      await expect(
        page
          .getByRole("heading", {
            name: new RegExp(`Kaveri Traders ${suffix}`),
          })
          .first(),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        tabB
          .getByRole("heading", { name: new RegExp(`Narmada Foods ${suffix}`) })
          .first(),
      ).toBeVisible({ timeout: 15_000 });
      await expect(
        page.getByTestId("company-switcher-trigger"),
      ).toHaveAttribute("aria-label", new RegExp(`Kaveri Traders ${suffix}`));
      await expect(
        tabB.getByTestId("company-switcher-trigger"),
      ).toHaveAttribute("aria-label", new RegExp(`Narmada Foods ${suffix}`));

      const refA = `KAVERI-INV-${suffix}`;
      const refB = `NARMADA-INV-${suffix}`;

      for (const [tab, refTag] of [
        [page, refA],
        [tabB, refB],
      ] as const) {
        await tab.locator("#party-picker-button").click();
        await tab
          .getByRole("button", {
            name: /Meera Retail Enterprises \(Sample\)/i,
          })
          .first()
          .click();
        await tab.locator("#voucher-reference-input").click();
        await tab.keyboard.type(refTag);
        await tab.keyboard.press("Enter");
        await tab.locator("#line-0-desc").click();
        await tab
          .getByRole("button", { name: /Cotton Kurta Set \(Sample\)/i })
          .first()
          .click();
      }

      await Promise.all([
        page
          .getByRole("button", { name: /^Post$/i })
          .first()
          .click(),
        tabB
          .getByRole("button", { name: /^Post$/i })
          .first()
          .click(),
      ]);

      await Promise.all([
        expect(page.getByText(/Voucher Posted Successfully!/i)).toBeVisible({
          timeout: 20_000,
        }),
        expect(tabB.getByText(/Voucher Posted Successfully!/i)).toBeVisible({
          timeout: 20_000,
        }),
      ]);

      await Promise.all([
        page.goto(`${appUrl}/c/${handleA}/vouchers`, {
          waitUntil: "networkidle",
        }),
        tabB.goto(`${appUrl}/c/${handleB}/vouchers`, {
          waitUntil: "networkidle",
        }),
      ]);

      await expect(page.getByText(refA)).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(refB)).toHaveCount(0);
      await expect(tabB.getByText(refB)).toBeVisible({ timeout: 15_000 });
      await expect(tabB.getByText(refA)).toHaveCount(0);
      await tabB.close();

      // 5. Cross-company unauthorized access returns 404 (no leak)
      const unauthorizedRes = await page.goto(`${appUrl}/c/aranya-crafts`, {
        waitUntil: "domcontentloaded",
      });
      expect(unauthorizedRes?.status()).toBe(404);

      // 6. Invite external CA & accept in second incognito browser context
      await page.goto(`${appUrl}/c/${handleA}/settings/team`, {
        waitUntil: "networkidle",
      });
      await page.getByLabel("Work or CA email").fill(caEmail);
      await page.getByRole("button", { name: "Send invite" }).click();
      await expect(
        page.getByText(`Invitation sent to ${caEmail}.`),
      ).toBeVisible({ timeout: 10_000 });

      const invitePathEl = page
        .locator("code", { hasText: /^\/invite\// })
        .first();
      await expect(invitePathEl).toBeVisible();
      const invitePath = (await invitePathEl.textContent())!.trim();

      const caContext = await browser.newContext();
      const caPage = await caContext.newPage();
      try {
        await caPage.goto(`${appUrl}${invitePath}`, {
          waitUntil: "networkidle",
        });
        await expect(
          caPage.getByRole("heading", {
            name: new RegExp(`Join Kaveri Traders ${suffix}`),
          }),
        ).toBeVisible();
        await caPage.getByRole("link", { name: "Sign in to accept" }).click();
        await signUpViaEmailOtp({
          page: caPage,
          email: caEmail,
          fullName: "Raghavendra CA",
          alreadyOnSignIn: true,
        });
        await caPage.waitForURL(new RegExp(`/invite/`), { timeout: 15_000 });
        await caPage
          .getByRole("button", {
            name: new RegExp(`Accept & open Kaveri Traders ${suffix}`),
          })
          .click();
        await caPage.waitForURL(new RegExp(`/c/${handleA}`), {
          timeout: 20_000,
        });
      } finally {
        await caContext.close();
      }

      expect(pageErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
