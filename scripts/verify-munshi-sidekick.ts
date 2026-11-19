import { createRequire } from "node:module";
import { resolve } from "node:path";
import { mkdirSync } from "node:fs";
import {
  APP_URL,
  ROOT,
  authenticateContextWithDemoCompany,
  setupUiEnv,
} from "./ui-harness";
import { scanDisclosureViolation } from "../packages/ai/src/assistant.identity";

setupUiEnv();

const appRequire = createRequire(resolve(ROOT, "apps/app/package.json"));
const { chromium } = appRequire(
  "@playwright/test",
) as typeof import("@playwright/test");

async function main() {
  console.log("Starting Munshi Sidekick verification on", APP_URL);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  await authenticateContextWithDemoCompany(context);
  const page = await context.newPage();

  mkdirSync("docs/assistant", { recursive: true });

  // -------------------------------------------------------------
  // Test 1: Navigate to /items/new and verify ZERO static canned text
  // -------------------------------------------------------------
  console.log("Navigating to /items/new...");
  await page.goto(`${APP_URL}/items/new`, { waitUntil: "networkidle" });

  // Open the assistant panel if not already open
  const openBtn = page
    .getByRole("button", { name: /Open side assistant|AI assistant/i })
    .first();
  if (await openBtn.isVisible()) {
    console.log("Opening assistant panel...");
    await openBtn.click();
    await page.waitForTimeout(1000);
  }

  const panel = page.locator('[data-testid="ai-panel"]');
  await panel.waitFor({ state: "visible", timeout: 10000 });
  console.log("AI panel opened!");

  // Verify ZERO canned text from old guide
  const oldIntro = await panel
    .getByText("Your item catalogue powers GST invoices")
    .count();
  const oldBullet1 = await panel.getByText("Add item:").count();
  const oldBullet2 = await panel.getByText("Units & batches:").count();
  const oldChips = await panel.getByText("Try asking:").count();

  console.log("Check for old canned text on /items/new:", {
    oldIntro,
    oldBullet1,
    oldBullet2,
    oldChips,
  });

  if (oldIntro > 0 || oldBullet1 > 0 || oldBullet2 > 0 || oldChips > 0) {
    throw new Error(
      "FAILED: Static canned guide text is still rendered on /items/new!",
    );
  }
  console.log("PASS: /items/new has ZERO canned static text!");

  const composer = panel.locator('textarea[placeholder*="Ask Munshi"]');
  await composer.waitFor({ state: "visible", timeout: 5000 });
  console.log("PASS: Composer with 'Ask Munshi…' placeholder is present!");

  const shotEmpty = "docs/assistant/evidence-items-new-clean.png";
  await page.screenshot({ path: shotEmpty, fullPage: false });
  console.log("Saved empty state screenshot:", shotEmpty);

  // -------------------------------------------------------------
  // Test 2: Submit inquiry: "Which model are you run on?"
  // -------------------------------------------------------------
  console.log("Submitting identity inquiry: 'Which model are you run on?'");
  await composer.fill("Which model are you run on?");
  await page.keyboard.press("Enter");

  // Wait for working state or stream
  console.log("Waiting for Munshi response...");
  await page.waitForTimeout(3500);

  // Wait for working state to finish
  await panel
    .locator('[data-testid="assistant-working-state"]')
    .waitFor({ state: "hidden", timeout: 15000 })
    .catch(() => {});
  await page.waitForTimeout(1000);

  const answerCard = panel
    .locator('[data-testid="assistant-answer-card"]')
    .first();
  await answerCard.waitFor({ state: "visible", timeout: 10000 });

  const answerText = await answerCard.innerText();
  console.log("Munshi response received:\n", answerText);

  // Verify disclosure law: ZERO denylist terms
  const hasViolation = scanDisclosureViolation(answerText);
  if (hasViolation) {
    throw new Error(
      `FAILED: Disclosure violation detected in response: "${answerText}"`,
    );
  }
  console.log("PASS: No disclosure violations in answer text!");

  // Verify reaction buttons: strictly THREE buttons (Copy, Helpful, Not Helpful)
  // And NO "Try again", NO "Try asking:"
  const tryAgainCount = await answerCard.getByText("Try again").count();
  const tryAskingCount = await answerCard.getByText("Try asking:").count();
  console.log("Check for removed legacy actions:", {
    tryAgainCount,
    tryAskingCount,
  });
  if (tryAgainCount > 0 || tryAskingCount > 0) {
    throw new Error(
      "FAILED: Legacy 'Try again' or 'Try asking:' is still rendered!",
    );
  }

  // Check toolbar has buttons
  const toolbar = answerCard.locator('[role="toolbar"]');
  await toolbar.waitFor({ state: "visible", timeout: 5000 });
  const buttons = toolbar.locator("button");
  const buttonCount = await buttons.count();
  console.log("Reaction buttons count:", buttonCount);
  if (buttonCount !== 3) {
    throw new Error(
      `FAILED: Expected exactly 3 reaction buttons, found ${buttonCount}`,
    );
  }
  console.log("PASS: Exactly 3 outline reaction buttons present!");

  // Check title updated to intelligent Sidekick title
  const titleText = await panel
    .locator('[data-testid="ai-panel-title"]')
    .innerText();
  console.log("Conversation title:", titleText);

  const shotAnswer = "docs/assistant/evidence-munshi-sidekick-response.png";
  await page.screenshot({ path: shotAnswer, fullPage: false });
  console.log("Saved response screenshot:", shotAnswer);

  await browser.close();
  console.log("All verification checks PASSED successfully!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
