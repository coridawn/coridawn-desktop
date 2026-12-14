import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

test.describe("M6 Sidekick Pal — Disabled Behind Feature Flag (M1 DuplicateHint Intact)", () => {
  test("verifies Sidekick Pal UI is unmounted, /api/assistant/pal returns 404, zero pal requests fire, and M1 DuplicateHint still works", async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    assertQaDatabase();

    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const pageErrors: string[] = [];
    const palRequests: string[] = [];
    const page = await ctx.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") pageErrors.push(m.text());
    });
    page.on("request", (req) => {
      if (req.url().includes("/api/assistant/pal")) {
        palRequests.push(`${req.method()} ${req.url()}`);
      }
    });

    const session = await signInAs(ctx, {
      role: "owner",
      name: "M6 Owner",
    });
    const company = await createCompany(ctx.request, {
      legalName: `QA M6 Pal Off ${randomUUID().slice(0, 8)}`,
    });

    const dbSql = createSql();
    try {
      await withTenantTx(
        dbSql,
        company.companyId,
        session.userId,
        async (tx) => {
          await tx.execute(sql`
            INSERT INTO stock_item (id, company_id, name, item_type, valuation_method, is_active)
            VALUES (gen_random_uuid(), ${company.companyId}::uuid, 'Existing Copper Cable', 'goods', 'fifo', true)
          `);
        },
      );

      // 1. /items/new -> Sidekick Pal absent, zero /api/assistant/pal requests, M1 DuplicateHint still fires
      await page.goto(`${appBaseUrl()}/items/new`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByTestId("sidekick-pal-root")).toHaveCount(0);
      await expect(page.getByTestId("sidekick-pal-trigger")).toHaveCount(0);

      await page.locator("#item-name").fill("Existing Copper Cable");
      await expect(page.getByText("Already exists in your books")).toBeVisible({
        timeout: 6_000,
      });

      // 2. /parties -> Sidekick Pal absent
      await page.goto(`${appBaseUrl()}/parties`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("sidekick-pal-root")).toHaveCount(0);

      // 3. /settings/assistant -> Sidekick Pal settings card hidden
      await page.goto(`${appBaseUrl()}/settings/assistant`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByTestId("sidekick-pal-root")).toHaveCount(0);
      await expect(page.getByTestId("pal-setting-off")).toHaveCount(0);

      expect(palRequests).toEqual([]);

      // 4. API endpoints return 404 when SIDEKICK_PAL_ENABLED !== "true"
      const palGet = await ctx.request.get(`${appBaseUrl()}/api/assistant/pal`);
      expect(palGet.status()).toBe(404);
      const palPost = await ctx.request.post(
        `${appBaseUrl()}/api/assistant/pal`,
        {
          data: {
            fieldKey: "item.hsnSac",
            rawValue: "Printed books",
            context: { itemName: "Printed books" },
          },
        },
      );
      expect(palPost.status()).toBe(404);

      expect(
        await page.locator("nextjs-portal, [data-nextjs-toast]").count(),
      ).toBe(0);
      expect(pageErrors).toEqual([]);
    } finally {
      await ctx.close();
      await resetCompany(company.companyId);
    }
  });
});
