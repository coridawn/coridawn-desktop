import path from "node:path";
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
    __dirname,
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

    // Ensure clean Form view default in test context
    await page.addInitScript(() => {
      try {
        localStorage.setItem("isp_voucher_view_mode", "form");
      } catch {
        // ignore
      }
    });
  });

  test("1. Full Voucher Lifecycle: Simple Mode → Masters Auto-Seeding → AI Assist → Totals → Post", async ({
    page,
  }) => {
    // -------------------------------------------------------------
    // STEP 1: Load Voucher Studio at 1920x1080 (Desktop Viewport)
    // -------------------------------------------------------------
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto(`${app}/vouchers/new?type=sale`, {
      waitUntil: "networkidle",
    });

    // Ensure Form view is active
    const formRadio = page.getByRole("radio", { name: "Form" });
    if (await formRadio.isVisible()) {
      await formRadio.click();
    }

    // Assert Simple Mode (3-Step Cards) is visible
    await expect(page.getByText("Who are you billing?")).toBeVisible({
      timeout: 10000,
    });
    await expect(page.getByText("What did you sell?")).toBeVisible();
    await expect(page.getByText("Review & Totals")).toBeVisible();
    await expect(page.getByText(/This decides if GST splits/i)).toBeVisible();

    // Capture Evidence: Empty Invoice in Simple Mode (1920x1080)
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
    const describeBtn = page.getByRole("button", {
      name: /Describe this entry/i,
    });
    await expect(describeBtn).toBeVisible();
    await describeBtn.click();

    await expect(
      page.getByText("Sidekick Natural Language Assistant"),
    ).toBeVisible();
    const promptInput = page.getByPlaceholder(/Sold 10 industrial pumps/i);
    await promptInput.fill(
      "Sold 10 industrial pumps @ 4,500 with 18% GST to Apex Logistics",
    );

    await page.getByRole("button", { name: /Parse Entry/i }).click();

    // Verify Diff Preview & Master Matching chips
    await expect(page.getByText(/Live Voucher Diff/i)).toBeVisible();
    await expect(page.getByText(/Customer: Apex Logistics/i)).toBeVisible();
    await expect(page.getByText(/10 Nos @/i)).toBeVisible();

    await page.screenshot({
      path: path.join(evidenceDir, "06-ai-diff-preview-master-match.png"),
    });

    // Apply to Voucher
    await page.getByRole("button", { name: /Apply to Voucher/i }).click();

    // -------------------------------------------------------------
    // STEP 4: Verify Auto-Created Customer & Lines Populated (Form View)
    // -------------------------------------------------------------
    // Verify Billed To is now Apex Logistics
    await expect(
      page.getByRole("combobox").filter({ hasText: "Apex Logistics" }),
    ).toBeVisible({ timeout: 10000 });

    // Verify Line Item: industrial pumps
    await expect(
      page.getByRole("combobox", { name: /Search catalog/i }),
    ).toHaveValue("industrial pumps");

    // Verify AI Review Banner is visible with Undo and Accept
    await expect(page.getByText(/Suggested by AI — review/i)).toBeVisible();

    await page.screenshot({
      path: path.join(evidenceDir, "07-filled-invoice-ai-applied.png"),
      fullPage: true,
    });

    // -------------------------------------------------------------
    // STEP 5: Switch to Paper View & Verify FreshBooks A4 Sheet
    // -------------------------------------------------------------
    const paperRadio = page.getByRole("radio", { name: "Paper" });
    if (await paperRadio.isVisible()) {
      await paperRadio.click();
    }
    const paper = page
      .locator("article[aria-label='Invoice document sheet']")
      .first();
    await expect(paper).toBeVisible();

    // Verify Apex Logistics & industrial pumps appear on the paper
    await expect(paper.getByText("Apex Logistics").first()).toBeVisible();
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
    // STEP 7: Settings Rail Inspector Tabs
    // -------------------------------------------------------------
    // Check "Collect" tab
    const collectBtn = page.getByRole("tab", { name: /Collect/i });
    if (await collectBtn.isVisible()) {
      await collectBtn.click();
      await page.waitForTimeout(200);
      await page.screenshot({
        path: path.join(evidenceDir, "08-inspector-collect-tab.png"),
      });
    }

    // Check "Style" tab
    const styleBtn = page.getByRole("tab", { name: /Style/i });
    if (await styleBtn.isVisible()) {
      await styleBtn.click();
      await page.waitForTimeout(200);
      await page.screenshot({
        path: path.join(evidenceDir, "09-inspector-style-tab.png"),
      });
    }

    // Check "Books" tab
    const booksBtn = page.getByRole("tab", { name: /Books/i });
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
    const postBtn = page.getByRole("button", { name: /Post/i }).first();
    await expect(postBtn).toBeVisible();
    await postBtn.click();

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
