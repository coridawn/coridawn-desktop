import { createRequire } from "node:module";
import { resolve } from "node:path";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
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
  console.log("Starting verification of Assistant UI...");
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
  });

  await authenticateContextWithDemoCompany(context);
  const page = await context.newPage();

  console.log("Navigating to dashboard at", APP_URL);
  await page.goto(`${APP_URL}/dashboard`, { waitUntil: "networkidle" });

  // Open the assistant panel if not already open
  const openBtn = page
    .getByRole("button", { name: /Open side assistant|AI assistant/i })
    .first();
  if (await openBtn.isVisible()) {
    console.log("Clicking assistant trigger...");
    await openBtn.click();
    await page.waitForTimeout(1000);
  }

  const composer = page.locator(
    '[data-testid="assistant-composer-textarea"], textarea[placeholder*="Ask"], textarea',
  );
  await composer.waitFor({ state: "visible", timeout: 10000 });
  console.log("Composer found!");

  // --- QUERY 1: Sales trend ---
  console.log(
    "Submitting Query 1: Show my sales trend and top customers for this FY",
  );
  await composer.fill("Show my sales trend and top customers for this FY");
  await page.keyboard.press("Enter");

  // Wait for response to finish rendering
  console.log("Waiting for answer 1...");
  await page.waitForTimeout(4000);
  // Wait for working state to disappear
  await page
    .locator('[data-testid="assistant-working-state"]')
    .waitFor({ state: "hidden", timeout: 15000 })
    .catch(() => {});
  await page.waitForTimeout(1000);

  mkdirSync("docs/assistant", { recursive: true });
  const shot1 = "docs/assistant/sales-trend-live.png";
  await page.screenshot({ path: shot1, fullPage: false });
  console.log("Screenshot 1 saved to:", shot1);

  // --- QUERY 2: Month-end plan ---
  console.log(
    "Submitting Query 2: Plan my month-end accounting checklist and reconciliation",
  );
  await composer.fill(
    "Plan my month-end accounting checklist and reconciliation",
  );
  await page.keyboard.press("Enter");

  console.log("Waiting for answer 2...");
  await page.waitForTimeout(4000);
  await page
    .locator('[data-testid="assistant-working-state"]')
    .waitFor({ state: "hidden", timeout: 15000 })
    .catch(() => {});
  await page.waitForTimeout(1000);

  const shot2 = "docs/assistant/month-end-plan-live.png";
  await page.screenshot({ path: shot2, fullPage: false });
  console.log("Screenshot 2 saved to:", shot2);

  await browser.close();
  console.log("Verification finished successfully!");
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
