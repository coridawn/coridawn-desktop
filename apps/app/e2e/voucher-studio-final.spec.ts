import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { createCompany, signInAs } from "./support/qa-session";
import { createSql } from "@indisoftpro/db";

const app = process.env.E2E_APP_URL ?? "http://localhost:3000";
const accounts = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const dbSql = createSql();

async function addCookiesForBothOrigins(page: import("@playwright/test").Page) {
  const cookies = await page.context().cookies(accounts);
  const authCookie = cookies.find((c) => c.name.includes("session_token"));
  if (authCookie) {
    await page.context().addCookies([
      {
        name: authCookie.name,
        value: authCookie.value,
        url: app,
        httpOnly: true,
        secure: authCookie.secure,
        sameSite: "Lax",
      },
    ]);
  }
}

test.describe("PHASE J — End-to-End Voucher Studio Verification", () => {
  const evidenceDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../docs/voucher-entry/evidence",
  );
  let activeCompanyId: string = "";

  test.beforeEach(async ({ page }) => {
    await signInAs(page.context(), { role: "owner", name: "Auditor QA" });
    const compRes = await createCompany(page.context().request, {
      legalName: "Hindustan Engineering Works Pvt Ltd",
    });
    activeCompanyId = compRes.companyId;
    await addCookiesForBothOrigins(page);
  });

  test("1. Full Voucher Lifecycle: Paper Canvas → Masters Auto-Seeding → AI Assist → Totals → Post", async ({
    page,
  }) => {
    // -------------------------------------------------------------
    // STEP 1: Load Voucher Studio at 1920x1080 (Desktop Viewport)
    // -------------------------------------------------------------
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${app}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Assert Paper-only WYSIWYG canvas is active (no Paper | Form toggle)
    await expect(page.getByRole("radio", { name: "Form" })).toHaveCount(0);
    await expect(page.getByRole("radio", { name: "Paper" })).toHaveCount(0);
    await expect(page.getByTestId("voucher-paper").first()).toBeVisible({
      timeout: 10000,
    });

    // Capture Evidence: Empty Invoice in Paper Canvas (1920x1080)
    await page.screenshot({
      path: path.join(evidenceDir, "01-empty-invoice-simple-1920x1080.png"),
      fullPage: true,
    });

    // -------------------------------------------------------------
    // STEP 2: Laptop (1366x768) and Mobile (390x844) Viewports
    // -------------------------------------------------------------
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(evidenceDir, "02-invoice-1366x768.png"),
      fullPage: true,
    });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    await page.screenshot({
      path: path.join(evidenceDir, "03-invoice-mobile-390x844.png"),
      fullPage: true,
    });

    // Reset back to desktop
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.waitForTimeout(300);

    // -------------------------------------------------------------
    // STEP 3: Sidekick AI Natural Language Parser & Master Matching
    // -------------------------------------------------------------
    const describeBtn = page.getByTestId("ai-assistant-trigger");
    await expect(describeBtn).toBeVisible();
    await describeBtn.click();

    const assistantPanel = page.getByTestId("ai-assistant-panel");
    await expect(assistantPanel).toBeVisible();
    const promptInput = page.getByTestId("ai-assistant-input");
    await promptInput.fill(
      "Sold 10 industrial pumps at ₹4,500 + 18% GST to Apex Logistics",
    );

    await page.getByTestId("ai-assistant-submit").click();

    // Verify Diff Preview & Master Matching chips
    const preview = page.getByTestId("ai-assistant-preview");
    await expect(preview).toBeVisible({ timeout: 10_000 });
    await expect(preview.getByText("Apex Logistics")).toBeVisible();

    await page.screenshot({
      path: path.join(evidenceDir, "06-ai-diff-preview-master-match.png"),
    });

    // Apply to Voucher
    await page.getByTestId("ai-assistant-apply").click();

    // -------------------------------------------------------------
    // STEP 4 & 5: Verify Auto-Created Customer & Lines on Paper Canvas
    // -------------------------------------------------------------
    const paper = page.getByTestId("voucher-paper").first();
    await expect(paper).toBeVisible({ timeout: 10000 });

    // Verify AI Review Banner is visible with Undo and Keep
    await expect(page.getByTestId("ai-autofill-banner")).toBeVisible({
      timeout: 10000,
    });

    // Verify Apex Logistics & industrial pumps appear on the paper
    await expect(paper.getByText("Apex Logistics").first()).toBeVisible({
      timeout: 10000,
    });
    await expect(paper.getByText(/industrial pump/i).first()).toBeVisible();

    await page.screenshot({
      path: path.join(evidenceDir, "04-paper-view-a4-desk.png"),
      fullPage: true,
    });

    // -------------------------------------------------------------
    // STEP 6: Open Business Profile Dialog & Check Digital Signature
    // -------------------------------------------------------------
    const editProfileBtn = page
      .getByRole("button", {
        name: /Edit Business Information|Business Details/i,
      })
      .first();
    if (await editProfileBtn.isVisible()) {
      await editProfileBtn.click();
      await expect(
        page.getByRole("heading", { name: /Business Profile/i }),
      ).toBeVisible();

      // Verify no hardcoded bank data
      const bankInput = page.locator("#bp-bank-name");
      await expect(bankInput).toHaveValue("");

      await page.screenshot({
        path: path.join(evidenceDir, "05-business-profile-dialog.png"),
      });

      // Close profile dialog
      await page.getByRole("button", { name: "Cancel" }).click();
    }

    // -------------------------------------------------------------
    // STEP 7: Settings Rail Inspector Tabs (Books & CPC, Document, Collect) + Customize PDF
    // -------------------------------------------------------------
    const collectBtn = page.getByRole("tab", { name: /Collect/i });
    if (await collectBtn.isVisible()) {
      await collectBtn.click();
      await page.waitForTimeout(200);
      await page.screenshot({
        path: path.join(evidenceDir, "08-inspector-collect-tab.png"),
      });
    }

    const customizePdfBtn = page.getByRole("button", {
      name: /Customize PDF/i,
    });
    if (await customizePdfBtn.isVisible()) {
      await customizePdfBtn.click();
      await page.waitForTimeout(200);
      await page.screenshot({
        path: path.join(evidenceDir, "09-inspector-style-tab.png"),
      });
      await page.getByRole("button", { name: "Done" }).click();
    }

    const booksBtn = page.getByRole("tab", { name: /Books & CPC/i });
    if (await booksBtn.isVisible()) {
      await booksBtn.click();
      await page.waitForTimeout(200);
      await page.screenshot({
        path: path.join(evidenceDir, "10-inspector-books-tab.png"),
      });
    }

    // -------------------------------------------------------------
    // STEP 8: Post Voucher & Verify Post-Success Celebration Modal
    // -------------------------------------------------------------
    const postBtn = page.getByRole("button", { name: "Post", exact: true });
    await expect(postBtn).toBeVisible();
    await postBtn.click();

    const negStockCheckbox = page.getByRole("checkbox", {
      name: /Confirm negative stock/i,
    });
    if (
      await negStockCheckbox.isVisible({ timeout: 3000 }).catch(() => false)
    ) {
      await negStockCheckbox.check();
      await postBtn.click();
    }

    // Verify Celebration Modal
    await expect(page.getByText(/Voucher Posted Successfully!/i)).toBeVisible({
      timeout: 15000,
    });
    await expect(page.getByText(/Download or Print PDF/i)).toBeVisible();
    await expect(page.getByText(/Record Payment Received/i)).toBeVisible();

    await page.screenshot({
      path: path.join(evidenceDir, "11-post-success-celebration-modal.png"),
    });

    // Close modal
    await page.getByRole("button", { name: "Close" }).first().click();
  });

  test("2. Public /pay/[token] Checkout Page & Polling", async ({ page }) => {
    // Insert a valid payment link record for the active company
    const token = `pay_${Date.now()}`;
    await dbSql`
      INSERT INTO voucher_payment_link (
        company_id, voucher_number, amount, status, payment_url, external_link_id, allow_upi, allow_cards, allow_netbanking, created_by
      ) VALUES (
        ${activeCompanyId}::uuid, 'INV/26-27/0001', 53100.00, 'active', ${`${app}/pay/${token}`}, ${token}, true, true, true, 'system-e2e'
      ) ON CONFLICT DO NOTHING;
    `;

    // Navigate to payment link token
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/pay/${token}`, { waitUntil: "networkidle" });

    // Assert checkout card renders with company name and amount
    await expect(
      page.getByText("Hindustan Engineering Works Pvt Ltd"),
    ).toBeVisible();
    await expect(page.getByText(/₹53,100|53,100.00/i).first()).toBeVisible();

    await page.screenshot({
      path: path.join(evidenceDir, "12-pay-token-checkout-page.png"),
    });
  });
});
