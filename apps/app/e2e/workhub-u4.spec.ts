import { expect, test } from "@playwright/test";
import { createSql } from "@indisoftpro/db";
import { assertQaDatabase, createCompany, signInAs } from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";

test.describe("Wave 4 (wh-u4): Paid-Plan Custom Document Types & 3-Step @dnd-kit Grid Wizard", () => {
  test("gates free/trial plans with 403 + UpgradeGate and runs full wizard -> runtime entry -> detail & print on paid Pro plan", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    assertQaDatabase();

    await signInAs(page.context(), {
      role: "owner",
      name: "Wave 4 QA Owner",
    });
    const { companyId } = await createCompany(page.context().request, {
      legalName: "Workhub Wave4 Designers",
      state: "27",
    });

    await page.setViewportSize({ width: 1440, height: 900 });

    // 1. Free / Trial gate: UpgradeGate visible on /settings/document-types and HTTP 403 on API
    await page.goto(`${app}/settings/document-types`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("upgrade-gate")).toBeVisible({
      timeout: 15_000,
    });
    await expect(
      page.getByRole("link", { name: /View paid plans/i }),
    ).toHaveAttribute("href", "/billing/plans");

    const api403 = await page.context().request.post(
      `${app}/api/custom-document-types`,
      {
        data: {
          code: "blocked-doc",
          name: "Blocked Doc",
          prefix: "BLK",
          category: "accounting",
          baseVoucherType: "journal",
          layoutJson: { columns: 12, fields: [] },
          postingRulesJson: {
            mode: "double_entry",
            defaultDebitAccountId: null,
            defaultCreditAccountId: null,
            amountFieldKey: "amount",
            allowAccountOverride: true,
          },
        },
      },
    );
    expect(api403.status()).toBe(403);
    const body403 = (await api403.json()) as { code?: string; upgradeUrl?: string };
    expect(body403.code).toBe("PLAN_UPGRADE_REQUIRED");
    expect(body403.upgradeUrl).toBe("/billing/plans");

    // 2. Activate a paid 'pro' subscription for this QA workspace
    const sql = createSql();
    try {
      await sql`
        INSERT INTO plan (name, display_name, sort_order)
        VALUES ('pro', 'Pro', 3)
        ON CONFLICT (name) DO NOTHING
      `;
      const [proPlan] = await sql`SELECT id FROM plan WHERE name = 'pro' LIMIT 1`;
      await sql`DELETE FROM subscription WHERE company_id = ${companyId}::uuid`;
      await sql`
        INSERT INTO subscription (
          company_id, plan_id, interval, status, current_period_start, current_period_end
        )
        VALUES (
          ${companyId}::uuid,
          ${proPlan!.id}::uuid,
          'monthly',
          'active',
          NOW() - interval '1 day',
          NOW() + interval '29 days'
        )
      `;
    } finally {
      await sql.end();
    }

    // 3. Open Custom Document Types list -> New Wizard
    await page.goto(`${app}/settings/document-types`, {
      waitUntil: "domcontentloaded",
    });
    await expect(
      page.getByRole("link", { name: /New document type/i }).first(),
    ).toBeVisible({ timeout: 15_000 });
    await page.getByRole("link", { name: /New document type/i }).first().click();
    await page.waitForURL("**/settings/document-types/new", {
      timeout: 15_000,
    });

    // Step 1: Identity & Starter Template (Petty Cash Voucher preselected)
    await expect(page.locator("#cdoc-name")).toHaveValue("Petty Cash Voucher");
    await expect(page.locator("#cdoc-prefix")).toHaveValue("PCV");
    await page.getByRole("button", { name: /Next step/i }).click();

    // Step 2: 3-pane @dnd-kit 12-column grid builder
    const canvas = page.getByTestId("wizard-grid-canvas");
    await expect(canvas).toBeVisible();
    await expect(page.getByTestId("wizard-field-payee_name")).toBeVisible();

    // Add a Short text field from palette and resize payee_name to 8 columns
    await page.getByRole("button", { name: "Short text", exact: true }).click();
    await page
      .getByRole("button", {
        name: "Set Payee / Handed To width to 8 columns",
        exact: true,
      })
      .click();

    await page.screenshot({
      path: "../../docs/workhub/screens/u4/wizard-step2-1440.png",
    });

    // Capture Mobile 390px wizard screenshot
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(canvas).toBeVisible();
    await page.screenshot({
      path: "../../docs/workhub/screens/u4/wizard-mobile-390.png",
    });

    // Back to 1440px and advance to Step 3
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: /Next step/i }).click();

    // Step 3: Accounting Posting Rules (Debit = an expense/ledger, Credit = Cash)
    await page.locator("#wizard-debit-account").click();
    await page
      .locator('#wizard-debit-account-listbox [role="option"]')
      .filter({ hasText: /Indirect Expenses|Expense|Rent|Office/i })
      .first()
      .click();

    await page.locator("#wizard-credit-account").click();
    await page
      .locator('#wizard-credit-account-listbox [role="option"]')
      .filter({ has: page.locator("span", { hasText: /^Cash$/ }) })
      .first()
      .click();

    await page.getByRole("button", { name: /Save & activate/i }).click();
    await page.waitForURL("**/settings/document-types", { timeout: 15_000 });
    await expect(page.getByText("Petty Cash Voucher").first()).toBeVisible({
      timeout: 15_000,
    });

    // 4. Launch runtime form for Petty Cash Voucher
    await page.goto(`${app}/vouchers/custom/petty-cash-voucher/new`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.locator("#cf-payee_name")).toBeVisible({
      timeout: 15_000,
    });

    await page.locator("#cf-payee_name").fill("Suresh Nair");
    await page.locator("#cf-expense_purpose").click();
    await page.getByRole("option", { name: "Conveyance" }).click();
    await page.locator("#cf-amount").fill("320.00");
    await page.locator("#cf-receipt_ref").fill("PCV-SLIP-12");
    await page.locator("#cf-approved_by").fill("Meera Iyer");
    await page.locator("#cf-remarks").fill("Client site auto fare reimbursement");

    await page.screenshot({
      path: "../../docs/workhub/screens/u4/runtime-entry-1440.png",
    });

    await page.getByRole("button", { name: /Post custom document/i }).click();
    await page.waitForURL(/\/vouchers\/[0-9a-f-]+$/i, { timeout: 20_000 });

    // 5. Verify detail page shows custom fields
    await expect(page.getByTestId("voucher-custom-fields")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("PCV-0001").first()).toBeVisible();
    await expect(page.getByText("Suresh Nair").first()).toBeVisible();
    await expect(page.getByText("Conveyance").first()).toBeVisible();

    await page.screenshot({
      path: "../../docs/workhub/screens/u4/voucher-detail-1440.png",
    });

    // 6. Verify print page renders custom fields
    const detailUrl = page.url();
    await page.goto(`${detailUrl}/print?format=voucher`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("print-custom-fields")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByText("Suresh Nair").first()).toBeVisible();
  });
});
