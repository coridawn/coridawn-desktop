import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  "../../docs/workhub/screens/m7",
);

test.describe("M7 Business Score, Verified XP, Badges & Team Pulse Flag OFF", () => {
  test("renders Business Score + explainer on Home and /work, awards XP on completion, returns 404 for /api/work/pulse when flag OFF, and respects opt-out", async ({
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

    await signInAs(ctx, { role: "owner", name: "M7 Owner" });
    const company = await createCompany(ctx.request, {
      legalName: `QA M7 Score ${randomUUID().slice(0, 8)}`,
    });

    try {
      // 1. Verify Team Pulse endpoint is strictly 404 when TEAM_PULSE_ENABLED is OFF
      const pulseRes = await ctx.request.get(`${appBaseUrl()}/api/work/pulse`);
      expect(pulseRes.status()).toBe(404);

      // 2. Home shows Business Score card + non-credit-score explainer + GST excluded badge (unregistered)
      await page.goto(`${appBaseUrl()}/`, { waitUntil: "networkidle" });
      const homeScore = page.getByTestId("business-score-card");
      await expect(homeScore).toBeVisible({ timeout: 10_000 });
      await expect(page.getByTestId("business-score-explainer")).toContainText(
        "not a credit score",
      );
      await homeScore.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "score-home-1440.png"),
      });

      // 3. Navigate to /work -> create & complete a task -> verify XP increases & First Step badge unlocks
      await page.goto(`${appBaseUrl()}/work`, { waitUntil: "networkidle" });
      await expect(page.getByRole("tab", { name: /Team Pulse/i })).toHaveCount(
        0,
      );

      await page.getByLabel("New task title").fill("Verify M7 Bank Match");
      await page.getByRole("button", { name: /Add task/i }).click();
      await page.getByRole("tab", { name: "List" }).click();
      await expect(page.getByText("Verify M7 Bank Match").last()).toBeVisible({
        timeout: 5_000,
      });
      await page
        .locator("table")
        .getByRole("button", { name: "Complete", exact: true })
        .first()
        .click();

      await expect(page.getByTestId("work-xp-summary")).toContainText("15 XP", {
        timeout: 6_000,
      });
      await expect(
        page.getByTestId("work-badge-first_task_done"),
      ).toHaveAttribute("data-unlocked", "true");

      await page.setViewportSize({ width: 1024, height: 900 });
      await page.waitForTimeout(150);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "score-work-1024.png"),
        fullPage: true,
      });

      // 4. Mobile 390px -> zero horizontal overflow
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
      const overflow390 = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      );
      expect(overflow390).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "score-mobile-390.png"),
        fullPage: true,
      });

      // 5. Toggle XP/Badges opt-out in Settings -> confirm XP strip hidden on /work cleanly
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(`${appBaseUrl()}/settings/assistant`, {
        waitUntil: "networkidle",
      });
      await page.getByTestId("score-pref-show-xp").click();
      await expect(page.getByTestId("score-pref-show-xp")).toContainText(
        "Hidden",
      );

      await page.goto(`${appBaseUrl()}/work`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("business-score-card")).toBeVisible();
      await expect(page.getByTestId("work-xp-summary")).toHaveCount(0);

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
