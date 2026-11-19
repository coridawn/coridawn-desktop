import { createRequire } from "node:module";
import { resolve } from "node:path";
import {
  APP_URL,
  ROOT,
  authenticateContextWithDemoCompany,
  setupUiEnv,
} from "./ui-harness";

setupUiEnv();

const appRequire = createRequire(resolve(ROOT, "apps/app/package.json"));
const { chromium } = appRequire(
  "@playwright/test",
) as typeof import("@playwright/test");

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
  });

  await authenticateContextWithDemoCompany(context);
  const page = await context.newPage();
  await page.goto(`${APP_URL}/dashboard`, { waitUntil: "networkidle" });

  const openBtn = page
    .getByRole("button", { name: /Open side assistant|AI assistant/i })
    .first();
  if (await openBtn.isVisible()) {
    await openBtn.click();
    await page.waitForTimeout(1000);
  }

  const composer = page.locator('textarea[placeholder*="Ask"], textarea');
  await composer.waitFor({ state: "visible", timeout: 10000 });

  // Submit plan
  await composer.fill(
    "Plan my month-end accounting checklist and reconciliation",
  );
  await page.keyboard.press("Enter");
  await page.waitForTimeout(4000);
  await page
    .locator('[data-testid="assistant-working-state"]')
    .waitFor({ state: "hidden", timeout: 15000 })
    .catch(() => {});
  await page.waitForTimeout(1000);

  // Scroll to the top of the scroll container to capture the Gradient Plan Card in full glory
  await page.evaluate(() => {
    const scroller =
      document.querySelector('[data-testid="assistant-scroll-container"]') ||
      document.querySelector("aside .overflow-y-auto");
    if (scroller) scroller.scrollTop = 0;
  });
  await page.waitForTimeout(500);

  const panel = page.locator("aside[data-ai-panel]");
  await panel.screenshot({
    path: "docs/assistant/gradient-plan-card-panel.png",
  });
  await page.screenshot({ path: "docs/assistant/gradient-plan-screen.png" });

  await browser.close();
  console.log("Captured gradient plan screenshots successfully!");
}

main().catch(console.error);
