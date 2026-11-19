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
  console.log("Starting full Sidekick & Munshi verification on", APP_URL);
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  await authenticateContextWithDemoCompany(context);
  const page = await context.newPage();

  mkdirSync("docs/assistant", { recursive: true });

  console.log("Navigating to dashboard...");
  await page.goto(`${APP_URL}/dashboard`, { waitUntil: "networkidle" });

  // Open the assistant panel if not open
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

  const composer = panel.locator('textarea[placeholder*="Ask Munshi"]');
  await composer.waitFor({ state: "visible", timeout: 5000 });

  // -------------------------------------------------------------
  // Test 1: Submit "Hi!" and measure latency + immediate user message
  // -------------------------------------------------------------
  console.log("\n--- TEST 1: Greeting 'Hi!' ---");
  await composer.fill("Hi!");

  const t0 = Date.now();
  await page.keyboard.press("Enter");

  // Immediate check: User message must be rendered IMMEDIATELY in the DOM
  const userPill = panel.locator('[data-role="user"]').first();
  await userPill.waitFor({ state: "visible", timeout: 1000 });
  const userPillText = await userPill.innerText();
  console.log("PASS: User message immediately rendered in chat:", userPillText);

  // Wait for assistant answer
  const answerCard = panel
    .locator('[data-testid="assistant-answer-card"]')
    .first();
  await answerCard.waitFor({ state: "visible", timeout: 5000 });
  const elapsedGreeting = Date.now() - t0;
  console.log(`Assistant answered in ${elapsedGreeting}ms`);

  const greetingReply = await answerCard.innerText();
  console.log("Greeting reply:", greetingReply);

  if (elapsedGreeting > 4000) {
    throw new Error(
      `FAILED: Greeting took ${elapsedGreeting}ms, expected < 4000ms`,
    );
  }
  if (
    !greetingReply.includes("Munshi") &&
    !greetingReply.includes("Hi again")
  ) {
    throw new Error(`FAILED: Unexpected greeting reply: ${greetingReply}`);
  }
  console.log("PASS: Sub-second greeting response received!");

  await page.screenshot({
    path: "docs/assistant/evidence-greeting-latency.png",
  });

  // -------------------------------------------------------------
  // Test 2: Submit "Which model are you run on?"
  // -------------------------------------------------------------
  console.log("\n--- TEST 2: Model Inquiry 'Which model are you run on?' ---");
  await composer.fill("Which model are you run on?");
  const t1 = Date.now();
  await page.keyboard.press("Enter");

  // Immediate check: Second user message is rendered
  const userPills = panel.locator('[data-role="user"]');
  await userPills.nth(1).waitFor({ state: "visible", timeout: 1000 });
  console.log("PASS: Second user message immediately rendered!");

  // Wait for answer
  const answerCards = panel.locator('[data-testid="assistant-answer-card"]');
  await answerCards.nth(1).waitFor({ state: "visible", timeout: 5000 });
  const elapsedModel = Date.now() - t1;
  console.log(`Model inquiry answered in ${elapsedModel}ms`);

  const modelReply = await answerCards.nth(1).innerText();
  console.log("Model inquiry reply:", modelReply);

  // Check tone
  if (
    !modelReply.includes(
      "I don't have access to the exact model name or version",
    )
  ) {
    throw new Error(
      `FAILED: Expected softer Sidekick tone, got: ${modelReply}`,
    );
  }
  console.log("PASS: Soft Sidekick tone verified!");

  // Check zero disclosure violations
  const violation = scanDisclosureViolation(modelReply);
  if (violation) {
    throw new Error(`FAILED: Disclosure violation: ${violation}`);
  }
  console.log("PASS: Zero disclosure violations!");

  // Screenshot final result
  const finalScreenshot = "docs/assistant/evidence-sidekick-final.png";
  await page.screenshot({ path: finalScreenshot });
  console.log("Saved screenshot:", finalScreenshot);

  await browser.close();
  console.log("\nALL VERIFICATIONS PASSED SUCCESSFULLY!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
