import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createSql, schema, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import { generateRichExcelTemplateXlsx } from "@coridawn/importers";
import {
  assertQaDatabase,
  createCompany,
  resetCompany,
  signInAs,
} from "./support/qa-session";

const appUrl = process.env.E2E_APP_URL ?? "http://localhost:3300";
const accountsUrl = process.env.E2E_ACCOUNTS_URL ?? "http://localhost:3301";
const screensDir = resolve(process.cwd(), "../../docs/release/screenshots");

async function addCookiesForBothOrigins(page: Page) {
  const cookies = await page.context().cookies(accountsUrl);
  const authCookie = cookies.find((c) => c.name.includes("session_token"));
  if (authCookie) {
    await page.context().addCookies([
      {
        name: authCookie.name,
        value: authCookie.value,
        url: appUrl,
        httpOnly: true,
        secure: authCookie.secure,
        sameSite: "Lax",
      },
    ]);
  }
}

async function selectComboboxEntity(
  page: Page,
  triggerSelector: string,
  searchText: string,
  optionPattern: RegExp,
) {
  await page.locator(triggerSelector).click({ timeout: 15_000 });
  const searchInput = page.locator('input[placeholder*="Search"]').last();
  if (await searchInput.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await searchInput.fill(searchText);
  }
  await page
    .getByRole("option", { name: optionPattern })
    .or(page.getByRole("button", { name: optionPattern }))
    .first()
    .click({ timeout: 15_000 });
}

async function fillInlineField(page: Page, selector: string, value: string) {
  const target = page.locator(selector);
  await target.click({ timeout: 10_000 });
  const input = page.locator("input:focus");
  if ((await input.count()) > 0) {
    await input.fill(value);
    await input.press("Enter");
  } else {
    await target.fill(value);
    await target.press("Tab");
  }
}

