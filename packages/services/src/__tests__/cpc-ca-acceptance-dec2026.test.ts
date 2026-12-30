import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import { createLedger, listAccountMasters } from "../accounts";
import {
  createCostCentre,
  createProfitCentre,
  getMatrixCellDrilldownVouchers,
  getProfitCentreUnitEconomics,
  listCostCategories,
  runCpcReport,
  updateCpcSettings,
  verifyCpcGlReconciliation,
} from "../cpc";
import { createPartyService } from "../parties";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-ca-dec2026-${stamp}`;
const period: Period = { key: "custom", from: "2026-12-01", to: "2026-12-14" };
const partyService = createPartyService();

let companyId = "";
let scope: ReportScope;
let primaryCatId = "";
let pcOfficeId = "";
let ccCompanyOpsId = "";
let ccSalesMktId = "";
let ccPaharganjSalesId = "";
let ccProcurementId = "";
let godownId = "";
let stockItemId = "";
let grnId = "";

let salesLedgerId = "";
let purchaseLedgerId = "";
let cogsLedgerId = "";
let inventoryLedgerId = "";
let customerId = "";
let supplierId = "";

let purVoucherNo = "";
let jrn31VoucherNo = "";
let stVoucherNo = "";
let jrn32VoucherNo = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CA Signoff Dec2026 Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = c!.id;
  scope = { companyId, userId, period };

  await client`
    INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
    VALUES (${companyId}::uuid, ${userId}, 'owner', true, NOW(), NOW())
  `;

  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });

  await updateCpcSettings(scope, {
    costProfitCentresEnabled: true,
    trackCostCentres: true,
    trackProfitCentres: true,
    trackCostCategories: true,
    allowMultiCentreSplits: true,
    cpcApplyFromDate: "2026-04-01",
  });

  const cats = await listCostCategories(scope);
  primaryCatId = cats.find((x) => x.isPrimary)!.id;

  pcOfficeId = (
    await createProfitCentre(scope, {
      code: "OFF-FAC",
      name: "Office & Facility Supplies",
      status: "active",
    })
  ).id;

  ccCompanyOpsId = (
    await createCostCentre(scope, {
      code: "OPS",
      name: "Company Operations",
      type: "administration",
      status: "active",
    })
  ).id;

  ccSalesMktId = (
    await createCostCentre(scope, {
      parentId: ccCompanyOpsId,
      code: "SLS-MKT",
      name: "Sales & Marketing",
      type: "selling",
      status: "active",
    })
  ).id;

  ccPaharganjSalesId = (
    await createCostCentre(scope, {
      parentId: ccSalesMktId,
      code: "PHG-SLS",
      name: "Paharganj Sales Team",
      type: "selling",
      defaultProfitCentreId: pcOfficeId,
      status: "active",
    })
  ).id;

  ccProcurementId = (
    await createCostCentre(scope, {
      parentId: ccCompanyOpsId,
      code: "PROC",
      name: "Procurement & Vendor Management",
      type: "administration",
      status: "active",
    })
  ).id;

  const masters = await listAccountMasters(scope);
  const salesGrp = masters.find((g) => g.reservedKey === "sales_accounts")!;
  const purchGrp = masters.find((g) => g.reservedKey === "purchase_accounts")!;
  const directExpGrp = masters.find(
    (g) => g.reservedKey === "direct_expenses",
  )!;
  const invGrp =
    masters.find((g) => g.reservedKey === "stock_in_hand") ??
    masters.find((g) => g.nature === "asset")!;

  salesLedgerId = salesGrp.ledgers[0]!.id;
  purchaseLedgerId = purchGrp.ledgers[0]!.id;
  cogsLedgerId =
    directExpGrp.ledgers.find((l) => /cost of goods/i.test(l.name))?.id ??
    (
      await createLedger(scope, {
        name: "Cost of goods sold",
        groupId: directExpGrp.id,
      })
    ).id;
  inventoryLedgerId =
    invGrp.ledgers[0]?.id ??
    (
      await createLedger(scope, {
        name: "Inventory Asset",
        groupId: invGrp.id,
      })
    ).id;

  const cust = await partyService.createParty(scope, "debtor", {
    name: `Aarohan Enterprise ${stamp}`,
  });
  customerId = cust.accountId;
  const sup = await partyService.createParty(scope, "creditor", {
    name: `Mill Paper Suppliers ${stamp}`,
  });
  supplierId = sup.accountId;

  const [gd] = (await client`
    INSERT INTO godown (company_id, name, code, is_active)
    VALUES (${companyId}::uuid, 'Paharganj Warehouse', 'PHG-WH', true)
    RETURNING id::text
  `) as { id: string }[];
  godownId = gd!.id;

  const [si] = (await client`
    INSERT INTO stock_item (company_id, name, sku, base_unit, default_profit_centre_id, default_godown_id, is_active)
    VALUES (${companyId}::uuid, 'A4 Copier Paper 75 GSM 500 Sheets', 'A4-75GSM', 'Ream', ${pcOfficeId}::uuid, ${godownId}::uuid, true)
    RETURNING id::text
  `) as { id: string }[];
  stockItemId = si!.id;

  const [grn] = (await client`
    INSERT INTO goods_receipt_note (
      company_id, grn_number, grn_date, supplier_account_id, supplier_name, godown_id, created_by
    ) VALUES (
      ${companyId}::uuid, 'GRN/26-27/0001', '2026-12-01', ${supplierId}::uuid, 'Mill Paper Suppliers', ${godownId}::uuid, ${userId}
    )
    RETURNING id::text
  `) as { id: string }[];
  grnId = grn!.id;

  // 1. PUR/26-27/0001: Purchase Account Dr ₹22,500 (100 reams @ ₹225) tagged to Procurement & Vendor Management
  const purVoucherId = await withTenantTx(
    client,
    companyId,
    userId,
    async (tx) => {
      const v = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "purchase",
        voucherNumber: "PUR/26-27/0001",
        date: "2026-12-01",
        isInvoice: true,
        partyName: "Mill Paper Suppliers",
        lines: [
          {
            accountId: purchaseLedgerId,
            debit: "22500.00",
            credit: "0.00",
            profitCentreId: pcOfficeId,
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccProcurementId,
                costCentreName: "Procurement & Vendor Management",
                amount: "22500.00",
                sharePercent: "100.0000",
                shareBasis: "amount",
                source: "user",
              },
            ],
          },
          {
            accountId: supplierId,
            debit: "0.00",
            credit: "22500.00",
            isParty: true,
          },
        ],
      });
      purVoucherNo = v.voucherNumber;
      return v.id;
    },
  );

  await client`
    UPDATE voucher SET grn_id = ${grnId}::uuid WHERE id = ${purVoucherId}::uuid
  `;
  await client`
    INSERT INTO voucher_stock_line (
      company_id, voucher_id, stock_item_id, stock_item_name, godown_id, godown_name,
      quantity, billed_quantity, unit_symbol, rate, amount
    ) VALUES (
      ${companyId}::uuid, ${purVoucherId}::uuid, ${stockItemId}::uuid, 'A4 Copier Paper 75 GSM 500 Sheets',
      ${godownId}::uuid, 'Paharganj Warehouse', 100, 100, 'Ream', 225.00, 22500.00
    )
  `;
  await client`
    INSERT INTO stock_movement (
      company_id, stock_item_id, godown_id, direction, kind, quantity, rate, value,
      occurred_on, voucher_id, grn_id, idempotency_key
    ) VALUES (
      ${companyId}::uuid, ${stockItemId}::uuid, ${godownId}::uuid, 'in', 'document', 100, 225.00, 22500.00,
      '2026-12-01', ${purVoucherId}::uuid, ${grnId}::uuid, ${`pur-mov-${stamp}`}
    )
  `;

  // 2. JRN/26-27/0031: Perpetual inventory capitalization (Inventory Dr ₹22,500 / Purchase Account Cr ₹22,500)
  const jrnReclassId = await withTenantTx(
    client,
    companyId,
    userId,
    async (tx) => {
      const v = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "journal",
        voucherNumber: "JRN/26-27/0031",
        date: "2026-12-01",
        isInvoice: false,
        lines: [
          {
            accountId: inventoryLedgerId,
            debit: "22500.00",
            credit: "0.00",
            profitCentreId: pcOfficeId,
          },
          {
            accountId: purchaseLedgerId,
            debit: "0.00",
            credit: "22500.00",
            profitCentreId: pcOfficeId,
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccProcurementId,
                costCentreName: "Procurement & Vendor Management",
                amount: "22500.00",
                sharePercent: "100.0000",
                shareBasis: "amount",
                source: "user",
              },
            ],
          },
        ],
      });
      jrn31VoucherNo = v.voucherNumber;
      return v.id;
    },
  );
  await client`
    UPDATE voucher
    SET voucher_subtype = 'stock_perpetual_journal',
        reference_id = ${purVoucherId}::uuid,
        grn_id = ${grnId}::uuid
    WHERE id = ${jrnReclassId}::uuid
  `;

  // 3. ST/26-27/0001: Sales Account Cr ₹11,400 (40 reams @ ₹285) -> Paharganj Sales Team, Office & Facility Supplies
  const stVoucherId = await withTenantTx(
    client,
    companyId,
    userId,
    async (tx) => {
      const v = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "sales",
        voucherNumber: "ST/26-27/0001",
        date: "2026-12-05",
        isInvoice: true,
        partyName: "Aarohan Enterprise",
        lines: [
          {
            accountId: customerId,
            debit: "11400.00",
            credit: "0.00",
            isParty: true,
          },
          {
            accountId: salesLedgerId,
            debit: "0.00",
            credit: "11400.00",
            profitCentreId: pcOfficeId,
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccPaharganjSalesId,
                costCentreName: "Paharganj Sales Team",
                amount: "11400.00",
                sharePercent: "100.0000",
                shareBasis: "amount",
                source: "user",
              },
            ],
          },
        ],
      });
      stVoucherNo = v.voucherNumber;
      return v.id;
    },
  );
  await client`
    INSERT INTO voucher_stock_line (
      company_id, voucher_id, stock_item_id, stock_item_name, godown_id, godown_name,
      quantity, billed_quantity, unit_symbol, rate, amount
    ) VALUES (
      ${companyId}::uuid, ${stVoucherId}::uuid, ${stockItemId}::uuid, 'A4 Copier Paper 75 GSM 500 Sheets',
      ${godownId}::uuid, 'Paharganj Warehouse', 40, 40, 'Ream', 285.00, 11400.00
    )
  `;
  await client`
    INSERT INTO stock_movement (
      company_id, stock_item_id, godown_id, direction, kind, quantity, rate, value,
      occurred_on, voucher_id, idempotency_key
    ) VALUES (
      ${companyId}::uuid, ${stockItemId}::uuid, ${godownId}::uuid, 'out', 'document', 40, 225.00, 9000.00,
      '2026-12-05', ${stVoucherId}::uuid, ${`st-mov-${stamp}`}
    )
  `;

  // 4. JRN/26-27/0032: COGS Dr ₹9,000 / Inventory Cr ₹9,000 -> Paharganj Sales Team, Office & Facility Supplies
  const cogsJrnId = await withTenantTx(
    client,
    companyId,
    userId,
    async (tx) => {
      const v = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "journal",
        voucherNumber: "JRN/26-27/0032",
        date: "2026-12-05",
        isInvoice: false,
        lines: [
          {
            accountId: cogsLedgerId,
            debit: "9000.00",
            credit: "0.00",
            profitCentreId: pcOfficeId,
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccPaharganjSalesId,
                costCentreName: "Paharganj Sales Team",
                amount: "9000.00",
                sharePercent: "100.0000",
                shareBasis: "amount",
                source: "user",
              },
            ],
          },
          {
            accountId: inventoryLedgerId,
            debit: "0.00",
            credit: "9000.00",
            profitCentreId: pcOfficeId,
          },
        ],
      });
      jrn32VoucherNo = v.voucherNumber;
      return v.id;
    },
  );
  await client`
    UPDATE voucher
    SET voucher_subtype = 'stock_perpetual_journal',
        reference_id = ${stVoucherId}::uuid
    WHERE id = ${cogsJrnId}::uuid
  `;
});

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
  await client.end();
});

describe("CA/CMA 14 Dec 2026 Acceptance Suite", () => {
  it("excludes perpetual inventory reclassification from CC Summary & prevents parent roll-up inflation", async () => {
    const summary = await runCpcReport(scope, "cc-summary", {}, client);

    const procRow = summary.rows.find((r) => r.id === ccProcurementId)!;
    const salesRow = summary.rows.find((r) => r.id === ccPaharganjSalesId)!;
    const salesMktRow = summary.rows.find((r) => r.id === ccSalesMktId)!;
    const opsRow = summary.rows.find((r) => r.id === ccCompanyOpsId)!;

    expect(procRow.nodeType).toBe("POSTING_CENTRE");
    expect(procRow.cells.revenue?.value).toBe("0.00");
    expect(procRow.cells.expense?.value).toBe("0.00");
    expect(procRow.cells.rolledNetPnl?.value).toBe("0.00");

    expect(salesRow.nodeType).toBe("POSTING_CENTRE");
    expect(salesRow.cells.revenue?.value).toBe("11400.00");
    expect(salesRow.cells.cogs?.value).toBe("9000.00");
    expect(salesRow.cells.rolledNetPnl?.value).toBe("2400.00");

    // Parent roll-ups must NEVER inflate to ₹31,500 / ₹33,900
    expect(salesMktRow.nodeType).toBe("GROUP_ROLLUP");
    expect(salesMktRow.cells.revenue?.value).toBe("11400.00");
    expect(salesMktRow.cells.cogs?.value).toBe("9000.00");
    expect(salesMktRow.cells.rolledNetPnl?.value).toBe("2400.00");

    expect(opsRow.nodeType).toBe("GROUP_ROLLUP");
    expect(opsRow.cells.revenue?.value).toBe("11400.00");
    expect(opsRow.cells.cogs?.value).toBe("9000.00");
    expect(opsRow.cells.rolledNetPnl?.value).toBe("2400.00");

    // Company Total footer must be non-duplicated
    expect(summary.footer?.revenue?.value).toBe("11400.00");
    expect(summary.footer?.cogs?.value).toBe("9000.00");
    expect(summary.footer?.rolledNetPnl?.value).toBe("2400.00");
  });

  it("renders Management View (positive Revenue/COGS/GP) and Ledger Dr/Cr mode on CC Breakup", async () => {
    const mgmt = await runCpcReport(
      scope,
      "cc-breakup",
      { breakupPresentation: "management" },
      client,
    );
    const salesRow = mgmt.rows.find((r) =>
      (r.cells.accountGroup?.text ?? "").toLowerCase().includes("sales"),
    )!;
    const gpRow = mgmt.rows.find((r) => r.id === "__gross_profit__")!;
    expect(salesRow.cells.total?.value).toBe("11400.00");
    expect(gpRow.cells.total?.value).toBe("2400.00");
    expect(gpRow.cells.accountGroup?.text).toContain("21.05%");

    const ledger = await runCpcReport(
      scope,
      "cc-breakup",
      { breakupPresentation: "ledger" },
      client,
    );
    const salesLedgerRow = ledger.rows.find((r) =>
      (r.cells.accountGroup?.text ?? "").toLowerCase().includes("sales"),
    )!;
    expect(salesLedgerRow.cells.total?.text).toContain("Cr");
  });

  it("computes 6-measure CC x PC Matrix and cell drilldown accurately", async () => {
    const matrix = await runCpcReport(scope, "pc-cc-cross", {}, client);
    const salesCcRow = matrix.rows.find((r) => r.id === ccPaharganjSalesId)!;
    const cell = salesCcRow.cells[pcOfficeId]!;
    expect(cell.measures?.revenue).toBe("11400.00");
    expect(cell.measures?.cogs).toBe("9000.00");
    expect(cell.measures?.grossProfit).toBe("2400.00");
    expect(cell.measures?.grossMarginPct).toBe("21.05%");
    expect(cell.measures?.directExpenses).toBe("0.00");
    expect(cell.measures?.allocatedOverheads).toBe("0.00");
    expect(cell.measures?.netProfit).toBe("2400.00");

    const drill = await getMatrixCellDrilldownVouchers(
      scope,
      { costCentreId: ccPaharganjSalesId, profitCentreId: pcOfficeId },
      client,
    );
    expect(drill.length).toBe(2);
    expect(drill.map((d) => d.voucherNumber).sort()).toEqual(
      [jrn32VoucherNo, stVoucherNo].sort(),
    );
  });

  it("computes Profit Centre Unit Economics (ASP ₹285, Avg Cost ₹225, GP/Unit ₹60, Closing Stock 60 @ ₹13,500)", async () => {
    const ue = await getProfitCentreUnitEconomics(
      scope,
      { profitCentreId: pcOfficeId },
      client,
    );
    expect(ue.rows.length).toBe(1);
    const item = ue.rows[0]!;
    expect(item.netQtySold).toBe("40.00");
    expect(item.netRevenue).toBe("11400.00");
    expect(item.avgSellingPrice).toBe("285.00");
    expect(item.netCogs).toBe("9000.00");
    expect(item.avgCostPerUnit).toBe("225.00");
    expect(item.grossProfit).toBe("2400.00");
    expect(item.grossProfitPerUnit).toBe("60.00");
    expect(item.grossMarginPct).toBe("21.05%");
    expect(item.closingStockQty).toBe("60.00");
    expect(item.closingStockValue).toBe("13500.00");
  });

  it("enriches Voucher Register with source ref, GRN, SKU, warehouse, classification & P&L impact status", async () => {
    const reg = await runCpcReport(
      scope,
      "cc-voucher-register",
      { registerFilter: "all" },
      client,
    );
    const byNum = new Map(
      reg.rows.map((r) => [r.cells.voucherNumber?.text ?? "", r]),
    );
    const pur = byNum.get(purVoucherNo)!;
    const jrn31 = byNum.get(jrn31VoucherNo)!;
    const st = byNum.get(stVoucherNo)!;
    const jrn32 = byNum.get(jrn32VoucherNo)!;

    expect(pur.cells.grnRef?.text).toBe("GRN/26-27/0001");
    expect(pur.cells.stockItem?.text).toContain("A4 Copier Paper");
    expect(pur.cells.warehouse?.text).toBe("Paharganj Warehouse");
    expect(pur.cells.pnlImpactIndicator?.value).toBe(
      "EXCLUDED_INVENTORY_RECLASS",
    );

    expect(jrn31.cells.sourceVoucherRef?.text).toBe(purVoucherNo);
    expect(jrn31.cells.pnlImpactIndicator?.value).toBe(
      "EXCLUDED_INVENTORY_RECLASS",
    );

    expect(st.cells.pnlImpactIndicator?.value).toBe("INCLUDED_PNL");
    expect(jrn32.cells.sourceVoucherRef?.text).toBe(stVoucherNo);
    expect(jrn32.cells.pnlImpactIndicator?.value).toBe("INCLUDED_PNL");
  });

  it("produces 3-section GL Reconciliation with ₹0.00 variance and explicit Excluded Schedule", async () => {
    const recon = await verifyCpcGlReconciliation(scope, {}, client);
    expect(recon.reconciled).toBe(true);
    expect(recon.glIncome).toBe("11400.00");
    expect(recon.glExpense).toBe("9000.00");
    expect(recon.glNetProfit).toBe("2400.00");
    expect(recon.variance).toBe("0.00");

    for (const row of recon.accountGroupRows ?? []) {
      expect(row.variancePaise).toBe(0);
    }

    const invReclass = (recon.excludedSchedule ?? []).find(
      (e) => e.category === "INVENTORY_RECLASSIFICATION",
    );
    expect(invReclass).toBeDefined();
    expect(invReclass!.grossDebit).toBe("22500.00");
    expect(invReclass!.grossCredit).toBe("22500.00");
    expect(invReclass!.netMovement).toBe("0.00");
  });
});
