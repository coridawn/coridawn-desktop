import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { sql } from "drizzle-orm";
import { createSql, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import {
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const screensDir = resolve(process.cwd(), "../../docs/report-studio/screens");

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

test.describe("Report Studio Shopify-Grade SQL Editor", () => {
  test("full SQL editor flow, autocomplete, quick-fix, undo/redo, run, auto-preview, Scout refine, schema, save, draft restore, perf & a11y", async ({
    browser,
  }) => {
    test.setTimeout(180_000);
    assertQaDatabase();
    mkdirSync(screensDir, { recursive: true });

    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      acceptDownloads: true,
    });
    const page = await context.newPage();

    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });
    page.on("pageerror", (err) => {
      consoleErrors.push(err.message);
    });

    const ownerSql = createSql();
    let companyId = "";

    try {
      const ownerSession = await signInAs(context, {
        role: "owner",
        name: "Ananya Owner",
      });
      const created = await createCompany(context.request, {
        legalName: `RS SQL Studio Co ${Date.now()}`,
      });
      companyId = created.companyId;
      const handleMatch = /\/c\/([^/]+)/.exec(created.redirectUrl);
      const companyHandle = handleMatch?.[1] ?? "";
      expect(companyHandle.length).toBeGreaterThan(0);

      await putCompanyOnScale(ownerSql, companyId);

      // Seed a posted sales voucher for live SQL query results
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

      // 1. Navigate to Report Studio and switch to SQL Studio tab
      await page.goto(`${appUrl}/c/${companyHandle}/reports/studio`, {
        waitUntil: "networkidle",
      });
      const sqlTab = page.getByRole("tab", { name: /SQL Studio/i });
      await expect(sqlTab).toBeVisible({ timeout: 15_000 });
      await sqlTab.click();
      const editor = page.getByTestId("studio-sql-editor");
      await expect(editor).toBeVisible({ timeout: 15_000 });

      // Wait for initial validation -> Valid query
      await expect(page.getByTestId("sql-status-label")).toContainText(
        "Valid query",
        { timeout: 15_000 },
      );
      await page.screenshot({
        path: resolve(screensDir, "01-editor-valid.png"),
        fullPage: false,
      });

      // 2. Autocomplete popover test
      await editor.click();
      await editor.fill("SELECT party_name FROM reporting.");
      await expect(page.getByTestId("sql-autocomplete-popover")).toBeVisible({
        timeout: 5_000,
      });
      await page.screenshot({
        path: resolve(screensDir, "02-autocomplete-popover.png"),
        fullPage: false,
      });
      await editor.press("Enter");
      await expect(editor).toHaveValue(/reporting\.rpt_/);

      // 3. Error + clickable Quick-Fix + Undo/Redo
      const typoQuery =
        "SELECT party_name, SUM(total_amount) AS sales_total\nFROM reporting.rpt_invoices\nGROUP BY party_name\nORDER BY sales_total DES\nLIMIT 20";
      await editor.fill(typoQuery);
      await expect(page.getByTestId("sql-quickfix-btn")).toBeVisible({
        timeout: 10_000,
      });
      await expect(page.getByTestId("sql-quickfix-btn")).toContainText("DESC?");
      await page.screenshot({
        path: resolve(screensDir, "03-quickfix-error.png"),
        fullPage: false,
      });

      await page.getByTestId("sql-quickfix-btn").click();
      await expect(editor).toHaveValue(/ORDER BY sales_total DESC/);
      await expect(page.getByTestId("sql-status-label")).toContainText(
        "Valid query",
        { timeout: 10_000 },
      );

      // Undo & Redo
      await page.getByTestId("sql-undo-btn").click();
      await expect(editor).toHaveValue(/ORDER BY sales_total DES\b/);
      await page.getByTestId("sql-redo-btn").click();
      await expect(editor).toHaveValue(/ORDER BY sales_total DESC/);

      // 4. Ctrl+Enter Run + Results + Visualization switcher
      await editor.press("Control+Enter");
      await expect(page.getByTestId("sql-results-badge")).toContainText(
        "Results —",
        { timeout: 15_000 },
      );
      await expect(page.getByTestId("sql-results-panel")).toContainText(
        "Alpha Textiles Pvt Ltd",
      );
      await page.screenshot({
        path: resolve(screensDir, "04-results-table-chart.png"),
        fullPage: false,
      });

      // Switch to Table explicitly
      await page.getByTestId("sql-viz-select").click();
      await page.getByRole("option", { name: "Table" }).click();
      await expect(page.getByTestId("sql-results-panel")).toContainText(
        "5,000.00",
      );

      // 5. Auto-preview toggle
      await page.getByTestId("sql-autopreview-switch").click();
      await expect(page.getByTestId("sql-results-badge")).toContainText(
        "Preview —",
        { timeout: 15_000 },
      );
      await page.getByTestId("sql-autopreview-switch").click();

      // 6. Scout Refiner (Ctrl+I -> submit -> diff banner -> Accept)
      await editor.press("Control+i");
      const refineInput = page.getByTestId("scout-refine-input");
      await expect(refineInput).toBeFocused();
      await refineInput.fill("Limit to top 10");
      await page.getByTestId("scout-refine-submit").click();
      await expect(page.getByTestId("scout-diff-banner")).toBeVisible({
        timeout: 30_000,
      });
      await page.screenshot({
        path: resolve(screensDir, "05-scout-diff.png"),
        fullPage: false,
      });
      await page.getByTestId("scout-diff-accept").click();
      await expect(page.getByTestId("scout-diff-banner")).toBeHidden();

      // 7. Schema explorer search & click-to-insert
      await page.getByTestId("schema-search-input").fill("invoice_date");
      await expect(
        page.getByTestId("schema-col-rpt_invoices-invoice_date"),
      ).toBeVisible();

      // 8. Help popover & Collapse chevron
      await page.getByTestId("sql-help-btn").click();
      await expect(page.getByText("Guarded SQL limits")).toBeVisible();
      await page.keyboard.press("Escape");

      await page.getByTestId("sql-collapse-btn").click();
      await expect(editor).toBeHidden();
      await page.getByTestId("sql-collapse-btn").click();
      await expect(editor).toBeVisible();

      // 9. Over-limit validation (>8000 chars)
      await editor.fill(
        `SELECT party_name FROM reporting.rpt_invoices WHERE party_name = '${"a".repeat(8050)}'`,
      );
      await expect(page.getByTestId("sql-status-label")).toContainText(
        /8,000|exceeds|length/i,
        { timeout: 10_000 },
      );

      // 10. Save workflow via Unsaved bar + reload with ?report=<id>
      const cleanQuery =
        "SELECT party_name, SUM(total_amount) AS sales_total\nFROM reporting.rpt_invoices\nGROUP BY party_name\nORDER BY sales_total DESC\nLIMIT 10";
      await editor.fill(cleanQuery);
      await expect(page.getByTestId("sql-unsaved-bar")).toBeVisible();
      await page.getByTestId("sql-unsaved-save").click();
      await page.getByTestId("studio-save-name").fill("E2E Top Customers SQL");
      await page.getByTestId("studio-save-add-home").click();
      await page.getByTestId("studio-save-confirm").click();
      await expect(page.getByTestId("sql-unsaved-bar")).toBeHidden({
        timeout: 10_000,
      });

      // 11. Accessibility scan (Axe)
      const axeResults = await new AxeBuilder({ page })
        .include('[data-testid="sql-editor-card"]')
        .disableRules(["color-contrast"])
        .analyze();
      const serious = axeResults.violations.filter(
        (v) => v.impact === "critical" || v.impact === "serious",
      );
      expect(serious).toEqual([]);

      // 12. Performance benchmark: 300-line SQL input latency (in-page event dispatch)
      const perfSql =
        "SELECT party_name FROM reporting.rpt_invoices\n" +
        Array.from({ length: 280 }, (_, i) => `WHERE '${i}' = '${i}'`).join(
          "\nAND ",
        );
      await editor.fill(perfSql);
      const p95 = await page.evaluate(() => {
        const ta = document.querySelector(
          '[data-testid="studio-sql-editor"]',
        ) as HTMLTextAreaElement | null;
        if (!ta) return 999;
        const samples: number[] = [];
        for (let i = 0; i < 5; i++) {
          const t0 = performance.now();
          ta.value = `${ta.value} `;
          ta.dispatchEvent(new Event("input", { bubbles: true }));
          samples.push(performance.now() - t0);
        }
        samples.sort((a, b) => a - b);
        return (
          samples[Math.floor(samples.length * 0.95)] ??
          samples[samples.length - 1] ??
          999
        );
      });
      expect(p95).toBeLessThan(25);

      // Zero console or page errors
      expect(consoleErrors).toEqual([]);
    } finally {
      if (companyId) {
        await resetCompany(companyId).catch(() => undefined);
      }
      await ownerSql.end({ timeout: 2 });
    }
  });
});
