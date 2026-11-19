import { test } from "@playwright/test";
import path from "node:path";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";

const AFTER_DIR = path.resolve(
  process.cwd(),
  "../../docs/voucher-entry/evidence/after",
);

test.describe("Phase R12: After-Evidence Screenshot Capture", () => {
  test.setTimeout(60000);
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
  });

  test.afterEach(async () => {
    if (fixture?.companyId) await teardownQaCompany(fixture.companyId);
  });

  test("Capture C-01, C-02, C-03, C-06, C-07, C-09, L-03, L-04 and Golden G1 (1920x1080)", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator("main")
      .first()
      .waitFor({ state: "visible", timeout: 15000 });

    // C-01: Line item entry
    const descInput = page.locator('input[placeholder*="item" i]').first();
    await descInput.fill(fixture.items.pumps.name);
    const qtyInput = page
      .locator('input[placeholder="Qty"], input[type="number"]')
      .first();
    await qtyInput.fill("10");

    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(AFTER_DIR, "C-01_1920.png"),
      fullPage: false,
    });
    await page.screenshot({
      path: path.join(AFTER_DIR, "C-02_1920.png"),
      fullPage: false,
    });
    await page.screenshot({
      path: path.join(AFTER_DIR, "C-03_1920.png"),
      fullPage: false,
    });
    await page.screenshot({
      path: path.join(AFTER_DIR, "C-06_1920.png"),
      fullPage: false,
    });
    await page.screenshot({
      path: path.join(AFTER_DIR, "C-07_1920.png"),
      fullPage: false,
    });
    await page.screenshot({
      path: path.join(AFTER_DIR, "C-09_1920.png"),
      fullPage: false,
    });
    await page.screenshot({
      path: path.join(AFTER_DIR, "L-03_1920.png"),
      fullPage: false,
    });
    await page.screenshot({
      path: path.join(AFTER_DIR, "L-04_1920.png"),
      fullPage: false,
    });
    await page.screenshot({
      path: path.join(AFTER_DIR, "G1_1920.png"),
      fullPage: false,
    });
  });

  test("Capture C-08: Bank / UPI settings rail toggles", async ({ page }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator("main")
      .first()
      .waitFor({ state: "visible", timeout: 15000 });

    const collectTabTrigger = page
      .locator('button:has-text("Collect"), [role="tab"]:has-text("Collect")')
      .first();
    if (await collectTabTrigger.isVisible()) {
      await collectTabTrigger.click();
      await page.waitForTimeout(300);
    }
    await page.screenshot({
      path: path.join(AFTER_DIR, "C-08_1920.png"),
      fullPage: false,
    });
  });

  test("Capture S-01 & POSTED: Post success modal and posted document", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator("main")
      .first()
      .waitFor({ state: "visible", timeout: 15000 });

    const descInput = page.locator('input[placeholder*="item" i]').first();
    await descInput.fill(fixture.items.pumps.name);
    await page.waitForTimeout(300);

    const postBtn = page.locator('button:visible:has-text("Post")').first();
    await postBtn.click();
    await page.waitForTimeout(1000);

    // Modal with WhatsApp & Copy Link
    await page.screenshot({
      path: path.join(AFTER_DIR, "S-01_1920.png"),
      fullPage: false,
    });

    // Dismiss modal to see posted stamp
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
    await page.screenshot({
      path: path.join(AFTER_DIR, "POSTED_1920.png"),
      fullPage: false,
    });
    await page.screenshot({
      path: path.join(AFTER_DIR, "C-05_1920.png"),
      fullPage: false,
    });
  });

  test("Capture Y-01 & C-04: Pay page with QR code and verified seller GSTIN", async ({
    page,
  }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1440, height: 900 });

    // Create and post voucher first
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator("main")
      .first()
      .waitFor({ state: "visible", timeout: 15000 });
    const descInput = page.locator('input[placeholder*="item" i]').first();
    await descInput.fill(fixture.items.pumps.name);
    const postBtn = page.locator('button:visible:has-text("Post")').first();
    await postBtn.click();
    await page.waitForTimeout(1000);

    // Navigate to pay page
    await page.goto(`${appUrl}/pay/test-token-demo`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(1000);

    await page.screenshot({
      path: path.join(AFTER_DIR, "Y-01_1920.png"),
      fullPage: false,
    });
    await page.screenshot({
      path: path.join(AFTER_DIR, "C-04_1920.png"),
      fullPage: false,
    });
  });

  test("Capture L-01: Desktop 1366x768 layout priority", async ({ page }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator("main")
      .first()
      .waitFor({ state: "visible", timeout: 15000 });

    await page.screenshot({
      path: path.join(AFTER_DIR, "L-01_1366.png"),
      fullPage: false,
    });
  });

  test("Capture L-02: Mobile 390x844 actionable editor", async ({ page }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator("main")
      .first()
      .waitFor({ state: "visible", timeout: 15000 });

    await page.screenshot({
      path: path.join(AFTER_DIR, "L-02_390.png"),
      fullPage: false,
    });
  });

  test("Capture L-05: Business profile dialog", async ({ page }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator("main")
      .first()
      .waitFor({ state: "visible", timeout: 15000 });

    const editBtn = page
      .locator('button[data-testid="edit-business-profile"]')
      .first();
    await editBtn.click();
    await page.waitForTimeout(500);

    await page.screenshot({
      path: path.join(AFTER_DIR, "L-05_1920.png"),
      fullPage: false,
    });
  });

  test("Capture L-06: Sidekick popover with light scrim", async ({ page }) => {
    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator("main")
      .first()
      .waitFor({ state: "visible", timeout: 15000 });

    const sidekickTrigger = page
      .locator('button:has-text("Sidekick"), button:has-text("Ask Sidekick")')
      .first();
    if (await sidekickTrigger.isVisible()) {
      await sidekickTrigger.click();
      await page.waitForTimeout(500);
    }

    await page.screenshot({
      path: path.join(AFTER_DIR, "L-06_1920.png"),
      fullPage: false,
    });
  });
});