test.describe("Phase 1 Release Smoke Suite", () => {
  test("verifies end-to-end release smoke flows headlessly against production build", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    assertQaDatabase();
    mkdirSync(screensDir, { recursive: true });
    await page.setViewportSize({ width: 1440, height: 900 });

    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("console", (msg) => {
      const text = msg.text();
      if (msg.type() === "error" || /Unhandled|Application error/i.test(text)) {
        consoleErrors.push(text);
      }
    });
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // 1. Sign-in gate check & QA sign-in + onboarding company creation
    await page.goto(`${appUrl}/dashboard`);
    await expect(page).toHaveURL(/\/sign-in/, { timeout: 15_000 });

    const session = await signInAs(page.context(), {
      role: "owner",
      name: "Release Smoke Owner",
    });
    const company = await createCompany(page.context().request, {
      legalName: `Release Smoke Corp ${randomUUID().slice(0, 6)}`,
      state: "27",
    });
    await addCookiesForBothOrigins(page);

    const dbSql = createSql();
    let companyHandle = "";
    let expenseAccId = "";
    let cashAccId = "";
    let saleVoucherId: string;

    try {
      // Seed party masters, catalog item, Scale plan, and 18 Cost Centres
      await withTenantTx(
        dbSql,
        company.companyId,
        session.userId,
        async (tx) => {
          const [coRow] = (await tx.execute(
            `SELECT handle FROM company WHERE id = '${company.companyId}'::uuid LIMIT 1`,
          )) as Array<{ handle: string }>;
          companyHandle = coRow!.handle;

          const grpRows = (await tx.execute(
            `SELECT id::text AS id, reserved_key FROM account_group WHERE company_id = '${company.companyId}'::uuid`,
          )) as Array<{ id: string; reserved_key: string | null }>;
          const debtorGrp = grpRows.find(
            (g) => g.reserved_key === "sundry_debtors",
          )!.id;
          const creditorGrp = grpRows.find(
            (g) => g.reserved_key === "sundry_creditors",
          )!.id;

          await tx.insert(schema.account).values([
            {
              companyId: company.companyId,
              accountGroupId: debtorGrp,
              name: "Smoke Retail Customer",
              code: "SMK_CUST",
              isParty: true,
              partyType: "debtor",
              stateCode: "27",
            },
            {
              companyId: company.companyId,
              accountGroupId: creditorGrp,
              name: "Smoke Industrial Supplier",
              code: "SMK_SUPP",
              isParty: true,
              partyType: "creditor",
              stateCode: "27",
            },
          ]);

          const unitRows = (await tx.execute(
            `SELECT id::text AS id FROM unit WHERE company_id = '${company.companyId}'::uuid LIMIT 1`,
          )) as Array<{ id: string }>;
          await tx.insert(schema.stockItem).values({
            companyId: company.companyId,
            name: "Smoke Brass Valve",
            sku: "SMK-VALVE-01",
            unitId: unitRows[0]!.id,
            itemType: "stock",
            hsnSac: "84818090",
            gstRate: "18.00",
            taxability: "taxable",
            standardCost: "500.000000",
            standardSellingPrice: "1000.000000",
            openingQuantity: "0.000000",
            openingRate: "0.000000",
            openingValue: "0.00",
            isActive: true,
          });

          // Put company on Scale plan so Report Studio SQL works
          const scalePlans = (await tx.execute(
            `SELECT id::text AS id FROM plan WHERE name = 'scale' LIMIT 1`,
          )) as Array<{ id: string }>;
          if (scalePlans[0]?.id) {
            await tx.execute(`
            INSERT INTO subscription (company_id, plan_id, interval, status, current_period_start, current_period_end)
            VALUES ('${company.companyId}'::uuid, '${scalePlans[0].id}'::uuid, 'yearly', 'active', NOW(), NOW() + INTERVAL '365 days')
            ON CONFLICT DO NOTHING
          `);
          }

          // Enable CPC and seed 18 cost centres with posted expense voucher allocations
          await tx.execute(`
          UPDATE company
          SET cost_profit_centres_enabled = true,
              track_cost_centres = true
          WHERE id = '${company.companyId}'::uuid
        `);

          const existingCats = (await tx.execute(
            `SELECT id::text AS id FROM cost_category WHERE company_id = '${company.companyId}'::uuid LIMIT 1`,
          )) as Array<{ id: string }>;
          let catId = existingCats[0]?.id;
          if (!catId) {
            const [cat] = (await tx.execute(`
            INSERT INTO cost_category (company_id, code, name, is_primary, active)
            VALUES ('${company.companyId}'::uuid, 'DEPT', 'Departments', true, true)
            RETURNING id::text AS id
          `)) as Array<{ id: string }>;
            catId = cat!.id;
          }

          const ccEntries: Array<{ id: string; name: string }> = [];
          for (let i = 1; i <= 18; i++) {
            const ccName = `Smoke CC ${String(i).padStart(2, "0")}`;
            const ccCode = `CC${String(i).padStart(2, "0")}`;
            const [cc] = (await tx.execute(`
            INSERT INTO cost_centre (company_id, category_id, name, code, status)
            VALUES ('${company.companyId}'::uuid, '${catId}'::uuid, '${ccName}', '${ccCode}', 'active')
            RETURNING id::text AS id
          `)) as Array<{ id: string }>;
            ccEntries.push({ id: cc!.id, name: ccName });
          }

          const accs = (await tx.execute(`
          SELECT a.id::text AS id, ag.reserved_key
          FROM account a
          JOIN account_group ag ON ag.id = a.account_group_id
          WHERE a.company_id = '${company.companyId}'::uuid
        `)) as Array<{ id: string; reserved_key: string | null }>;
          expenseAccId =
            accs.find((a) => a.reserved_key === "indirect_expenses")?.id ??
            accs[0]!.id;
          cashAccId =
            accs.find((a) => a.reserved_key === "cash")?.id ?? accs[0]!.id;

          const postedExp = await createAndPostVoucher(tx, {
            companyId: company.companyId,
            userId: session.userId,
            voucherType: "payment",
            date: "2026-06-01",
            narration: "18 Cost Centre allocation check",
            lines: [
              { accountId: expenseAccId, debit: "18000.00", credit: "0.00" },
              { accountId: cashAccId, debit: "0.00", credit: "18000.00" },
            ],
          });
          const expLines = (await tx.execute(`
          SELECT id::text AS id FROM voucher_line
          WHERE voucher_id = '${postedExp.id}'::uuid AND debit > 0
          LIMIT 1
        `)) as Array<{ id: string }>;
          for (const cc of ccEntries) {
            await tx.execute(`
            INSERT INTO cost_centre_allocation (
              company_id, voucher_id, voucher_line_id, cost_category_id,
              cost_centre_id, cost_centre_name, amount, amount_paise
            ) VALUES (
              '${company.companyId}'::uuid, '${postedExp.id}'::uuid, '${expLines[0]!.id}'::uuid,
              '${catId}'::uuid, '${cc.id}'::uuid, '${cc.name}', 1000.00, 100000
            )
          `);
          }
        },
      );

      // 2. Home + Polaris v2.0 Copilot floating dock & non-overlapping AI assistant header
      await page.goto(`${appUrl}/`, { waitUntil: "networkidle" });
      await expect(
        page.getByRole("heading", { name: /^(?:Hello|Welcome to Coridawn)/ }),
      ).toBeVisible();
      const floatingDock = page.getByTestId("copilot-floating-dock");
      await expect(floatingDock).toBeVisible();
      await page.getByTestId("copilot-dock-open-btn").click();
      const aiPanel = page.getByTestId("ai-panel");
      await expect(aiPanel).toBeVisible();
      await expect(
        page.getByRole("complementary", { name: "AI assistant" }),
      ).toBeVisible();
      await expect(floatingDock).toBeHidden();
      const titleBox = await aiPanel
        .getByTestId("ai-panel-title")
        .boundingBox();
      const memoryBtnBox = await aiPanel
        .getByTestId("ai-memory-btn")
        .boundingBox();
      expect(titleBox).not.toBeNull();
      expect(memoryBtnBox).not.toBeNull();
      if (titleBox && memoryBtnBox) {
        expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(
          memoryBtnBox.x + 1,
        );
      }
      await page.screenshot({
        path: resolve(screensDir, "01-home-ai-assistant.png"),
        fullPage: false,
      });

      // 3. Purchase Bill via UI (perpetual inventory credits stock + checks Books & CPC wording)
      await page.goto(`${appUrl}/purchases/bills/new`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByTestId("voucher-paper").first()).toBeVisible({
        timeout: 15_000,
      });
      await selectComboboxEntity(
        page,
        "#party-picker-button",
        "Smoke Industrial",
        /Smoke Industrial Supplier/i,
      );
      await fillInlineField(page, "#voucher-reference-input", "SUP-INV-1001");
      await selectComboboxEntity(
        page,
        "#line-0-desc",
        "Smoke Brass",
        /Smoke Brass Valve/i,
      );
      await fillInlineField(page, "#line-0-qty", "10");
      await fillInlineField(page, "#line-0-rate", "500");

      const rail = page.getByTestId("settings-rail");
      await rail.getByRole("tab", { name: "Books & CPC" }).click();
      await expect(
        rail.getByText(/Purchase \/ Expense Account/i),
      ).toBeVisible();
      await expect(rail).not.toContainText("Net taxable sales value");
      await expect(rail).not.toContainText("Ind AS 115");

      await page.getByRole("button", { name: "Post", exact: true }).click();
      await expect(page.getByText(/Voucher Posted Successfully!/i)).toBeVisible(
        { timeout: 15_000 },
      );
      await page.getByRole("button", { name: "Close" }).first().click();

      // 4. Sales Invoice via UI + Print preview
      await page.goto(`${appUrl}/vouchers/new?type=sale`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByTestId("voucher-paper").first()).toBeVisible({
        timeout: 15_000,
      });
      await selectComboboxEntity(
        page,
        "#party-picker-button",
        "Smoke Retail",
        /Smoke Retail Customer/i,
      );
      await selectComboboxEntity(
        page,
        "#line-0-desc",
        "Smoke Brass",
        /Smoke Brass Valve/i,
      );
      await fillInlineField(page, "#line-0-qty", "4");
      await fillInlineField(page, "#line-0-rate", "1000");

      await page.getByRole("button", { name: "Post", exact: true }).click();
      await expect(page.getByText(/Voucher Posted Successfully!/i)).toBeVisible(
        { timeout: 15_000 },
      );
      await page.screenshot({
        path: resolve(screensDir, "02-sales-invoice-posted.png"),
        fullPage: false,
      });
      await page.getByRole("button", { name: "Close" }).first().click();

      // Fetch posted sales voucher id for print + reversal + credit note linking
      const postedSaleRows = (await withTenantTx(
        dbSql,
        company.companyId,
        session.userId,
        (tx) =>
          tx.execute(`
          SELECT id::text AS id, voucher_number, total_amount::text AS total_amount
          FROM voucher
          WHERE company_id = '${company.companyId}'::uuid AND voucher_type = 'sales' AND status = 'posted'
          ORDER BY created_at DESC LIMIT 1
        `),
      )) as Array<{ id: string; voucher_number: string; total_amount: string }>;
      saleVoucherId = postedSaleRows[0]!.id;
      const saleNumber = postedSaleRows[0]!.voucher_number;

      await page.goto(
        `${appUrl}/vouchers/${saleVoucherId}/print?format=tax-invoice`,
        {
          waitUntil: "networkidle",
        },
      );
      await expect(page.getByText(saleNumber).first()).toBeVisible();
      await expect(
        page.getByText(/Smoke Retail Customer/i).first(),
      ).toBeVisible();

      // 5. Credit Note UI: no Due Date, PO #, E-Way, Bank/UPI QR; valid explanation; linked + unlinked warn posting
      await page.goto(`${appUrl}/sales/credit-notes/new`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByTestId("voucher-paper").first()).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.locator("#due-date-button")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Add PO #" })).toHaveCount(
        0,
      );
      await expect(
        page.getByRole("button", { name: "E-Way / Vehicle" }),
      ).toHaveCount(0);
      await expect(page.getByText(/Bank & Payment Details/i)).toHaveCount(0);
      await expect(
        page.getByText(/Payment is due within the agreed credit period/i),
      ).toHaveCount(0);

      const cnRail = page.getByTestId("settings-rail");
      await cnRail.getByRole("tab", { name: "Books & CPC" }).click();
      await expect(cnRail).not.toContainText(/Income increases/i);

      // First credit note WITH original invoice link
      await selectComboboxEntity(
        page,
        "#party-picker-button",
        "Smoke Retail",
        /Smoke Retail Customer/i,
      );
      await expect(
        page.getByTestId("note-original-invoice-panel"),
      ).toBeVisible();
      await fillInlineField(page, "#original-invoice-number-input", saleNumber);
      await fillInlineField(
        page,
        "#original-invoice-value-input",
        postedSaleRows[0]!.total_amount,
      );
      await selectComboboxEntity(
        page,
        "#line-0-desc",
        "Smoke Brass",
        /Smoke Brass Valve/i,
      );
      await fillInlineField(page, "#line-0-qty", "1");
      await fillInlineField(page, "#line-0-rate", "1000");
      await page.screenshot({
        path: resolve(screensDir, "03-credit-note-clean.png"),
        fullPage: false,
      });
      await page.getByRole("button", { name: "Post", exact: true }).click();
      await expect(page.getByText(/Voucher Posted Successfully!/i)).toBeVisible(
        { timeout: 15_000 },
      );
      await page.getByRole("button", { name: "Close" }).first().click();

      // Second credit note WITHOUT original invoice link (verifies enforce_note_link='warn' safe rollout)
      await page.goto(`${appUrl}/sales/credit-notes/new`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByTestId("voucher-paper").first()).toBeVisible({
        timeout: 15_000,
      });
      await selectComboboxEntity(
        page,
        "#party-picker-button",
        "Smoke Retail",
        /Smoke Retail Customer/i,
      );
      await selectComboboxEntity(
        page,
        "#line-0-desc",
        "Smoke Brass",
        /Smoke Brass Valve/i,
      );
      await fillInlineField(page, "#line-0-qty", "1");
      await fillInlineField(page, "#line-0-rate", "500");
      await page.getByRole("button", { name: "Post", exact: true }).click();
      await expect(page.getByText(/Voucher Posted Successfully!/i)).toBeVisible(
        { timeout: 15_000 },
      );
      await page.getByRole("button", { name: "Close" }).first().click();

      // 6. Payment Received via UI
      await page.goto(`${appUrl}/sales/payments-received/new`, {
        waitUntil: "networkidle",
      });
      await expect(
        page.getByRole("combobox", { name: "Received From" }),
      ).toBeVisible({ timeout: 15_000 });
      await page.getByRole("combobox", { name: "Received From" }).click();
      await page
        .getByRole("option", { name: /Smoke Retail Customer/i })
        .first()
        .click({ timeout: 10_000 });
      const amtInput = page.getByPlaceholder("0.00").first();
      await amtInput.fill("1000");
      await page.getByRole("button", { name: "Post", exact: true }).click();
      await expect(page.getByText(/Voucher Posted Successfully!/i)).toBeVisible(
        { timeout: 15_000 },
      );
      await page.getByRole("button", { name: "Close" }).first().click();

      // 7. Reverse a posted voucher cleanly (no Draft+Reversed tag)
      await page.goto(`${appUrl}/vouchers/${saleVoucherId}`, {
        waitUntil: "networkidle",
      });
      await page.getByRole("button", { name: "Cancel this entry" }).click();
      await expect(
        page.getByRole("button", { name: "Confirm cancellation" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Confirm cancellation" }).click();
      await expect(
        page.getByText(/^(?:Reversed|Cancelled)$/).first(),
      ).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText(/^Draft$/)).toHaveCount(0);

      // 8. Stock page recon banner (0.00 diff / Stock matches books)
      await page.goto(`${appUrl}/stock`, { waitUntil: "networkidle" });
      await expect(page.getByText("Stock matches books")).toBeVisible({
        timeout: 15_000,
      });
      await page.screenshot({
        path: resolve(screensDir, "04-stock-recon.png"),
        fullPage: false,
      });

      // 9. Trial Balance, Balance Sheet, Profit & Loss
      for (const rpt of ["trial-balance", "balance-sheet", "profit-loss"]) {
        await page.goto(`${appUrl}/reports/${rpt}`, {
          waitUntil: "networkidle",
        });
        await expect(page.locator("main")).toBeVisible();
      }

      // 10. Cost Centre Summary shows ALL 18 seeded rows (no silent truncation)
      await page.goto(`${appUrl}/reports/cost-profit-centres`, {
        waitUntil: "networkidle",
      });
      await page.getByRole("tab", { name: "Cost Centre Summary" }).click();
      await expect(page.getByText("Smoke CC 01").first()).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText("Smoke CC 18").first()).toBeVisible({
        timeout: 15_000,
      });
      await page.screenshot({
        path: resolve(screensDir, "05-cost-centres-18.png"),
        fullPage: false,
      });

      // 11. Item Import (/import)
      await page.goto(`${appUrl}/import`, { waitUntil: "networkidle" });
      const itemsXlsx = await generateRichExcelTemplateXlsx("items", {
        companyName: "Release Smoke Corp",
        templateDepth: "basic",
        includeSampleRows: true,
      });
      await page
        .getByText("All Items (Mixed Goods & Services)")
        .first()
        .click({ timeout: 15_000 });
      await page.getByTestId("import-next-step2").click();
      await page.locator('input[type="file"]').first().setInputFiles({
        name: itemsXlsx.filename,
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: itemsXlsx.buffer,
      });
      await page
        .getByRole("button", { name: "Map columns" })
        .click({ timeout: 15_000 });
      await page
        .getByRole("button", { name: /Validate & review rows/i })
        .click();
      await page
        .getByRole("button", { name: /Import \d+ Valid Rows/i })
        .click();
      await expect(page.getByText("Import complete")).toBeVisible({
        timeout: 20_000,
      });

      // 12. /pay/[token]
      const payToken = `smk_pay_${Date.now()}`;
      await dbSql`
        INSERT INTO voucher_payment_link (
          company_id, voucher_number, amount, status, payment_url, external_link_id, allow_upi, allow_cards, allow_netbanking, created_by
        ) VALUES (
          ${company.companyId}::uuid, ${saleNumber}, 1500.00, 'active',
          ${`${appUrl}/pay/${payToken}`}, ${payToken}, true, true, true, 'release-smoke'
        )
      `;
      await page.goto(`${appUrl}/pay/${payToken}`, {
        waitUntil: "networkidle",
      });
      await expect(page.getByText(/4,720\.00/i).first()).toBeVisible({
        timeout: 10_000,
      });
      await page.screenshot({
        path: resolve(screensDir, "06-pay-token.png"),
        fullPage: false,
      });

      // 13. Report Studio Guarded SQL query
      await page.goto(`${appUrl}/c/${companyHandle}/reports/studio`, {
        waitUntil: "networkidle",
      });
      await page.getByRole("tab", { name: "SQL Studio (Scale)" }).click();
      const sqlEditor = page.getByTestId("studio-sql-editor");
      const errorsBeforeNegativeSql = consoleErrors.length;
      await sqlEditor.fill("DROP TABLE voucher");
      await page.getByTestId("studio-sql-run").click();
      await expect(
        page
          .getByRole("alert")
          .getByText(/Only read-only SELECT queries are allowed/i),
      ).toBeVisible({ timeout: 10_000 });
      // Drop the expected browser console entry produced by the intentional 400 rejection of DROP TABLE voucher
      for (
        let i = consoleErrors.length - 1;
        i >= errorsBeforeNegativeSql;
        i--
      ) {
        if (consoleErrors[i]?.includes("status of 400 (Bad Request)")) {
          consoleErrors.splice(i, 1);
        }
      }

      await sqlEditor.fill(
        "SELECT party_name, COUNT(*) AS bill_count, SUM(total_amount) AS total\nFROM reporting.rpt_bills\nGROUP BY party_name\nORDER BY total DESC",
      );
      await page.getByTestId("studio-sql-run").click();
      await expect(
        page.getByRole("alert").getByText(/Query execution issue/i),
      ).toHaveCount(0, { timeout: 10_000 });
      await expect(page.getByText(/Results — \d+ rows?/i).first()).toBeVisible({
        timeout: 15_000,
      });
      await page.screenshot({
        path: resolve(screensDir, "07-report-studio-sql.png"),
        fullPage: false,
      });

      expect(
        pageErrors,
        `Page errors encountered: ${pageErrors.join(" | ")}`,
      ).toEqual([]);
      expect(
        consoleErrors,
        `Console errors encountered: ${consoleErrors.join(" | ")}`,
      ).toEqual([]);
    } finally {
      await resetCompany(company.companyId).catch(() => undefined);
    }
  });
});
