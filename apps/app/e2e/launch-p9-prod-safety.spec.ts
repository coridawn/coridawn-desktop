import { expect, test } from "@playwright/test";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";

test.describe("Phase 9: Production Safety & Dev/Demo Route Lockdown", () => {
  test("verifies all dev, demo, and QA routes are unreachable in production builds", async ({
    page,
  }) => {
    // Dev gallery and icon studio must return 404 in production
    for (const path of [
      "/dev",
      "/dev/ui",
      "/dev/icons",
      "/api/dev/ui-tokens",
    ]) {
      const res = await page.request.get(`${appUrl}${path}`);
      expect(res.status(), `${path} must return 404 in production`).toBe(404);
    }

    // Legacy QA session rewrite is omitted in production builds
    const qaRoute = await page.request.post(`${appUrl}/api/_qa/session`, {
      data: {},
    });
    expect(qaRoute.status(), "/api/_qa/session must return 404 in prod").toBe(
      404,
    );

    const qaOtpRoute = await page.request.get(
      `${accountsUrl}/api/qa-auth/latest-otp?email=test@example.com`,
    );
    expect(
      qaOtpRoute.status(),
      "accounts /api/qa-auth/latest-otp must return 404 in prod",
    ).toBe(404);

    // Demo persona switcher & quick-enter APIs must return 403 in production
    const personasRes = await page.request.get(`${appUrl}/api/demo/personas`);
    expect(
      personasRes.status(),
      "/api/demo/personas must return 403 in production",
    ).toBe(403);

    const switchRes = await page.request.post(
      `${appUrl}/api/demo/switch-persona`,
      {
        data: { userId: "any" },
      },
    );
    expect(
      switchRes.status(),
      "/api/demo/switch-persona must return 403 in production",
    ).toBe(403);

    const enterRes = await page.request.post(`${accountsUrl}/api/demo/enter`, {
      data: { companySlug: "aranya-crafts" },
    });
    expect(
      enterRes.status(),
      "accounts /api/demo/enter must return 403 in production",
    ).toBe(403);

    // Accounts sign-in page must never render Dev-Only Local Demo Workspaces links
    await page.goto(`${accountsUrl}/sign-in`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByText(/Local Demo Workspaces/i)).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: /Enter Aranya Crafts/i }),
    ).toHaveCount(0);
  });
});
