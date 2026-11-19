import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import type { Quantity } from "@indisoftpro/contracts";
import { postOpeningStock } from "@indisoftpro/services/stock";
import {
  setupQaCompany,
  teardownQaCompany,
  type QaCompanyFixture,
} from "../support/qa-company-setup";
import {
  assertNoConsoleErrors,
  assertNoLeak,
  assertNoOverflow,
  attachConsoleListener,
  decodeQr,
} from "../support/helpers";

const SHORT_SHA = "da04d4a8";
const EVIDENCE_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../../docs/v7/evidence",
);

test.describe("v7 Launch-Readiness Production E2E & Evidence", () => {
  let fixture: QaCompanyFixture;

  test.beforeEach(async ({ context }) => {
    fixture = await setupQaCompany(context);
    await postOpeningStock(
      {
        companyId: fixture.companyId,
        userId: "qa_auditor",
        period: { key: "this_fy", from: "2026-04-01", to: "2027-03-31" },
      },
      {
        stockItemId: fixture.items.pumps.id,
        godownId: null,
        quantity: "100" as Quantity,
        rate: "100.00",
        date: "2026-04-01",
        itemLabel: fixture.items.pumps.name,
      },
    );
  });

  test.afterEach(async () => {
    if (fixture?.companyId) {
      await teardownQaCompany(fixture.companyId);
    }
  });

  test("verifies Home, Studio invoice post (S-01..S-07), Print A4 & Thermal + real UPI QR, Stock valuation, and Reports", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    mkdirSync(EVIDENCE_DIR, { recursive: true });

    const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
    const consoleListener = attachConsoleListener(page);

    // Force Paper view for consistent Studio screenshot + interaction
    await page.addInitScript(() => {
      try {
        window.localStorage.setItem("isp_voucher_view_mode", "paper");
      } catch {
        // ignore storage errors
      }
    });

    // 1. Home (1440x900)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${appUrl}/`, { waitUntil: "load" });
    await expect(page.locator("main").first()).toBeVisible({ timeout: 30000 });
    await expect(
      page.getByRole("heading", { name: /Welcome to Indisoftpro/i }),
    ).toBeVisible({ timeout: 30000 });
    await assertNoOverflow(page);
    await assertNoLeak(page);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, `home-desktop-${SHORT_SHA}.png`),
      fullPage: false,
    });

    // 2. Voucher Studio Draft (1440x900)
    await page.goto(`${appUrl}/vouchers/new?type=sale`, {
      waitUntil: "load",
    });
    const paper = page.getByTestId("voucher-paper");
    await expect(paper).toBeVisible({ timeout: 30000 });
    await expect(
      page.getByText("Draft", { exact: true }).first(),
    ).toBeVisible();

    // Select customer: Apex Logistics Pvt Ltd
    await page.locator("#party-picker-button").click();
    await page
      .getByRole("button", {
        name: new RegExp(fixture.customers.mhB2b.name, "i"),
      })
      .first()
      .click();
    await expect(paper).toContainText(fixture.customers.mhB2b.name);

    // Select stock item: Industrial Pumps Model X
    await page.locator("#line-0-desc").click();
    await page
      .getByRole("button", { name: new RegExp(fixture.items.pumps.name, "i") })
      .first()
      .click();

    // Update qty to 10 (rate ₹4,500 @ 18% intra-state -> taxable 45,000 + CGST 4,050 + SGST 4,050 = 53,100.00)
    await page.locator("#line-0-qty").click();
    const qtyInput = page.locator("input#line-0-qty");
    await qtyInput.fill("10");
    await qtyInput.press("Enter");

    await expect(page.getByTestId("totals-cgst")).toContainText("4,050.00");
    await expect(page.getByTestId("totals-sgst")).toContainText("4,050.00");
    await expect(page.getByTestId("totals-grand-total")).toContainText(
      "53,100.00",
    );

    await assertNoOverflow(page);
    await assertNoLeak(page);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, `studio-desktop-${SHORT_SHA}.png`),
      fullPage: false,
    });

    // 3. Voucher Studio Mobile (390x844)
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.locator("main").first()).toBeVisible();
    await assertNoOverflow(page);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, `studio-mobile-${SHORT_SHA}.png`),
      fullPage: false,
    });

    // 4. Post Voucher & capture Post-Success Celebration Modal (1440x900)
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(paper).toBeVisible();
    const postButton = page.getByRole("button", {
      name: "Post",
      exact: true,
    });
    await expect(postButton).toBeEnabled();
    await postButton.click();

    const modal = page.getByRole("dialog");
    await expect(modal.getByText(/Voucher Posted Successfully!/i)).toBeVisible({
      timeout: 20000,
    });
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, `studio-posted-desktop-${SHORT_SHA}.png`),
      fullPage: false,
    });

    const thermalButton = modal.getByRole("button", {
      name: /Print Thermal 80mm/i,
    });
    await expect(thermalButton).toBeVisible();

    const whatsappHref = await modal
      .getByRole("link", { name: /Share via WhatsApp/i })
      .getAttribute("href");
    const decodedWhatsappHref = decodeURIComponent(whatsappHref ?? "");
    const match = decodedWhatsappHref.match(/\/vouchers\/([^/]+)\/print/);
    const voucherId = match?.[1];
    expect(
      voucherId,
      `Unexpected Share via WhatsApp href: ${decodedWhatsappHref}`,
    ).toBeTruthy();

    const [thermalPopup] = await Promise.all([
      page.waitForEvent("popup"),
      thermalButton.click(),
    ]);
    await thermalPopup.waitForLoadState("domcontentloaded");
    expect(thermalPopup.url()).toContain(
      `/vouchers/${voucherId}/print?format=thermal`,
    );
    await thermalPopup.close();

    // 5. Print A4 View — check S-03, S-04, S-05
    await page.goto(`${appUrl}/vouchers/${voucherId}/print`, {
      waitUntil: "load",
    });
    await expect(page.getByTestId("print-grand-total")).toContainText(
      "53,100.00",
      { timeout: 30000 },
    );
    const bodyTextA4 = await page.locator("article").first().innerText();
    expect(bodyTextA4).toContain(fixture.customers.mhB2b.name);
    expect(bodyTextA4).not.toContain("Discount Received");

    const qrBlock = page.getByTestId("print-upi-qr-block");
    await expect(qrBlock).toBeVisible();
    const qrImg = qrBlock.locator("img").first();
    const qrSrc = await qrImg.getAttribute("src");
    expect(qrSrc).toMatch(/^data:image\/png;base64,/);
    const qrBase64 = (qrSrc ?? "").replace(/^data:image\/png;base64,/, "");
    const qrDecoded = decodeQr(Buffer.from(qrBase64, "base64"));
    expect(qrDecoded).toBeTruthy();
    expect(qrDecoded).toContain("upi://pay?");
    const qrUrl = new URL(qrDecoded!);
    expect(qrUrl.searchParams.get("pa")).toBe("hindustaneng@sbi");
    expect(qrUrl.searchParams.get("am")).toBe("53100.00");
    expect(qrUrl.searchParams.get("cu")).toBe("INR");
    expect(qrUrl.searchParams.get("tn")).toBe("INV/26-27/0001");

    await assertNoOverflow(page);
    await assertNoLeak(page);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, `print-a4-desktop-${SHORT_SHA}.png`),
      fullPage: false,
    });

    // 6. Print Thermal 80mm via PostSuccessModal ?format=thermal alias
    await page.goto(`${appUrl}/vouchers/${voucherId}/print?format=thermal`, {
      waitUntil: "load",
    });
    await expect(
      page.getByText(fixture.customers.mhB2b.name).first(),
    ).toBeVisible({ timeout: 30000 });
    await expect(page.getByText("53,100.00").first()).toBeVisible();
    await assertNoOverflow(page);
    await assertNoLeak(page);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, `print-thermal-desktop-${SHORT_SHA}.png`),
      fullPage: false,
    });

    // 7. Stock screen — verify moving weighted average deduction (100 - 10 = 90 @ ₹100 = 9,000.00)
    await page.goto(`${appUrl}/stock`, { waitUntil: "load" });
    await expect(
      page.getByRole("heading", { name: "Stock", level: 1 }),
    ).toBeVisible({ timeout: 30000 });
    const pumpsRow = page
      .getByRole("row")
      .filter({ hasText: fixture.items.pumps.name })
      .first();
    await expect(pumpsRow).toBeVisible();
    await expect(pumpsRow).toContainText("90");
    await expect(pumpsRow).toContainText("9,000.00");
    await assertNoOverflow(page);
    await assertNoLeak(page);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, `stock-desktop-${SHORT_SHA}.png`),
      fullPage: false,
    });

    // 8. Reports: Profit & Loss
    await page.goto(`${appUrl}/reports/profit-loss?period=this_fy`, {
      waitUntil: "load",
    });
    await expect(
      page.getByRole("heading", { name: "Did I make money?", level: 1 }),
    ).toBeVisible({ timeout: 30000 });
    const pnlBody = await page.locator("main").first().innerText();
    expect(pnlBody).toContain("This financial year");
    expect(pnlBody).toContain("Sales");
    expect(pnlBody).toContain("45,000.00");
    expect(pnlBody).not.toContain("Bank Charges");
    expect(pnlBody).not.toContain("this_fy");
    await assertNoOverflow(page);
    await assertNoLeak(page);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, `reports-pnl-desktop-${SHORT_SHA}.png`),
      fullPage: false,
    });

    // 9. Reports: Trial Balance
    await page.goto(`${appUrl}/reports/trial-balance?period=this_fy`, {
      waitUntil: "load",
    });
    await expect(
      page.getByRole("heading", { name: "Account balances check", level: 1 }),
    ).toBeVisible({ timeout: 30000 });
    const tbBody = await page.locator("main").first().innerText();
    expect(tbBody).toContain("This financial year");
    expect(tbBody).not.toContain("this_fy");
    await assertNoOverflow(page);
    await assertNoLeak(page);
    await page.screenshot({
      path: path.join(EVIDENCE_DIR, `reports-tb-desktop-${SHORT_SHA}.png`),
      fullPage: false,
    });

    // 10. Amend Flow — verify /vouchers/[id] Amend opens unified Voucher Entry Studio
    await page.goto(`${appUrl}/vouchers/${voucherId}`, {
      waitUntil: "load",
    });
    await page.getByRole("button", { name: "Amend", exact: true }).click({
      timeout: 30000,
    });

    await expect(page.getByText(/Amending INV\/26-27\/0001/i)).toBeVisible({
      timeout: 30000,
    });
    const amendPaper = page.getByTestId("voucher-paper");
    await expect(amendPaper).toBeVisible();
    await expect(amendPaper).toContainText(fixture.customers.mhB2b.name);
    await expect(amendPaper).toContainText(fixture.items.pumps.name);
    await expect(
      page.getByRole("button", { name: /Preview & Post \(Alt\+A\)/i }),
    ).toHaveCount(0);

    await page.screenshot({
      path: path.join(EVIDENCE_DIR, `studio-amend-desktop-${SHORT_SHA}.png`),
      fullPage: false,
    });

    // Change quantity 10 -> 8 (36,000 + 3,240 CGST + 3,240 SGST = 42,480.00)
    await page.locator("#line-0-qty").click();
    const amendQtyInput = page.locator("input#line-0-qty");
    await amendQtyInput.fill("8");
    await amendQtyInput.press("Enter");
    await expect(page.getByTestId("totals-grand-total")).toContainText(
      "42,480.00",
    );

    const postAmendmentButton = page.getByRole("button", {
      name: "Post amendment",
    });
    await expect(postAmendmentButton).toBeEnabled();
    await postAmendmentButton.click();

    const amendModal = page.getByRole("dialog");
    await expect(
      amendModal.getByText(/Voucher Posted Successfully!/i),
    ).toBeVisible({ timeout: 20000 });
    await expect(amendModal).toContainText("42,480.00");

    // Verify Stock matches books after amendment (100 opening - 8 amended sale = 92 @ ₹100 = 9,200.00)
    await page.goto(`${appUrl}/stock`, { waitUntil: "load" });
    const amendedPumpsRow = page
      .getByRole("row")
      .filter({ hasText: fixture.items.pumps.name })
      .first();
    await expect(amendedPumpsRow).toBeVisible({ timeout: 30000 });
    await expect(amendedPumpsRow).toContainText("92");
    await expect(amendedPumpsRow).toContainText("9,200.00");

    // Verify P&L reflects amended amounts only (Sales Account 36,000.00, COGS 800.00)
    await page.goto(`${appUrl}/reports/profit-loss?period=this_fy`, {
      waitUntil: "load",
    });
    await expect(
      page.getByRole("heading", { name: "Did I make money?", level: 1 }),
    ).toBeVisible({ timeout: 30000 });
    const amendedPnlBody = await page.locator("main").first().innerText();
    expect(amendedPnlBody).toContain("36,000.00");
    expect(amendedPnlBody).toContain("800.00");

    assertNoConsoleErrors(consoleListener);
  });
});
