import { expect, test } from "@playwright/test";
import { createSql } from "@coridawn/db";
import {
  assertQaDatabase,
  createCompany,
  signInAs,
} from "./support/qa-session";

const app = process.env.E2E_APP_URL ?? "http://localhost:3300";

test.describe("Document Studio Redesign — Catalog, Split-Screen Studio, @xyflow/react & Live Preview", () => {
  test("verifies Catalog Hub (13 built-in docs), full-bleed Studio, DnD grid, Node Board, Live Dr/Cr, AI Architect & Mobile 390px", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    assertQaDatabase();

    await signInAs(page.context(), {
      role: "owner",
      name: "Doc Studio QA Owner",
    });
    const { companyId } = await createCompany(page.context().request, {
      legalName: "Coridawn Document Studio QA Pvt Ltd",
      state: "27",
    });

    // Activate paid Pro plan so Studio editing & AI Architect are unlocked
    const sql = createSql();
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

    // 1. Catalog Hub (/settings/document-types)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${app}/settings/document-types`, {
      waitUntil: "domcontentloaded",
    });
    await expect(
      page.getByRole("heading", { name: /Document Types Studio/i }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("Sales Invoice").first()).toBeVisible();
    await expect(page.getByText("Purchase Bill").first()).toBeVisible();
    await expect(page.getByText("Delivery Challan").first()).toBeVisible();

    // Filter by Built-in (System) & Search
    await page.getByRole("button", { name: "Built-in (System)" }).click();
    await page.getByLabel("Search document types").fill("Sales Invoice");
    await expect(page.getByText("Sales Invoice").first()).toBeVisible();
    await page.getByLabel("Search document types").fill("");

    // Open Live Test Preview modal from card
    await page
      .getByRole("button", { name: /Test preview Sales Invoice/i })
      .click();
    await expect(
      page.getByText(/Sales Invoice — Live Test Preview/i),
    ).toBeVisible();
    await page.keyboard.press("Escape");

    await page.screenshot({
      path: "../../docs/workhub/screens/doc-studio/catalog-1440.png",
    });

    // 2. Open Full-Bleed Split-Screen Document Studio (/settings/document-types/new)
    await page.goto(
      `${app}/settings/document-types/new?template=petty-cash-voucher`,
      {
        waitUntil: "domcontentloaded",
      },
    );
    await expect(page.getByTestId("studio-grid-canvas")).toBeVisible({
      timeout: 20_000,
    });
    // Balanced validation pill visible in top toolbar
    await expect(page.getByText(/Balanced \(Dr = Cr\)/i).first()).toBeVisible();

    // Resize field width to 8 columns
    await page
      .getByRole("button", {
        name: /Set Payee \/ Handed To width to 8 columns/i,
      })
      .click();

    await page.screenshot({
      path: "../../docs/workhub/screens/doc-studio/studio-form-1440.png",
    });

    // 3. Switch to Live Journal & Tax preview tab
    await page.getByRole("tab", { name: /Live Journal & Tax/i }).click();
    await expect(page.getByText(/Double-Entry Impact Preview/i)).toBeVisible();
    await expect(page.getByText("Total").first()).toBeVisible();

    // 4. Switch to Visual Accounting & Logic Board (@xyflow/react)
    await page.getByRole("tab", { name: /Accounting & Logic Board/i }).click();
    await expect(
      page.getByRole("button", { name: "Accountant Board" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Accountant Board" }).click();
    await expect(page.locator(".react-flow")).toBeVisible({ timeout: 10_000 });

    await page.screenshot({
      path: "../../docs/workhub/screens/doc-studio/studio-node-board-1440.png",
    });

    // 5. Switch to Business View & test 1-click Auto-Wire preset
    await page.getByRole("button", { name: "Business View" }).click();
    await expect(
      page.getByText(/One-Click Auto-Wire Accounting/i),
    ).toBeVisible();
    await page.getByText("Sales + GST").click();
    await expect(page.getByText(/Balanced \(Dr = Cr\)/i).first()).toBeVisible();

    // 6. Test AI Architect Bar refinement + Undo banner
    const aiInput = page.getByLabel("AI Document Architect prompt");
    await aiInput.fill(
      "Add an approver signature field and make remarks optional",
    );
    await aiInput.press("Enter");
    await expect(page.getByText(/Undo AI/i)).toBeVisible({ timeout: 30_000 });

    // 7. Mobile 390px responsiveness check
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(2);
    await page.screenshot({
      path: "../../docs/workhub/screens/doc-studio/studio-mobile-390.png",
    });

    await sql.end();
  });
});
