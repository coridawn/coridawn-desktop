import { expect, test } from "@playwright/test";
import { createSql } from "@coridawn/db";

const appUrl = process.env.E2E_CROSS_APP_URL ?? "http://app.localtest.me:3302";
const accountsUrl =
  process.env.E2E_CROSS_ACCOUNTS_URL ?? "http://accounts.localtest.me:3303";
const appOrigin = new URL(appUrl);
const evilUrl = `${appOrigin.protocol}//evil.localtest.me:${appOrigin.port}`;

test.describe("Cross-subdomain auth on localtest.me", () => {
  test("accounts sign-in authenticates app, logout clears both, evil subdomain fails 421", async ({
    page,
  }) => {
    const email = `cross-${Date.now()}@example.test`;
    const sql = createSql();

    // 1. Navigate to accounts.localtest.me so browser Origin/Referer match
    await page.goto(`${accountsUrl}/sign-in`, {
      waitUntil: "domcontentloaded",
    });

    // 2. Request Email OTP on accounts.localtest.me
    const sendRes = await page.evaluate(async (targetEmail) => {
      const r = await fetch("/api/auth/email-otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, purpose: "login" }),
      });
      return { status: r.status, json: await r.json() };
    }, email);
    expect(sendRes.status).toBe(200);
    expect(sendRes.json.ok).toBe(true);

    // 3. Read OTP from dev email sink (DB)
    const rows = await sql<{ metadata: { code?: string } }[]>`
      SELECT metadata
      FROM user_security_event
      WHERE event_type = 'DEV_EMAIL_SINK'
        AND email = ${email}
      ORDER BY created_at DESC
      LIMIT 1
    `;
    const code = rows[0]?.metadata?.code;
    expect(code).toMatch(/^\d{6}$/);

    // 4. Verify OTP & complete signup on accounts.localtest.me
    const verifyRes = await page.evaluate(
      async ({ targetEmail, otpCode }) => {
        const r = await fetch("/api/auth/email-otp/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: targetEmail, code: otpCode }),
        });
        return { status: r.status, json: await r.json() };
      },
      { targetEmail: email, otpCode: code! },
    );
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.json.mode).toBe("needs_signup");

    const signupRes = await page.evaluate(async (token) => {
      const r = await fetch("/api/auth/email-signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          signupToken: token,
          name: "Cross Domain Beta User",
          acceptTerms: true,
        }),
      });
      return { status: r.status, json: await r.json() };
    }, verifyRes.json.signupToken);
    expect(signupRes.status).toBe(200);
    expect(signupRes.json.ok).toBe(true);

    // 5. Verify cookie is scoped to .localtest.me
    const cookies = await page.context().cookies();
    const sessionCookie = cookies.find((c) => c.name.includes("session_token"));
    expect(sessionCookie).toBeTruthy();
    expect(sessionCookie?.domain.replace(/^\./, "")).toBe("localtest.me");

    // 6. Navigate to app.localtest.me — must already be authenticated via shared cookie
    await page.goto(`${appUrl}/onboarding`, { waitUntil: "domcontentloaded" });
    const appSession = await page.evaluate(async () => {
      const r = await fetch("/api/auth/session-status", { cache: "no-store" });
      return r.json();
    });
    expect(appSession.authenticated).toBe(true);
    expect(appSession.email).toBe(email);

    // 7. Unconfigured host evil.localtest.me must fail host validation (421)
    const evilResp = await page.goto(`${evilUrl}/`, {
      waitUntil: "domcontentloaded",
    });
    expect(evilResp?.status()).toBe(421);

    // 8. Sign out on app.localtest.me -> clears both app & accounts
    await page.goto(`${appUrl}/onboarding`, { waitUntil: "domcontentloaded" });
    const logoutRes = await page.evaluate(async () => {
      const r = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      return { status: r.status, json: await r.json() };
    });
    expect(logoutRes.status).toBe(200);

    const appAfter = await page.evaluate(async () => {
      const r = await fetch("/api/auth/session-status", { cache: "no-store" });
      return r.json();
    });
    expect(appAfter.authenticated).toBe(false);

    await page.goto(`${accountsUrl}/sign-in`, {
      waitUntil: "domcontentloaded",
    });
    const accountsAfter = await page.evaluate(async () => {
      const r = await fetch("/api/auth/session-status", { cache: "no-store" });
      return r.json();
    });
    expect(accountsAfter.authenticated).toBe(false);
  });
});
