import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { sql } from "drizzle-orm";
import { expect, test } from "@playwright/test";
import { createSql, withTenantTx, withUserTx } from "@indisoftpro/db";
import { runImport, stageTallyXml } from "@indisoftpro/kernel";
import { createTransactionService } from "@indisoftpro/services/transactions";
import {
  createStockMasters,
  createStockValuation,
  transferStock,
} from "@indisoftpro/services/stock";
import {
  appBaseUrl,
  assertQaDatabase,
  createCompany,
  ensurePhaseThreeFiveEvidenceDirectory,
  resetCompany,
  signInAs,
} from "../support/qa-session";

test("item master screen creates units, godowns, and groups", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Item Masters ${randomUUID()}`,
  });

  try {
    const unitName = `U${randomUUID().slice(0, 5)}`;
    const firstGodown = `QA warehouse ${randomUUID()}`;
    const secondGodown = `QA overflow ${randomUUID()}`;
    const groupName = `QA group ${randomUUID()}`;

    await page.goto(`${appBaseUrl()}/items`);
    await page
      .getByRole("button", { name: "Units, godowns and groups" })
      .click();
    const masters = page.getByRole("dialog", { name: "Item masters" });

    const unitInput = masters.getByRole("textbox", {
      name: "New unit, e.g. Kg",
    });
    await unitInput.fill(unitName);
    await masters.getByRole("button", { name: "Add" }).nth(0).click();
    await expect(unitInput).toHaveValue("");
    await expect(
      masters.getByRole("button", { name: `Delete unit ${unitName}` }),
    ).toBeVisible();

    const godownInput = masters.getByRole("textbox", {
      name: "New godown, e.g. Warehouse 2",
    });
    await godownInput.fill(firstGodown);
    await masters.getByRole("button", { name: "Add" }).nth(1).click();
    await expect(godownInput).toHaveValue("");
    await expect(masters.getByText(firstGodown, { exact: true })).toBeVisible();

    await godownInput.fill(secondGodown);
    await masters.getByRole("button", { name: "Add" }).nth(1).click();
    await expect(godownInput).toHaveValue("");
    await expect(
      masters.getByText(secondGodown, { exact: true }),
    ).toBeVisible();

    const groupInput = masters.getByRole("textbox", {
      name: "New group, e.g. Fast-moving",
    });
    await groupInput.fill(groupName);
    await masters.getByRole("button", { name: "Add" }).nth(2).click();
    await expect(groupInput).toHaveValue("");
    await expect(masters.getByText(groupName, { exact: true })).toBeVisible();

    const rows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      async (tx) => {
        const unit = await tx.execute<{ name: string; symbol: string }>(sql`
          SELECT name, symbol FROM unit
          WHERE company_id = ${company.companyId}::uuid AND name = ${unitName}
        `);
        const godowns = await tx.execute<{ name: string }>(sql`
          SELECT name FROM godown
          WHERE company_id = ${company.companyId}::uuid
            AND name IN (${firstGodown}, ${secondGodown})
          ORDER BY name
        `);
        const group = await tx.execute<{ name: string }>(sql`
          SELECT name FROM stock_group
          WHERE company_id = ${company.companyId}::uuid AND name = ${groupName}
        `);
        const audits = await tx.execute<{ count: string }>(sql`
          SELECT COUNT(*)::text AS count FROM audit_log
          WHERE company_id = ${company.companyId}::uuid
            AND action = 'create'
            AND entity_type IN ('unit', 'godown', 'stock_group')
        `);
        return { unit, godowns, group, audits };
      },
    );
    expect(rows.unit[0]).toEqual({ name: unitName, symbol: unitName });
    expect(rows.godowns.map((row) => row.name)).toEqual(
      [firstGodown, secondGodown].sort(),
    );
    expect(rows.group[0]?.name).toBe(groupName);
    expect(rows.audits[0]?.count).toBe("4");

    await page.screenshot({
      path: resolve(
        ensurePhaseThreeFiveEvidenceDirectory(),
        "item-masters.png",
      ),
      fullPage: true,
    });
    await masters.getByText("Close", { exact: true }).click();
    await page.getByRole("button", { name: "New item" }).first().click();
    const itemDrawer = page.getByRole("dialog", { name: "New item" });
    await expect(
      itemDrawer.getByRole("button", { name: "Add item" }),
    ).toBeEnabled();
    await expect(page.locator('[data-slot="drawer-popup"]')).toBeVisible();
    await expect(page.locator('[data-layer="L1"]')).toHaveAttribute(
      "data-drawer-open",
      "true",
    );
    await expect(
      itemDrawer.getByRole("link", { name: "Open full page" }),
    ).toHaveAttribute("href", "/items/new");

    const [drawerLeft, sidebarGapWidth] = await Promise.all([
      page
        .locator('[data-slot="drawer-viewport"]')
        .evaluate((element) => getComputedStyle(element).left),
      page
        .locator('[data-slot="sidebar-gap"]')
        .evaluate((element) => getComputedStyle(element).width),
    ]);
    expect(Number.parseFloat(drawerLeft)).toBeCloseTo(
      Number.parseFloat(sidebarGapWidth),
      1,
    );
  } finally {
    await resetCompany(company.companyId);
  }
});

test("sale posts COGS only for stocked items", async ({ page }) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Stock Sale ${randomUUID()}`,
  });

  try {
    const itemName = `QA stocked goods ${randomUUID()}`;
    const customerName = `QA stock customer ${randomUUID()}`;
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const masters = createStockMasters();
    const transactions = createTransactionService();
    const unit = await masters.createUnit(scope, {
      name: `N${randomUUID().slice(0, 5)}`,
      isSimple: true,
    });
    const item = await masters.createItem(scope, {
      name: itemName,
      unitId: unit.id,
      openingQuantity: "10",
      openingRate: "10",
      openingDate: "2026-04-01",
    });
    await transactions.createParty(scope, {
      name: customerName,
      partyType: "debtor",
    });
    const accounts = await transactions.listAccounts(scope);
    const customer = accounts.find((account) => account.name === customerName);
    if (!customer) throw new Error("The stock-sale customer was not created.");

    await page.goto(`${appBaseUrl()}/vouchers/new?flow=sale`);
    await page.getByLabel("Who did you sell to?").click();
    await page.getByRole("option", { name: customerName }).click();
    await page.getByLabel("Date").fill("2026-04-10");
    await page.getByLabel("Invoice no.").fill(`QA-${randomUUID().slice(0, 8)}`);

    const line = page.getByRole("table").getByRole("row").nth(1);
    await line.getByRole("combobox").nth(0).click();
    await page.getByRole("option", { name: itemName }).click();
    await line.getByRole("textbox").nth(1).fill("5");
    await line.getByRole("textbox").nth(2).fill("30");

    await page.getByRole("button", { name: "Add line" }).click();
    const serviceLine = page.getByRole("table").getByRole("row").nth(2);
    await serviceLine.getByRole("textbox").nth(0).fill("Consulting service");
    await serviceLine.getByRole("textbox").nth(1).fill("1");
    await serviceLine.getByRole("textbox").nth(2).fill("50");

    await page.getByRole("button", { name: "Post entry" }).click();
    await expect(page).toHaveURL(/\/vouchers\/[0-9a-f-]+$/);
    const voucherId = page.url().split("/").at(-1);
    if (!voucherId) throw new Error("The posted sale has no voucher id.");

    const stockMovements = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          direction: string;
          quantity: string;
          value: string;
          voucher_id: string;
        }>(sql`
          SELECT direction, quantity::text, value::text, voucher_id::text
          FROM stock_movement
          WHERE company_id = ${company.companyId}::uuid
            AND stock_item_id = ${item.id}::uuid
            AND kind = 'document'
          ORDER BY occurred_on
        `),
    );
    expect(stockMovements).toEqual([
      {
        direction: "out",
        quantity: "5.0000",
        value: "50.00",
        voucher_id: voucherId,
      },
    ]);

    const saleRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          status: string;
          line_count: number;
          total_debit: string;
          total_credit: string;
          cogs_vouchers: number;
          service_item_movements: number;
        }>(sql`
          SELECT v.status,
                 (SELECT COUNT(*)::int FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id
                    AND vl.account_id = ${customer.id}::uuid) AS line_count,
                 (SELECT SUM(vl.debit)::text FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id)
                   AS total_debit,
                 (SELECT SUM(vl.credit)::text FROM voucher_line vl
                  WHERE vl.company_id = v.company_id AND vl.voucher_id = v.id)
                   AS total_credit,
                 (SELECT COUNT(*)::int FROM voucher cogs
                  WHERE cogs.company_id = v.company_id AND cogs.status = 'posted'
                    AND cogs.narration = ${`Cost of goods sold — ${itemName}`})
                   AS cogs_vouchers,
                 (SELECT COUNT(*)::int FROM stock_movement m
                  WHERE m.company_id = v.company_id
                    AND m.kind = 'document' AND m.voucher_id = v.id
                    AND m.stock_item_id <> ${item.id}::uuid)
                   AS service_item_movements
          FROM voucher v
          WHERE v.company_id = ${company.companyId}::uuid
            AND v.id = ${voucherId}::uuid
        `),
    );
    expect(saleRows[0]).toMatchObject({
      status: "posted",
      line_count: 1,
      total_debit: "200.00",
      total_credit: "200.00",
      cogs_vouchers: 1,
      service_item_movements: 0,
    });

    const valuation = await createStockValuation().reconcile(scope, {
      asOf: "2026-04-10",
    });
    expect(valuation).toMatchObject({
      stockValue: "50.00",
      ledgerBalance: "50.00",
      difference: "0.00",
      isBalanced: true,
    });

    await page.goto(
      `${appBaseUrl()}/reports/stock-summary?period=custom&from=2026-04-01&to=2026-04-10`,
    );
    const stockRow = page.getByRole("row").filter({ hasText: itemName });
    await expect(stockRow).toContainText("5.0000");
    await expect(stockRow).toContainText("50.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeFiveEvidenceDirectory(),
        "stock-summary.png",
      ),
      fullPage: true,
    });
    await page.evaluate(() => {
      window.print = () => {
        document.documentElement.dataset.qaPrintRequested = "true";
      };
    });
    await page.getByRole("button", { name: "Export" }).click();
    await page.getByRole("menuitem", { name: "Print or save as PDF" }).click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-qa-print-requested",
      "true",
    );
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("button", { name: "Export" })).toBeHidden();
    await expect(
      page.getByRole("heading", { name: "Stock summary", level: 1 }),
    ).toBeVisible();
    await expect(stockRow).toContainText("5.0000");
    await expect(stockRow).toContainText("50.00");
    await page.screenshot({
      path: resolve(
        ensurePhaseThreeFiveEvidenceDirectory(),
        "stock-summary-print.png",
      ),
    });
    await page.emulateMedia({ media: "screen" });

    await page.getByRole("button", { name: "Export" }).click();
    const stockDownloadPromise = page.waitForEvent("download");
    await page.getByRole("menuitem", { name: "Download CSV" }).click();
    const stockDownload = await stockDownloadPromise;
    const stockCsvPath = await stockDownload.path();
    if (!stockCsvPath) {
      throw new Error("The stock-summary CSV download has no local path.");
    }
    const stockCsv = await readFile(stockCsvPath, "utf8");
    expect(stockCsv).toContain("Stock summary");
    const stockCsvRow = stockCsv
      .split(/\r?\n/)
      .find((line) => line.startsWith(`${itemName},`));
    if (!stockCsvRow) {
      throw new Error("The stock item row was missing from stock-summary CSV.");
    }
    expect(stockCsvRow).toContain("5.0000");
    expect(stockCsvRow).toContain("50.00");
  } finally {
    await resetCompany(company.companyId);
  }
});

