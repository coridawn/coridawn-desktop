import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import { createLedger, listAccountMasters } from "../accounts";
import {
  classifyCpcTransactionLine,
  createCostCentre,
  createProfitCentre,
  getProfitCentreUnitEconomics,
  listCostCategories,
  resetCpcSchemaCapsCache,
  runCpcReport,
  updateCpcSettings,
  verifyCpcGlReconciliation,
} from "../cpc";
import { createPartyService } from "../parties";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-ca-edge-${stamp}`;
const period: Period = { key: "custom", from: "2026-12-01", to: "2026-12-31" };
const partyService = createPartyService();

let companyId = "";
let scope: ReportScope;
let primaryCatId = "";
let pcOfficeId = "";
let ccSalesId = "";
let ccAdminId = "";
let stockItemId = "";

let salesLedgerId = "";
let cogsLedgerId = "";
let rentLedgerId = "";
let cashLedgerId = "";
let customerId = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CA Edge Cases Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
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
      code: "OFF-EDGE",
      name: "Office Supplies Edge",
      status: "active",
    })
  ).id;

  ccSalesId = (
    await createCostCentre(scope, {
      code: "SLS-EDGE",
      name: "Delhi Sales Edge",
      type: "selling",
      defaultProfitCentreId: pcOfficeId,
      status: "active",
    })
  ).id;

  ccAdminId = (
    await createCostCentre(scope, {
      code: "ADM-EDGE",
      name: "Admin Office Edge",
      type: "administration",
      status: "active",
    })
  ).id;

  const masters = await listAccountMasters(scope);
  const salesGrp = masters.find((g) => g.reservedKey === "sales_accounts")!;
  const directExpGrp = masters.find(
    (g) => g.reservedKey === "direct_expenses",
  )!;
  const indirectGrp = masters.find(
    (g) => g.reservedKey === "indirect_expenses",
  )!;
  const cashGrp =
    masters.find((g) => g.reservedKey === "cash_in_hand") ??
    masters.find((g) => g.nature === "asset")!;

  salesLedgerId = salesGrp.ledgers[0]!.id;
  cogsLedgerId =
    directExpGrp.ledgers.find((l) => /cost of goods/i.test(l.name))?.id ??
    (
      await createLedger(scope, {
        name: "Cost of goods sold",
        groupId: directExpGrp.id,
      })
    ).id;
  rentLedgerId = (
    await createLedger(scope, {
      name: "Office Rent Edge",
      groupId: indirectGrp.id,
    })
  ).id;
  cashLedgerId = cashGrp.ledgers[0]!.id;

  const cust = await partyService.createParty(scope, "debtor", {
    name: `Edge Customer ${stamp}`,
  });
  customerId = cust.accountId;

  const [si] = (await client`
    INSERT INTO stock_item (company_id, name, sku, base_unit, default_profit_centre_id, is_active)
    VALUES (${companyId}::uuid, 'Edge A4 Paper', 'EDGE-A4', 'Ream', ${pcOfficeId}::uuid, true)
    RETURNING id::text
  `) as { id: string }[];
  stockItemId = si!.id;

  // 1. Sale of 10 units @ ₹300 = ₹3,000 + COGS ₹2,000
  const saleId = await withTenantTx(client, companyId, userId, async (tx) => {
    const v = await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "sales",
      voucherNumber: "ST-EDGE/0001",
      date: "2026-12-03",
      isInvoice: true,
      lines: [
        {
          accountId: customerId,
          debit: "3000.00",
          credit: "0.00",
          isParty: true,
        },
        {
          accountId: salesLedgerId,
          debit: "0.00",
          credit: "3000.00",
          profitCentreId: pcOfficeId,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesId,
              costCentreName: "Delhi Sales Edge",
              amount: "3000.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
      ],
    });
    await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "journal",
      voucherNumber: "JRN-EDGE/0001",
      date: "2026-12-03",
      isInvoice: false,
      lines: [
        {
          accountId: cogsLedgerId,
          debit: "2000.00",
          credit: "0.00",
          profitCentreId: pcOfficeId,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesId,
              costCentreName: "Delhi Sales Edge",
              amount: "2000.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "2000.00" },
      ],
    });
    return v.id;
  });

  await client`
    INSERT INTO voucher_stock_line (
      company_id, voucher_id, stock_item_id, stock_item_name, quantity, billed_quantity, unit_symbol, rate, amount
    ) VALUES (${companyId}::uuid, ${saleId}::uuid, ${stockItemId}::uuid, 'Edge A4 Paper', 10, 10, 'Ream', 300.00, 3000.00)
  `;
  await client`
    INSERT INTO stock_movement (
      company_id, stock_item_id, direction, kind, quantity, rate, value, occurred_on, voucher_id, idempotency_key
    ) VALUES (${companyId}::uuid, ${stockItemId}::uuid, 'out', 'document', 10, 200.00, 2000.00, '2026-12-03', ${saleId}::uuid, ${`edge-s-${stamp}`})
  `;

  // 2. Partial Sales Return (Credit Note): 2 units @ ₹300 = ₹600 + COGS reversal ₹400
  const cnId = await withTenantTx(client, companyId, userId, async (tx) => {
    const v = await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "credit_note",
      voucherNumber: "CN-EDGE/0001",
      date: "2026-12-06",
      isInvoice: true,
      lines: [
        {
          accountId: salesLedgerId,
          debit: "600.00",
          credit: "0.00",
          profitCentreId: pcOfficeId,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesId,
              costCentreName: "Delhi Sales Edge",
              amount: "600.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
        {
          accountId: customerId,
          debit: "0.00",
          credit: "600.00",
          isParty: true,
        },
      ],
    });
    await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "journal",
      voucherNumber: "JRN-EDGE/0002",
      date: "2026-12-06",
      isInvoice: false,
      lines: [
        { accountId: cashLedgerId, debit: "400.00", credit: "0.00" },
        {
          accountId: cogsLedgerId,
          debit: "0.00",
          credit: "400.00",
          profitCentreId: pcOfficeId,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesId,
              costCentreName: "Delhi Sales Edge",
              amount: "400.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
      ],
    });
    return v.id;
  });
  await client`
    INSERT INTO voucher_stock_line (
      company_id, voucher_id, stock_item_id, stock_item_name, quantity, billed_quantity, unit_symbol, rate, amount
    ) VALUES (${companyId}::uuid, ${cnId}::uuid, ${stockItemId}::uuid, 'Edge A4 Paper', 2, 2, 'Ream', 300.00, 600.00)
  `;
  await client`
    INSERT INTO stock_movement (
      company_id, stock_item_id, direction, kind, quantity, rate, value, occurred_on, voucher_id, idempotency_key
    ) VALUES (${companyId}::uuid, ${stockItemId}::uuid, 'in', 'document', 2, 200.00, 400.00, '2026-12-06', ${cnId}::uuid, ${`edge-cn-${stamp}`})
  `;

  // 3. Rent expense ₹5,000 + Rent Refund/Rebate (Credit to Expense Ledger) ₹1,000 -> Net Expense ₹4,000, Revenue ₹0!
  await withTenantTx(client, companyId, userId, async (tx) => {
    await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "payment",
      voucherNumber: "PAY-EDGE/0001",
      date: "2026-12-08",
      isInvoice: false,
      lines: [
        {
          accountId: rentLedgerId,
          debit: "5000.00",
          credit: "0.00",
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccAdminId,
              costCentreName: "Admin Office Edge",
              amount: "5000.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "5000.00" },
      ],
    });

    await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "receipt",
      voucherNumber: "REC-EDGE/0001",
      date: "2026-12-10",
      isInvoice: false,
      lines: [
        { accountId: cashLedgerId, debit: "1000.00", credit: "0.00" },
        {
          accountId: rentLedgerId,
          debit: "0.00",
          credit: "1000.00",
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccAdminId,
              costCentreName: "Admin Office Edge",
              amount: "1000.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
      ],
    });
  });
});

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
  await client.end();
});

describe("CA/CMA Indian Accounting Edge Cases", () => {
  it("handles partial Sales Return (Credit Note) without creating phantom Expense or breaking ASP", async () => {
    const summary = await runCpcReport(scope, "cc-summary", {}, client);
    const salesRow = summary.rows.find((r) => r.id === ccSalesId)!;
    // Net Revenue = 3000 - 600 = 2400; Net COGS = 2000 - 400 = 1600; Net Contribution = +800
    expect(salesRow.cells.revenue?.value).toBe("2400.00");
    expect(salesRow.cells.cogs?.value).toBe("1600.00");
    expect(salesRow.cells.directOpex?.value).toBe("0.00");
    expect(salesRow.cells.rolledNetPnl?.value).toBe("800.00");

    const ue = await getProfitCentreUnitEconomics(
      scope,
      { profitCentreId: pcOfficeId },
      client,
    );
    const item = ue.rows[0]!;
    expect(item.netQtySold).toBe("8.00");
    expect(item.netRevenue).toBe("2400.00");
    expect(item.avgSellingPrice).toBe("300.00");
    expect(item.netCogs).toBe("1600.00");
    expect(item.avgCostPerUnit).toBe("200.00");
    expect(item.grossProfitPerUnit).toBe("100.00");
  });

  it("reduces Expense on Expense Refund/Rebate (Credit to Expense Ledger) instead of creating phantom Revenue", async () => {
    const summary = await runCpcReport(scope, "cc-summary", {}, client);
    const adminRow = summary.rows.find((r) => r.id === ccAdminId)!;
    expect(adminRow.cells.revenue?.value).toBe("0.00");
    expect(adminRow.cells.expense?.value).toBe("4000.00");
    expect(adminRow.cells.rolledNetCost?.value).toBe("4000.00");
    expect(adminRow.cells.rolledNetPnl?.value).toBe("-4000.00");

    const recon = await verifyCpcGlReconciliation(scope, {}, client);
    expect(recon.reconciled).toBe(true);
    expect(recon.glIncome).toBe("2400.00");
    expect(recon.glExpense).toBe("5600.00"); // 1600 COGS + 4000 Rent
    expect(recon.glNetProfit).toBe("-3200.00");
  });

  it("classifies Credit-to-Expense and Schema-Compat reset cleanly", async () => {
    const res = classifyCpcTransactionLine({
      voucherId: "v1",
      voucherType: "receipt",
      voucherSubtype: null,
      referenceId: null,
      lineId: "l1",
      accountGroupId: "g1",
      reservedKey: "indirect_expenses",
      nature: "expense",
      debitPaise: 0,
      creditPaise: 100000,
    });
    expect(res.revenuePaise).toBe(0);
    expect(res.netExpensePaise).toBe(-100000);
    expect(res.isExcludedFromPnl).toBe(false);

    resetCpcSchemaCapsCache();
    const rep = await runCpcReport(
      scope,
      "pc-comparison",
      { comparisonMode: "qoq" },
      client,
    );
    expect(rep.reportId).toBe("pc-comparison");
    expect(rep.rows.length).toBeGreaterThan(0);
  });
});
