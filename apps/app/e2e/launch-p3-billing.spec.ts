import { createHmac, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { createSql } from "@indisoftpro/db";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const qaSecret = process.env.QA_SESSION_SECRET ?? "";
const webhookSecret =
  process.env.CASHFREE_SECRET_KEY || "mock_cashfree_secret_key_dev";
const screensDir = resolve(process.cwd(), "../../docs/launch/screens");

function signCashfreeWebhook(timestamp: string, rawBody: string): string {
  return createHmac("sha256", webhookSecret)
    .update(`${timestamp}${rawBody}`)
    .digest("base64");
}

async function signUpViaEmailOtp(params: {
  page: import("@playwright/test").Page;
  email: string;
  fullName: string;
}) {
  const { page, email, fullName } = params;
  await page.goto(`${accountsUrl}/sign-in`, { waitUntil: "networkidle" });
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

test.describe("Phase 3: Plans, Trials, Promo Anti-Abuse, Cashfree Webhooks & Server Entitlements", () => {
  test("verifies 4 plan tiers, ₹20 promo checkout, promo abuse guard, 1-company Starter cap, free CA invite, and webhook past_due -> locked -> active recovery", async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    mkdirSync(screensDir, { recursive: true });

    const suffix = randomUUID().slice(0, 6);
    const ownerEmail = `p3-owner-${suffix}@example.test`;
    const caEmail = `p3-ca-${suffix}@example.test`;
    const sharedPromoUpi = `p3promo_${suffix}@okhdfcbank`;
    const handleA = `saraswati-mart-${suffix}`;
    const handleB = `saraswati-exports-${suffix}`;

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    const dbSql = createSql();

    try {
      await signUpViaEmailOtp({
        page,
        email: ownerEmail,
        fullName: "Neha Kulkarni",
      });

      await page.waitForURL(/\/onboarding/, { timeout: 20_000 });
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("button", { name: "Continue" }).click();
      await page
        .getByLabel("Business Legal Name *")
        .fill(`Saraswati Mart ${suffix} Pvt Ltd`);
      await page
        .getByLabel("Trade Name (optional)")
        .fill(`Saraswati Mart ${suffix}`);
      await expect(page.getByLabel("Workspace URL Handle")).toHaveValue(
        handleA,
      );
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByText(/Explore with sample data/i).click();
      await page.getByRole("button", { name: "Continue" }).click();

      await page.waitForURL(new RegExp(`/c/${handleA}`), { timeout: 35_000 });

      // 1. Sidebar Trial Footer Pill
      await expect(page.getByTestId("sidebar-trial-status")).toContainText(
        /Trial/i,
      );
      await expect(page.getByTestId("sidebar-billing-pill")).toContainText(
        "Subscribe for ₹20",
      );
      await page.screenshot({
        path: resolve(screensDir, "p3-trial-footer.png"),
        fullPage: false,
      });

      // 2. Plans Page: 4 Canonical Tiers + Zero Voucher Caps + Comparison Grid
      await page.goto(`${appUrl}/c/${handleA}/billing/plans`, {
        waitUntil: "networkidle",
      });
      for (const tier of ["starter", "growth", "pro", "scale"]) {
        await expect(page.getByTestId(`plan-card-${tier}`)).toBeVisible();
      }
      await expect(page.getByText("₹299").first()).toBeVisible();
      await expect(page.getByText("₹799").first()).toBeVisible();
      await expect(page.getByText("₹1,799").first()).toBeVisible();
      await expect(page.getByText("₹3,999").first()).toBeVisible();
      await expect(page.getByText("₹20 promo").first()).toBeVisible();
      await expect(page.getByText("Unlimited").first()).toBeVisible();

      await page.screenshot({
        path: resolve(screensDir, "p3-billing-plans.png"),
        fullPage: true,
      });

      // 3. Checkout Starter ₹20 Promo
      await page.getByTestId("choose-plan-starter").click();
      await page.getByLabel("UPI ID / VPA").fill(sharedPromoUpi);
      await page.getByTestId("subscribe-submit-btn").click();
      await expect(page.getByText(/activated with ₹20 promo/i)).toBeVisible({
        timeout: 15_000,
      });

      await page.goto(`${appUrl}/c/${handleA}/billing`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByText("14-day promo applied")).toBeVisible();
      await expect(page.getByText("1 max")).toBeVisible();
      await expect(page.getByText("2 + 1 CA")).toBeVisible();
      await expect(page.getByText(/^INV-/).first()).toBeVisible();

      // 4. Active Starter Server Enforcement:
      // (a) 1-Company Cap blocks creating Company #2
      await page.goto(`${accountsUrl}/onboarding?new=1`, {
        waitUntil: "networkidle",
      });
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("button", { name: "Continue" }).click();
      await page
        .getByLabel("Business Legal Name *")
        .fill(`Saraswati Exports ${suffix} LLP`);
      await page
        .getByLabel("Trade Name (optional)")
        .fill(`Saraswati Exports ${suffix}`);
      await expect(page.getByLabel("Workspace URL Handle")).toHaveValue(
        handleB,
      );
      await page.getByRole("button", { name: "Continue" }).click();
      await page.getByRole("button", { name: "Continue" }).click();
      await expect(page.getByText(/Company limit reached/i)).toBeVisible({
        timeout: 15_000,
      });

      // (b) Cost & Profit Centre feature gate returns Upgrade prompt on active Starter
      await page.goto(`${appUrl}/c/${handleA}/accounting/cost-centres`, {
        waitUntil: "networkidle",
      });
      const newCcBtn = page
        .getByRole("button", { name: /New cost centre/i })
        .first();
      await expect(newCcBtn).toBeVisible({ timeout: 10_000 });
      await newCcBtn.click();
      await page.locator("#cpc-form-name").fill(`Blocked CC ${suffix}`);
      await page
        .getByRole("button", { name: /Create|Save/i })
        .last()
        .click();
      await expect(
        page
          .getByText(/Upgrade your plan|not included in the Starter/i)
          .first(),
      ).toBeVisible({ timeout: 10_000 });
      await page.keyboard.press("Escape");

      // (c) Promo abuse guard: second user/company attempting promo with SAME UPI VPA sees rejection notice
      const u2Suffix = `${suffix}b`;
      const u2Handle = `promo-dup-${u2Suffix}`;
      const u2Context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
      });
      const u2Page = await u2Context.newPage();
      try {
        await signUpViaEmailOtp({
          page: u2Page,
          email: `p3-u2-${u2Suffix}@example.test`,
          fullName: "Rajesh Shah",
        });
        await u2Page.waitForURL(/\/onboarding/, { timeout: 20_000 });
        await u2Page.getByRole("button", { name: "Continue" }).click();
        await u2Page.getByRole("button", { name: "Continue" }).click();
        await u2Page
          .getByLabel("Business Legal Name *")
          .fill(`Promo Dup ${u2Suffix} Pvt Ltd`);
        await u2Page
          .getByLabel("Trade Name (optional)")
          .fill(`Promo Dup ${u2Suffix}`);
        await expect(u2Page.getByLabel("Workspace URL Handle")).toHaveValue(
          u2Handle,
        );
        await u2Page.getByRole("button", { name: "Continue" }).click();
        await u2Page.getByRole("button", { name: "Continue" }).click();
        await u2Page.waitForURL(new RegExp(`/c/${u2Handle}`), {
          timeout: 35_000,
        });

        await u2Page.goto(`${appUrl}/c/${u2Handle}/billing/plans`, {
          waitUntil: "networkidle",
        });
        await u2Page.getByTestId("choose-plan-starter").click();
        await u2Page.getByLabel("UPI ID / VPA").fill(sharedPromoUpi);
        await u2Page.getByTestId("subscribe-submit-btn").click();
        await expect(
          u2Page.getByText(/already been claimed for this UPI ID/i).first(),
        ).toBeVisible({ timeout: 15_000 });
      } finally {
        await u2Context.close();
      }

      // (c) Free external CA seat invitation STILL succeeds on Starter
      await page.goto(`${appUrl}/c/${handleA}/settings/team`, {
        waitUntil: "networkidle",
      });
      await page.getByLabel("Work or CA email").fill(caEmail);
      await page.getByRole("button", { name: "Send invite" }).click();
      await expect(
        page.getByText(`Invitation sent to ${caEmail}.`),
      ).toBeVisible({ timeout: 10_000 });

      // 5. Webhook Lifecycle: HMAC reject -> past_due grace -> locked read-only -> idempotent replay -> recovery
      const companyRows = (await dbSql`
        SELECT id::text AS id FROM company WHERE handle = ${handleA} LIMIT 1
      `) as Array<{ id: string }>;
      const companyId = companyRows[0]!.id;

      // Check tampered signature returns 401
      const badRes = await page.request.post(
        `${appUrl}/api/billing/webhooks/cashfree`,
        {
          headers: {
            "x-webhook-timestamp": String(Math.floor(Date.now() / 1000)),
            "x-webhook-signature": "tampered-sig",
          },
          data: JSON.stringify({
            event_id: `bad_${suffix}`,
            type: "PAYMENT_FAILED",
          }),
        },
      );
      expect(badRes.status()).toBe(401);

      const postWebhook = async (eventId: string, type: string) => {
        const ts = String(Math.floor(Date.now() / 1000));
        const raw = JSON.stringify({
          event_id: eventId,
          type,
          data: {
            subscription: {
              subscription_tags: { company_id: companyId },
            },
          },
        });
        return page.request.post(`${appUrl}/api/billing/webhooks/cashfree`, {
          headers: {
            "x-webhook-timestamp": ts,
            "x-webhook-signature": signCashfreeWebhook(ts, raw),
            "content-type": "application/json",
          },
          data: raw,
        });
      };

      const failRes = await postWebhook(
        `evt_p3_fail_${suffix}`,
        "PAYMENT_FAILED",
      );
      expect(failRes.status()).toBe(200);
      await page.goto(`${appUrl}/c/${handleA}`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("billing-grace-banner")).toBeVisible();

      const lockEvtId = `evt_p3_lock_${suffix}`;
      const lockRes = await postWebhook(lockEvtId, "GRACE_EXPIRED");
      expect(lockRes.status()).toBe(200);

      // Idempotent duplicate check
      const dupRes = await postWebhook(lockEvtId, "GRACE_EXPIRED");
      expect(dupRes.status()).toBe(200);
      expect(await dupRes.json()).toMatchObject({ duplicate: true });

      await page.goto(`${appUrl}/c/${handleA}`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("billing-lock-banner")).toBeVisible();
      await expect(page.getByTestId("sidebar-billing-pill")).toContainText(
        /Locked/i,
      );
      await page.screenshot({
        path: resolve(screensDir, "p3-locked-banner.png"),
        fullPage: false,
      });

      // Exports & reports remain open while locked; writes are blocked
      const reportsRes = await page.goto(`${appUrl}/c/${handleA}/reports`, {
        waitUntil: "networkidle",
      });
      expect(reportsRes?.status()).toBe(200);

      await page.goto(`${appUrl}/c/${handleA}/vouchers/new?type=sale`, {
        waitUntil: "networkidle",
      });
      await page.locator("#party-picker-button").click();
      await page
        .getByRole("button", { name: /Meera Retail Enterprises \(Sample\)/i })
        .first()
        .click();
      await page.locator("#line-0-desc").click();
      await page
        .getByRole("button", { name: /Cotton Kurta Set \(Sample\)/i })
        .first()
        .click();
      await page
        .getByRole("button", { name: /^Post$/i })
        .first()
        .click();
      await expect(
        page.getByText(/locked in read-only mode|Renew your plan/i).first(),
      ).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(/Voucher Posted Successfully!/i)).toHaveCount(
        0,
      );

      // Unlock via PAYMENT_SUCCESS webhook
      const recoverRes = await postWebhook(
        `evt_p3_recover_${suffix}`,
        "PAYMENT_SUCCESS",
      );
      expect(recoverRes.status()).toBe(200);
      await page.goto(`${appUrl}/c/${handleA}`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("billing-lock-banner")).toHaveCount(0);

      expect(pageErrors).toEqual([]);
    } finally {
      await dbSql`DELETE FROM billing_promo_redemption WHERE upi_vpa_hash IS NOT NULL AND redeemed_by_company_id IN (SELECT id FROM company WHERE handle = ${handleA})`.catch(
        () => {},
      );
      await dbSql.end().catch(() => {});
      await context.close();
    }
  });
});