test("item opening stock, count, transfer, and godown valuation", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Stock ${randomUUID()}`,
  });

  try {
    const itemName = `QA stock item ${randomUUID()}`;
    const unitName = `QA unit ${randomUUID()}`;
    const unitSymbol = `Q${randomUUID().slice(0, 6)}`;
    const groupName = `QA group ${randomUUID()}`;
    const firstGodown = `QA warehouse ${randomUUID()}`;
    const secondGodown = `QA overflow ${randomUUID()}`;
    const scope = {
      companyId: company.companyId,
      userId: session.userId,
      period: { key: "custom" as const, from: "2026-04-01", to: "2027-03-31" },
    };
    const masters = createStockMasters();
    await masters.createUnit(scope, {
      name: unitName,
      symbol: unitSymbol,
      isSimple: true,
    });
    await masters.createStockGroup(scope, { name: groupName });
    await masters.createGodown(scope, { name: firstGodown });
    await masters.createGodown(scope, { name: secondGodown });

    await page.goto(`${appBaseUrl()}/items`);
    await page.getByRole("button", { name: "New item" }).first().click();
    const itemDialog = page.getByRole("dialog", { name: "New item" });
    await itemDialog.getByLabel("Item name").fill(itemName);
    await itemDialog.getByLabel("Group").click();
    await page.getByRole("option", { name: groupName }).click();
    await itemDialog.getByLabel("Unit").click();
    await page.getByRole("option", { name: unitSymbol }).click();
    await itemDialog.getByLabel("HSN / SAC").fill("QA-HSN-8471");
    await itemDialog.getByLabel("Reorder level").fill("95");
    await itemDialog.getByLabel("Quantity").fill("100");
    await itemDialog.getByLabel("Rate").fill("10");
    await itemDialog.getByLabel("As at date").fill("2026-04-01");
    await itemDialog.getByLabel("Godown").click();
    await page.getByRole("option", { name: firstGodown }).click();
    await itemDialog.getByRole("button", { name: "Add item" }).click();

    await expect(
      page.getByRole("link", { name: itemName, exact: true }),
    ).toBeVisible();
    const itemRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          id: string;
          hsn_sac: string;
          opening_quantity: string;
          opening_rate: string;
          opening_value: string;
          group_name: string | null;
          unit_name: string | null;
          unit_symbol: string | null;
        }>(sql`
          SELECT i.id, i.hsn_sac, i.opening_quantity::text,
                 i.opening_rate::text, i.opening_value::text,
                 g.name AS group_name, u.name AS unit_name,
                 u.symbol AS unit_symbol
          FROM stock_item i
          LEFT JOIN stock_group g ON g.id = i.stock_group_id
          LEFT JOIN unit u ON u.id = i.unit_id
          WHERE i.company_id = ${company.companyId}::uuid
            AND i.name = ${itemName}
        `),
    );
    const item = itemRows[0];
    if (!item) throw new Error("The new item was not saved.");
    expect(item).toMatchObject({
      hsn_sac: "QA-HSN-8471",
      opening_quantity: "100.0000",
      opening_rate: "10.00",
      opening_value: "1000.00",
      group_name: groupName,
      unit_name: unitName,
      unit_symbol: unitSymbol,
    });

    await page.goto(`${appBaseUrl()}/stock?split=1`);
    await expect(
      page.getByText(/Stock (value and your books match|matches books)/),
    ).toBeVisible();
    await expect(page.getByRole("cell", { name: firstGodown })).toBeVisible();

    const negativeStock = page.getByLabel("Negative stock");
    await negativeStock.click();
    await page.getByRole("option", { name: "Never allow" }).click();

    await page.getByRole("button", { name: "Count stock" }).click();
    const countDialog = page.getByRole("dialog", { name: "Count stock" });
    await countDialog.getByLabel("Item").click();
    await page.getByRole("option", { name: itemName }).click();
    await countDialog.getByLabel("Godown").click();
    await page.getByRole("option", { name: firstGodown }).click();
    await countDialog.getByLabel("Counted quantity").fill("90");
    await countDialog.getByLabel("Date").fill("2026-04-02");
    await countDialog.getByRole("button", { name: "Post count" }).click();
    await expect(countDialog).toBeHidden();
    const stockItemLinks = page
      .getByRole("table")
      .getByRole("link", { name: itemName, exact: true });
    await expect(stockItemLinks).toHaveCount(1);
    await expect(stockItemLinks.first()).toBeVisible();

    await page.getByRole("button", { name: "Transfer" }).click();
    const transferDialog = page.getByRole("dialog", { name: "Transfer stock" });
    await transferDialog.getByLabel("Item").click();
    await page.getByRole("option", { name: itemName }).click();
    await transferDialog.getByLabel("From godown").click();
    await page.getByRole("option", { name: firstGodown }).click();
    await transferDialog.getByLabel("To godown").click();
    await page.getByRole("option", { name: secondGodown }).click();
    await transferDialog.getByLabel("Quantity").fill("20");
    await transferDialog.getByLabel("Date").fill("2026-04-03");
    await transferDialog.getByRole("button", { name: "Transfer" }).click();
    await expect(transferDialog).toBeHidden();
    await expect(page.getByText("Below reorder level (1)")).toBeVisible();
    const splitStockItemLinks = page
      .getByRole("table")
      .getByRole("link", { name: itemName, exact: true });
    await expect(splitStockItemLinks).toHaveCount(2);
    await expect(splitStockItemLinks.first()).toBeVisible();

    const valuation = createStockValuation();
    const levels = await valuation.getLevels(scope, {
      asOf: "2026-04-03",
      splitByGodown: true,
      stockItemIds: [item.id],
    });
    expect(levels).toHaveLength(2);
    expect(
      levels.map((level) => [level.godownName, level.quantity, level.value]),
    ).toEqual(
      expect.arrayContaining([
        [firstGodown, "70.0000", "700.00"],
        [secondGodown, "20.0000", "200.00"],
      ]),
    );
    const godowns = await masters.listGodowns(scope);
    const fromGodown = godowns.find((godown) => godown.name === firstGodown);
    const toGodown = godowns.find((godown) => godown.name === secondGodown);
    if (!fromGodown || !toGodown) {
      throw new Error("The stock test godowns were not found.");
    }
    await expect(
      transferStock(scope, {
        stockItemId: item.id,
        fromGodownId: fromGodown.id,
        toGodownId: toGodown.id,
        quantity: "100",
        date: "2026-04-04",
        itemLabel: itemName,
      }),
    ).rejects.toThrow(
      "Only 70.0000 in that godown and negative stock is blocked.",
    );

    await expect(
      page.getByText(/Stock (value and your books match|matches books)/),
    ).toBeVisible();

    const configRows = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{ negative_stock: string }>(sql`
          SELECT negative_stock FROM stock_config
          WHERE company_id = ${company.companyId}::uuid
        `),
    );
    expect(configRows[0]?.negative_stock).toBe("block");

    const movements = await withTenantTx(
      createSql(),
      company.companyId,
      session.userId,
      (tx) =>
        tx.execute<{
          kind: string;
          direction: string;
          quantity: string;
          value: string;
          occurred_on: string;
        }>(sql`
          SELECT kind, direction, quantity::text, value::text, occurred_on::text
          FROM stock_movement
          WHERE company_id = ${company.companyId}::uuid
            AND stock_item_id = ${item.id}::uuid
          ORDER BY occurred_on, kind, direction
        `),
    );
    expect(movements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "opening",
          direction: "in",
          quantity: "100.0000",
          value: "1000.00",
          occurred_on: "2026-04-01",
        }),
        expect.objectContaining({
          kind: "count",
          direction: "out",
          quantity: "10.0000",
          value: "100.00",
          occurred_on: "2026-04-02",
        }),
        expect.objectContaining({
          kind: "transfer",
          direction: "out",
          quantity: "20.0000",
          value: "200.00",
          occurred_on: "2026-04-03",
        }),
        expect.objectContaining({
          kind: "transfer",
          direction: "in",
          quantity: "20.0000",
          value: "200.00",
          occurred_on: "2026-04-03",
        }),
      ]),
    );

    const reconciliation = await valuation.reconcile(scope, {
      asOf: "2026-04-03",
    });
    expect(reconciliation).toMatchObject({
      stockValue: "900.00",
      ledgerBalance: "900.00",
      difference: "0.00",
      isBalanced: true,
    });

    await page.goto(`${appBaseUrl()}/items`);
    await page.getByRole("button", { name: `Actions for ${itemName}` }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const deleteDialog = page.getByRole("dialog", {
      name: `Delete ${itemName}`,
    });
    await deleteDialog
      .getByRole("button", { name: "Delete", exact: true })
      .click();
    await expect(
      page.getByText(
        "This item is on entries already. Make it inactive instead.",
        { exact: true },
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: itemName, exact: true }),
    ).toBeVisible();

    await page.screenshot({
      path: resolve(
        ensurePhaseThreeFiveEvidenceDirectory(),
        "stock-by-godown-count-transfer.png",
      ),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});

test("DATA-01 regression: stock item opening value handles debit-negative sign convention and displays positive values in UI", async ({
  page,
}) => {
  assertQaDatabase();
  await page.setViewportSize({ width: 1440, height: 900 });
  const session = await signInAs(page.context(), { role: "owner" });
  const company = await createCompany(page.context().request, {
    legalName: `QA Debit Negative Stock ${randomUUID()}`,
  });

  const client = createSql();

  try {
    const jobRow = await withUserTx(client, session.userId, async (tx) => {
      const rows = await tx.execute<{ id: string }>(sql`
        INSERT INTO import_job (
          user_id, company_id, source_type, stage, source_company, tally_meta, expires_at
        )
        VALUES (
          ${session.userId}, ${company.companyId}::uuid, 'tally_bridge', 'receiving',
          'Debit Negative Traders', '{}'::jsonb, NOW() + interval '1 day'
        )
        RETURNING id::text
      `);
      return rows[0]?.id;
    });
    if (!jobRow) throw new Error("Could not create import job fixture");

    const unitXml = `<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export Data</TALLYREQUEST><TYPE>Data</TYPE><ID>List of Units</ID></HEADER><BODY><DATA><TALLYMESSAGE><UNIT NAME="nos" RESERVEDNAME=""><NAME>nos</NAME><ORIGINALNAME>nos</ORIGINALNAME></UNIT></TALLYMESSAGE></DATA></BODY></ENVELOPE>`;
    await withTenantTx(client, company.companyId, session.userId, (tx) =>
      stageTallyXml(tx, {
        jobId: jobRow,
        userId: session.userId,
        companyId: company.companyId,
        entityHint: "unit",
        xml: unitXml,
      }),
    );

    const itemName = `Transformer ${randomUUID().slice(0, 6)}`;
    const itemsXml = `<ENVELOPE>
  <HEADER><VERSION>1</VERSION><TALLYREQUEST>Export Data</TALLYREQUEST><TYPE>Data</TYPE><ID>List of Stock Items</ID></HEADER>
  <BODY>
    <DATA>
      <TALLYMESSAGE>
        <STOCKITEM NAME="${itemName}" RESERVEDNAME="">
          <BASEUNITS>nos</BASEUNITS>
          <OPENINGBALANCE>100.0000 nos</OPENINGBALANCE>
          <OPENINGRATE>378.84/nos</OPENINGRATE>
          <OPENINGVALUE>-37883.93</OPENINGVALUE>
        </STOCKITEM>
        <STOCKITEM NAME="Defective Negative Item" RESERVEDNAME="">
          <BASEUNITS>nos</BASEUNITS>
          <OPENINGBALANCE>-5.0000 nos</OPENINGBALANCE>
          <OPENINGRATE>100.00/nos</OPENINGRATE>
          <OPENINGVALUE>-500.00</OPENINGVALUE>
        </STOCKITEM>
      </TALLYMESSAGE>
    </DATA>
  </BODY>
</ENVELOPE>`;

    await withTenantTx(client, company.companyId, session.userId, (tx) =>
      stageTallyXml(tx, {
        jobId: jobRow,
        userId: session.userId,
        companyId: company.companyId,
        entityHint: "stock_item",
        xml: itemsXml,
      }),
    );

    await withTenantTx(client, company.companyId, session.userId, (tx) =>
      runImport(tx, {
        jobId: jobRow,
        userId: session.userId,
        companyId: company.companyId,
      }),
    );

    // 1. Verify in DB that opening_value is positive absolute value
    const itemRecords = await withTenantTx(
      client,
      company.companyId,
      session.userId,
      async (tx) => {
        return tx.execute<{
          id: string;
          name: string;
          opening_quantity: string;
          opening_value: string;
        }>(sql`
          SELECT id, name, opening_quantity::text, opening_value::text
          FROM stock_item
          WHERE company_id = ${company.companyId}::uuid
        `);
      },
    );
    expect(itemRecords).toHaveLength(1);
    expect(itemRecords[0]?.name).toBe(itemName);
    expect(itemRecords[0]?.opening_value).toBe("37883.93");

    // 2. Open item screen in browser
    await page.goto(`${appBaseUrl()}/items/${itemRecords[0]?.id}`);
    await expect(page.getByRole("heading", { name: itemName })).toBeVisible();

    // Verify In hand and Stock value
    const inHandLocator = page
      .locator("div")
      .filter({ hasText: /^In hand/ })
      .first();
    await expect(inHandLocator).toContainText("100");

    const stockValueLocator = page
      .locator("div")
      .filter({ hasText: /^Stock value/ })
      .first();
    await expect(stockValueLocator).toContainText("37,883.93");
    await expect(stockValueLocator).not.toContainText("-");

    // 3. Open stock summary report in browser
    await page.goto(`${appBaseUrl()}/reports/stock-summary`);
    const itemRow = page.getByRole("row", { name: new RegExp(itemName) });
    await expect(itemRow).toBeVisible();
    await expect(itemRow).toContainText("100.0000");
    await expect(itemRow).toContainText("37,883.93");
    await expect(itemRow).not.toContainText("-37,883.93");

    // 4. Save evidence screenshot
    await page.screenshot({
      path: resolve(
        process.cwd(),
        "../../docs/QA/evidence/closeout/data-01-stock-opening-debit-negative.png",
      ),
      fullPage: true,
    });
  } finally {
    await resetCompany(company.companyId);
  }
});
