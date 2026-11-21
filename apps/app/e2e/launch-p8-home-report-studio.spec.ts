import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { createAndPostVoucher } from "@indisoftpro/kernel";
import {
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const screensDir = resolve(process.cwd(), "../../docs/launch/screens");

async function putCompanyOnScale(
  ownerSql: ReturnType<typeof createSql>,
  companyId: string,
) {
  const [scalePlan] = (await ownerSql`
    SELECT id::text AS id FROM plan WHERE name = 'scale' LIMIT 1
  `) as Array<{ id: string }>;
  if (!scalePlan?.id) {
    throw new Error("Scale plan seed missing from plan table.");
  }

  await withTenantTx(ownerSql, companyId, "system", async (tx) => {
    const updated = await tx.execute<{ id: string }>(sql`
      UPDATE subscription
      SET plan_id = ${scalePlan.id}::uuid,
          status = 'active',
          updated_at = NOW()
      WHERE company_id = ${companyId}::uuid
      RETURNING id::text AS id
    `);
    if (updated.length === 0) {
      await tx.execute(sql`
        INSERT INTO subscription (
          company_id, plan_id, interval, status,
          current_period_start, current_period_end
        )
        VALUES (
          ${companyId}::uuid, ${scalePlan.id}::uuid, 'yearly', 'active',
          NOW(), NOW() + INTERVAL '365 days'
        )
      `);
    }
  });
}

test.describe("Phase 8: Customizable Home Canvas & Report Studio", () => {
  test("verifies Home Canvas persistence + Custom Card + Visual Builder + Guarded SQL (Scale)", async ({
    browser,
  }) => {
    test.setTimeout(150_000);
    assertQaDatabase();
    mkdirSync(screensDir, { recursive: true });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();

    const ownerSql = createSql();
    let companyId = "";
    let isolatedCompanyId = "";

    try {
      const ownerSession = await signInAs(context, {
        role: "owner",
        name: "Vikram Owner",
      });
      const created = await createCompany(context.request, {
        legalName: `P8 Studio Co ${Date.now()}`,
      });
      companyId = created.companyId;
      const handleMatch = /\/c\/([^/]+)/.exec(created.redirectUrl);
      const companyHandle = handleMatch?.[1] ?? "";
      expect(companyHandle.length).toBeGreaterThan(0);

      await putCompanyOnScale(ownerSql, companyId);

      // Seed isolated second company in Postgres to verify RLS in SQL Studio
      const isoUserId = `p8-iso-${Date.now()}`;
      const [isoCo] = (await ownerSql`
        INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
        VALUES (${`P8 Isolated CoB ${Date.now()}`}, ${isoUserId}, '2026-04-01', NOW(), NOW())
        RETURNING id::text AS id
      `) as Array<{ id: string }>;
      isolatedCompanyId = isoCo!.id;
      await withTenantTx(ownerSql, isolatedCompanyId, isoUserId, (tx) =>
        seedCompanyMasters({ tx, companyId: isolatedCompanyId }),
      );

      const todayIso = new Date().toISOString().slice(0, 10);

      await withTenantTx(
        ownerSql,
        companyId,
        ownerSession.userId,
        async (tx) => {
          const [cash] = await tx.execute<{ id: string }>(sql`
          SELECT id::text AS id FROM account WHERE company_id = ${companyId}::uuid AND name = 'Cash' LIMIT 1
        `);
          const [sales] = await tx.execute<{ id: string }>(sql`
          SELECT a.id::text AS id FROM account a
          JOIN account_group ag ON ag.id = a.account_group_id
          WHERE a.company_id = ${companyId}::uuid AND ag.reserved_key = 'sales_accounts'
          LIMIT 1
        `);
          await createAndPostVoucher(tx, {
            companyId,
            userId: ownerSession.userId,
            voucherType: "sales",
            date: todayIso,
            partyName: "Alpha Textiles Pvt Ltd",
            lines: [
              { accountId: cash!.id, debit: "5000.00", credit: "0.00" },
              { accountId: sales!.id, debit: "0.00", credit: "5000.00" },
            ],
          });
        },
      );

      await withTenantTx(ownerSql, isolatedCompanyId, isoUserId, async (tx) => {
        const [cash] = await tx.execute<{ id: string }>(sql`
          SELECT id::text AS id FROM account WHERE company_id = ${isolatedCompanyId}::uuid AND name = 'Cash' LIMIT 1
        `);
        const [sales] = await tx.execute<{ id: string }>(sql`
          SELECT a.id::text AS id FROM account a
          JOIN account_group ag ON ag.id = a.account_group_id
          WHERE a.company_id = ${isolatedCompanyId}::uuid AND ag.reserved_key = 'sales_accounts'
          LIMIT 1
        `);
        await createAndPostVoucher(tx, {
          companyId: isolatedCompanyId,
          userId: isoUserId,
          voucherType: "sales",
          date: todayIso,
          partyName: "Beta Isolated Secret Co",
          lines: [
            { accountId: cash!.id, debit: "9999.00", credit: "0.00" },
            { accountId: sales!.id, debit: "0.00", credit: "9999.00" },
          ],
        });
      });

      // Part A: Home Canvas customization + Undo/Redo + Custom Card + Reload persistence
      await page.goto(`${appUrl}/c/${companyHandle}`, {
        waitUntil: "domcontentloaded",
      });
      await expect(
        page.getByRole("heading", { name: "Financial workspace canvas" }),
      ).toBeVisible({ timeout: 20_000 });

      const canvasGrid = page.getByTestId("home-canvas-grid");
      await expect(canvasGrid).toBeVisible();
      await expect(
        canvasGrid.locator('[data-canvas-card="kpi_sales"]'),
      ).toContainText("5,000.00");

      await page.getByRole("button", { name: "Customize canvas" }).click();
      await expect(
        page.getByRole("button", { name: "Save layout" }),
      ).toBeVisible();

      const salesCard = canvasGrid.locator('[data-canvas-card="kpi_sales"]');
      await salesCard.getByRole("button", { name: "12", exact: true }).click();
      await expect(salesCard).toContainText("12 col");

      // Undo -> reverts to 3 col; Redo -> returns to 12 col
      await page.getByRole("button", { name: "Undo canvas change" }).click();
      await expect(salesCard).toContainText("3 col");
      await page.getByRole("button", { name: "Redo canvas change" }).click();
      await expect(salesCard).toContainText("12 col");

      // Add a Custom Card backed by posted sales vouchers
      await page.getByRole("button", { name: "Custom card" }).click();
      await expect(
        page.getByRole("heading", { name: "New Custom Card" }),
      ).toBeVisible();
      await page.getByLabel("Card title").fill("Monthly Sales by Customer");
      await page.getByRole("button", { name: "Add card to canvas" }).click();
      await expect(page.getByText("Custom card added").first()).toBeVisible({
        timeout: 15_000,
      });
      await expect(
        canvasGrid.getByText("Monthly Sales by Customer"),
      ).toBeVisible();

      // Save layout & verify persistence after full browser reload
      await page.getByRole("button", { name: "Save layout" }).click();
      await expect(page.getByText("Home canvas saved").first()).toBeVisible({
        timeout: 15_000,
      });

      await page.reload({ waitUntil: "domcontentloaded" });
      await expect(
        page
          .getByTestId("home-canvas-grid")
          .getByText("Monthly Sales by Customer"),
      ).toBeVisible({ timeout: 20_000 });
      await expect(
        page
          .getByTestId("home-canvas-grid")
          .locator('[data-canvas-card="kpi_sales"]'),
      ).toHaveClass(/lg:col-span-12/);

      await page
        .getByRole("heading", { name: "Financial workspace canvas" })
        .scrollIntoViewIfNeeded();
      await page.screenshot({
        path: resolve(screensDir, "p8-home-canvas.png"),
        fullPage: false,
      });

      // Part B: Report Studio navigation from /reports -> Visual Builder + Guarded SQL (Scale)
      await page.goto(`${appUrl}/c/${companyHandle}/reports`, {
        waitUntil: "domcontentloaded",
      });
      await page
        .getByRole("link", { name: "Report Studio", exact: true })
        .click();
      await expect(page).toHaveURL(
        new RegExp(`/c/${companyHandle}/reports/studio`),
        { timeout: 15_000 },
      );

      await expect(page.getByTestId("studio-results")).toBeVisible({
        timeout: 15_000,
      });
      await page.getByTestId("studio-visual-run").click();
      await expect(page.getByTestId("studio-total-badge")).toContainText(
        "5,000.00",
        { timeout: 15_000 },
      );

      await page.screenshot({
        path: resolve(screensDir, "p8-report-studio-visual.png"),
        fullPage: false,
      });

      // SQL Studio (Scale) tab: test rejection first, then valid tenant-isolated query
      await page.getByRole("tab", { name: "SQL Studio (Scale)" }).click();
      const sqlEditor = page.getByTestId("studio-sql-editor");
      await sqlEditor.fill("DROP TABLE voucher");
      await page.getByTestId("studio-sql-run").click();
      await expect(page.getByTestId("studio-query-error")).toBeVisible({
        timeout: 10_000,
      });

      await sqlEditor.fill(
        "SELECT party_name, COUNT(*) AS invoice_count, SUM(total_amount) AS sales_total\nFROM reporting.rpt_invoices\nGROUP BY party_name\nORDER BY sales_total DESC",
      );
      await page.getByTestId("studio-sql-run").click();
      await expect(page.getByTestId("studio-query-error")).toHaveCount(0, {
        timeout: 10_000,
      });

      const resultsRegion = page.getByTestId("studio-results");
      await expect(resultsRegion).toContainText("Alpha Textiles Pvt Ltd", {
        timeout: 15_000,
      });
      await expect(resultsRegion).not.toContainText("Beta Isolated Secret Co");

      await page.screenshot({
        path: resolve(screensDir, "p8-report-studio-sql.png"),
        fullPage: false,
      });

      // Verify CSV export download works
      const downloadPromise = page.waitForEvent("download");
      await page.getByTestId("studio-export-csv").click();
      const download = await downloadPromise;
      expect(download.suggestedFilename()).toContain(".csv");

      // Save SQL report and verify it appears under Saved Reports
      await page.getByTestId("studio-save-btn").click();
      await page.getByLabel("Report name").fill("Scale Invoice Breakdown");
      await page
        .getByRole("dialog")
        .getByRole("button", { name: "Save report" })
        .click();
      await expect(page.getByText("Report saved").first()).toBeVisible({
        timeout: 15_000,
      });
      await page.getByRole("tab", { name: /^Saved Reports/ }).click();
      await expect(
        page.getByText("Scale Invoice Breakdown", { exact: true }),
      ).toBeVisible();
    } finally {
      if (companyId) {
        await resetCompany(companyId).catch(() => null);
      }
      if (isolatedCompanyId) {
        await ownerSql`DELETE FROM company WHERE id = ${isolatedCompanyId}::uuid`.catch(
          () => null,
        );
      }
      await context.close();
    }
  });
});
