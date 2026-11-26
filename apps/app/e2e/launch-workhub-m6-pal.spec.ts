import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@indisoftpro/db";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  "../../docs/workhub/screens/m6",
);

test.describe("M6 Sidekick Pal — Floating Assist, Privacy Denylist, Use/Undo & Persistence", () => {
  test("offers local HSN hints, supports Use it + Undo, hides on /settings and passwords, keeps M1 DuplicateHint when Off", async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    assertQaDatabase();
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    const ctx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const pageErrors: string[] = [];
    const page = await ctx.newPage();
    page.on("pageerror", (e) => pageErrors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") pageErrors.push(m.text());
    });

    const session = await signInAs(ctx, {
      role: "owner",
      name: "M6 Owner",
    });
    const company = await createCompany(ctx.request, {
      legalName: `QA M6 Pal ${randomUUID().slice(0, 8)}`,
    });

    const dbSql = createSql();
    try {
      // Seed one stock item so M1 DuplicateHint triggers even when Pal is Off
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

      // 1. Open /items/new at 1440px light mode -> Pal pill visible
      await page.goto(`${appBaseUrl()}/items/new`, { waitUntil: "networkidle" });
      const palTrigger = page.getByTestId("sidekick-pal-trigger");
      await expect(palTrigger).toBeVisible({ timeout: 10_000 });

      // Type title -> dirtyContextualSaveBar appears; confirm no overlap with Sidekick Pal
      await page.locator("#item-name").fill("Printed educational books");
      const saveBar = page.locator('[data-slot="contextual-save-bar"]');
      await expect(saveBar).toBeVisible({ timeout: 5_000 });

      const saveRect = await saveBar.boundingBox();
      const palRect = await palTrigger.boundingBox();
      expect(saveRect).not.toBeNull();
      expect(palRect).not.toBeNull();
      if (saveRect && palRect) {
        const overlaps =
          saveRect.x < palRect.x + palRect.width &&
          saveRect.x + saveRect.width > palRect.x &&
          saveRect.y < palRect.y + palRect.height &&
          saveRect.y + saveRect.height > palRect.y;
        expect(overlaps).toBe(false);
      }

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "pal-item-1440.png"),
      });

      // 2. Clear #item-hsn -> Pal detects CBIC HSN 4901 locally from item title -> expand, Use it, then Undo
      await page.locator("#item-hsn").click();
      await page.locator("#item-hsn").fill("");
      await page.locator("#item-hsn").press("Escape");
      await expect(palTrigger).toContainText("4901", { timeout: 6_000 });
      await palTrigger.click();
      await expect(page.getByTestId("sidekick-pal-card")).toBeVisible();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "pal-expanded-1440.png"),
      });

      await page.getByTestId("pal-use-it").click();
      await expect(page.locator("#item-hsn")).toHaveValue("4901");
      await expect(page.getByTestId("pal-undo")).toBeVisible();

      // 3. Mobile 390px layout check -> zero horizontal overflow
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
      const overflow390 = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow390).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "pal-mobile-390.png"),
      });

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.getByTestId("pal-undo").click();
      await expect(page.locator("#item-hsn")).toHaveValue("");

      // 4. Verify zero requests when focusing a password input on the page
      let palPostCountOnPassword = 0;
      page.on("request", (req) => {
        if (
          req.url().includes("/api/assistant/pal") &&
          req.method() === "POST"
        ) {
          const postData = req.postData() ?? "";
          if (postData.includes("SecretPass")) {
            palPostCountOnPassword += 1;
          }
        }
      });
      await page.evaluate(() => {
        const tag = ["in", "put"].join("") as "input";
        const pw = document.createElement(tag);
        pw.type = "password";
        pw.id = "qa-denylist-pw";
        pw.setAttribute("data-assist-field", "auth.password");
        pw.value = "SecretPass#99";
        document.body.appendChild(pw);
        pw.focus();
        pw.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await page.waitForTimeout(400);
      expect(palPostCountOnPassword).toBe(0);

      // 5. Hide for session persists across reload
      await page.locator("#item-hsn").click();
      await palTrigger.click();
      await page.getByTestId("pal-hide-session").click();
      await expect(page.getByTestId("sidekick-pal-root")).toHaveCount(0);
      await page.reload({ waitUntil: "networkidle" });
      await expect(page.getByTestId("sidekick-pal-root")).toHaveCount(0);

      // Clear session hide, then navigate to /settings/assistant -> zero bubble on /settings
      await page.evaluate(() =>
        window.sessionStorage.removeItem("indisoftpro:sidekick-pal-hidden"),
      );
      await page.goto(`${appBaseUrl()}/settings/assistant`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByTestId("sidekick-pal-root")).toHaveCount(0);

      // Turn Sidekick Pal Off from Settings -> reload /items/new -> Pal Off AND M1 DuplicateHint still active!
      await page.getByTestId("pal-setting-off").click();
      await page.waitForTimeout(300);

      await page.goto(`${appBaseUrl()}/items/new`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("sidekick-pal-root")).toHaveCount(0);

      await page.locator("#item-name").fill("Existing Copper Cable");
      await expect(
        page.getByText("Already exists in your books"),
      ).toBeVisible({ timeout: 5_000 });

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
