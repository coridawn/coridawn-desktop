import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { IsoDate, Period, ReportScope } from "@coridawn/contracts";
import { D } from "@coridawn/contracts/money";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { reverseVoucher } from "@coridawn/kernel";
import { createLedger, listAccountMasters } from "../accounts";
import {
  computeWeightedSettlementAnalysisRatios,
  createCostCategory,
  createCostCentre,
  createInternalOrder,
  createProfitCentre,
  getCostCentreSummaryReport,
  getInvoiceProfitCentreRatios,
  getProfitCentrePnlReport,
  updateAccountGroupAnalysisModes,
  updateCpcSettings,
} from "../cpc";
import { createPartyService } from "../parties";
import { createStockMasters } from "../stock";
import { recordStockMovementInTx } from "../stock/postings";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS } from "../transactions/flows";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-granularity-user-${stamp}`;
const period: Period = {
  key: "custom",
  from: "2026-12-01" as IsoDate,
  to: "2026-12-31" as IsoDate,
};

const txService = createTransactionService();
const partyService = createPartyService();
const stockMasters = createStockMasters();

const flowSale = ENTRY_FLOWS.find((f) => f.id === "sale")!;
const flowPurchase = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
const flowAdjustment = ENTRY_FLOWS.find((f) => f.id === "adjustment")!;

let companyId = "";
let scope: ReportScope;
let primaryCatId = "";
let ccSalesAId = "";
let ccSalesBId = "";
let ccAdminId = "";
let pcOfficeId = "";
let pcIndustrialId = "";
let ioExpoId = "";
let whPaharganjId = "";
let whOkhlaId = "";
let customerId = "";
let vendorId = "";
let salesLedgerId = "";
let purchaseLedgerId = "";
let repairExpenseLedgerId = "";
let bankLedgerId = "";
let paperItemId = "";
let coolantItemId = "";
let taxRate18Id: string | null = null;

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (
      legal_name, owner_user_id, books_begin_date, state_code, gstin, is_demo,
      multi_godown_enabled, created_at, updated_at
    )
    VALUES (
      ${`CPC Line Granularity Co ${stamp}`}, ${userId}, '2026-04-01', '07', '07SYNTH0000A1Z5', true,
      true, NOW(), NOW()
    )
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

  const cats = await withTenantTx(client, companyId, userId, (tx) =>
    tx.execute<{ id: string; is_primary: boolean }>(sql`
      SELECT id::text, is_primary FROM cost_category WHERE company_id = ${companyId}::uuid
    `),
  );
  primaryCatId =
    cats.find((cat) => cat.is_primary)?.id ??
    (
      await createCostCategory(scope, {
        code: "PRIMARY",
        name: "Primary",
      })
    ).id;

  ccSalesAId = (
    await createCostCentre(scope, {
      code: "PHG-SLS",
      name: "Paharganj Sales Team",
      type: "selling",
      categoryId: primaryCatId,
    })
  ).id;

  ccSalesBId = (
    await createCostCentre(scope, {
      code: "OKH-SLS",
      name: "Okhla Sales Team",
      type: "selling",
      categoryId: primaryCatId,
    })
  ).id;

  ccAdminId = (
    await createCostCentre(scope, {
      code: "ADM-FAC",
      name: "Admin & Facility Maintenance",
      type: "administration",
      categoryId: primaryCatId,
    })
  ).id;

  pcOfficeId = (
    await createProfitCentre(scope, {
      code: "OFF-SUP",
      name: "Office & Facility Supplies",
    })
  ).id;

  pcIndustrialId = (
    await createProfitCentre(scope, {
      code: "IND-CON",
      name: "Industrial Consumables",
    })
  ).id;

  ioExpoId = (
    await createInternalOrder(scope, {
      code: "IO-MAINT-26",
      name: "Plant Refit & Upkeep",
      orderType: "overhaul",
      settlementRules: [
        {
          receiverType: "profit_centre",
          receiverId: pcIndustrialId,
          percent: "100",
        },
      ],
    })
  ).id;

  const groups = await listAccountMasters(scope);
  const salesGrp = groups.find(
    (g) => g.reservedKey === "sales_accounts" && g.ledgers.length > 0,
  )!;
  const purGrp = groups.find(
    (g) => g.reservedKey === "purchase_accounts" && g.ledgers.length > 0,
  )!;
  const indExpGrp = groups.find((g) => g.reservedKey === "indirect_expenses")!;
  const bankGrp =
    groups.find(
      (g) => g.reservedKey === "bank_accounts" && g.ledgers.length > 0,
    ) ??
    groups.find(
      (g) => g.reservedKey === "cash_in_hand" && g.ledgers.length > 0,
    )!;

  salesLedgerId = salesGrp.ledgers[0]!.id;
  purchaseLedgerId = purGrp.ledgers[0]!.id;
  bankLedgerId = bankGrp.ledgers[0]!.id;
  repairExpenseLedgerId = (
    await createLedger(scope, {
      name: "Equipment Repair & Maintenance",
      groupId: indExpGrp.id,
    })
  ).id;

  await client`
    UPDATE account_group
    SET cc_applicability = 'not_applicable', pc_applicability = 'required'
    WHERE id = ${purGrp.id}::uuid AND company_id = ${companyId}::uuid
  `;
  await client`
    UPDATE account_group
    SET cc_applicability = 'required', pc_applicability = 'optional'
    WHERE id = ${indExpGrp.id}::uuid AND company_id = ${companyId}::uuid
  `;
  await updateAccountGroupAnalysisModes(scope, [
    {
      groupId: salesGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "required",
    },
  ]);

  const godowns = await stockMasters.listGodowns(scope);
  whPaharganjId = godowns[0]!.id;
  whOkhlaId = (
    await stockMasters.createGodown(scope, {
      name: "Okhla Warehouse",
      code: "OKH-WH",
      allowDirectStock: true,
    })
  ).id;

  const cust = await partyService.createParty(scope, "debtor", {
    name: "Bajaj Corporate Procurement",
    stateCode: "07",
    creditPeriodDays: 15,
  });
  customerId = cust.accountId;

  const sup = await partyService.createParty(scope, "creditor", {
    name: "Shakti Mill & Engineering Services",
    stateCode: "07",
    pan: "SYNTH0000A",
    creditPeriodDays: 30,
  });
  vendorId = sup.accountId;

  const taxRows = (await client`
    SELECT id::text, rate::text FROM tax_rate WHERE company_id = ${companyId}::uuid AND rate = 18 LIMIT 1
  `) as Array<{ id: string; rate: string }>;
  taxRate18Id = taxRows[0]?.id ?? null;

  const units = await stockMasters.listUnits(scope);
  const unitId = units[0]?.id ?? null;

  paperItemId = (
    await stockMasters.createItem(scope, {
      name: "A4 Copier Paper 75 GSM",
      unitId,
      itemType: "stock",
      incomeAccountId: salesLedgerId,
      expenseAccountId: purchaseLedgerId,
      defaultProfitCentreId: pcOfficeId,
      gstRate: "0",
    })
  ).id;

  coolantItemId = (
    await stockMasters.createItem(scope, {
      name: "Industrial Coolant 20L Drum",
      unitId,
      itemType: "stock",
      incomeAccountId: salesLedgerId,
      expenseAccountId: purchaseLedgerId,
      defaultProfitCentreId: pcIndustrialId,
      gstRate: "0",
    })
  ).id;

  // Seed opening inventory in two distinct warehouses
  await withTenantTx(client, companyId, userId, async (tx) => {
    await recordStockMovementInTx(
      tx,
      scope,
      {
        companyId,
        stockItemId: paperItemId,
        godownId: whPaharganjId,
        voucherId: null,
        voucherLineId: null,
        direction: "in",
        quantity: "50.0000",
        rate: "180.00",
        amount: "9000.00",
        date: "2026-12-01",
        kind: "opening",
        idempotencyKey: `opening-${companyId}-${paperItemId}`,
      },
      {
        inflowContraAccountId: purchaseLedgerId,
        itemLabel: "A4 Copier Paper 75 GSM",
      },
    );
    await recordStockMovementInTx(
      tx,
      scope,
      {
        companyId,
        stockItemId: coolantItemId,
        godownId: whOkhlaId,
        voucherId: null,
        voucherLineId: null,
        direction: "in",
        quantity: "20.0000",
        rate: "400.00",
        amount: "8000.00",
        date: "2026-12-01",
        kind: "opening",
        idempotencyKey: `opening-${companyId}-${coolantItemId}`,
      },
      {
        inflowContraAccountId: purchaseLedgerId,
        itemLabel: "Industrial Coolant 20L Drum",
      },
    );
  });
});

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM period_lock WHERE company_id = ${companyId}::uuid`;
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
  await client.end();
});

describe("Phase 4 — Line-Item Granularity Golden Suite", () => {
  let mixedSaleVoucherId = "";

  it("posts mixed Sales Invoice with distinct PCs, 60/40 vs 100% CC splits, distinct godowns, and generates 2-line COGS with exact line inheritance", async () => {
    const sale = await txService.postFlow(scope, {
      flow: flowSale,
      partyAccountId: customerId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-12-05",
      reference: "",
      narration: "Mixed multi-vertical sales invoice",
      dueDate: "2026-12-20",
      creditPeriodDays: 15,
      defaultProfitCentreId: null,
      defaultCostCentreId: null,
      items: [
        {
          key: "s-line-1",
          accountId: salesLedgerId,
          description: "A4 Copier Paper 75 GSM",
          quantity: "10",
          rate: "300.00",
          discount: "0.00",
          stockItemId: paperItemId,
          taxRateId: null,
          profitCentreId: pcOfficeId,
          profitCentreSource: "user",
          godownId: whPaharganjId,
          godownOverridden: true,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesAId,
              costCentreName: "Paharganj Sales Team",
              amount: "1800.00",
              percent: "60",
              shareBasis: "percent",
              source: "user",
            },
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesBId,
              costCentreName: "Okhla Sales Team",
              amount: "1200.00",
              percent: "40",
              shareBasis: "percent",
              source: "user",
            },
          ],
        },
        {
          key: "s-line-2",
          accountId: salesLedgerId,
          description: "Industrial Coolant 20L Drum",
          quantity: "5",
          rate: "600.00",
          discount: "0.00",
          stockItemId: coolantItemId,
          taxRateId: null,
          profitCentreId: pcIndustrialId,
          profitCentreSource: "user",
          godownId: whOkhlaId,
          godownOverridden: true,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesBId,
              costCentreName: "Okhla Sales Team",
              amount: "3000.00",
              percent: "100",
              shareBasis: "percent",
              source: "user",
            },
          ],
        },
      ],
      journal: [],
      amount: "6000.00",
      allocations: [],
      stock: [
        {
          stockItemId: paperItemId,
          stockItemName: "A4 Copier Paper 75 GSM",
          godownId: whPaharganjId,
          godownName: "Main Warehouse",
          quantity: "10.0000",
          unitSymbol: "Nos",
          rate: "300.00",
          amount: "3000.00",
          direction: "out",
          accountId: salesLedgerId,
          profitCentreId: pcOfficeId,
          costCentreId: ccSalesAId,
          godownOverridden: true,
        },
        {
          stockItemId: coolantItemId,
          stockItemName: "Industrial Coolant 20L Drum",
          godownId: whOkhlaId,
          godownName: "Okhla Warehouse",
          quantity: "5.0000",
          unitSymbol: "Nos",
          rate: "600.00",
          amount: "3000.00",
          direction: "out",
          accountId: salesLedgerId,
          profitCentreId: pcIndustrialId,
          costCentreId: ccSalesBId,
          godownOverridden: true,
        },
      ],
    });
    mixedSaleVoucherId = sale.voucherId;

    // 1. Verify voucher_line preserved per-line PC & godownId (no header flattening)
    const saleLines = (await client`
      SELECT id::text, credit::text, profit_centre_id::text, godown_id::text
      FROM voucher_line
      WHERE voucher_id = ${sale.voucherId}::uuid
        AND is_party = false
      ORDER BY id
    `) as Array<{
      id: string;
      credit: string;
      profit_centre_id: string | null;
      godown_id: string | null;
    }>;
    expect(saleLines).toHaveLength(2);
    const officeLine = saleLines.find((l) => l.profit_centre_id === pcOfficeId);
    const indLine = saleLines.find(
      (l) => l.profit_centre_id === pcIndustrialId,
    );
    expect(officeLine).toBeDefined();
    expect(officeLine?.godown_id).toBe(whPaharganjId);
    expect(indLine).toBeDefined();
    expect(indLine?.godown_id).toBe(whOkhlaId);

    // 2. Verify COGS voucher split across BOTH PCs & exact proportional CC splits (1080/720 on Office COGS, 2000 on Industrial COGS)
    const cogsAllocs = (await client`
      SELECT v.id::text AS voucher_id, vl.profit_centre_id::text, cca.cost_centre_id::text, cca.amount_paise::int AS amount_paise
      FROM voucher v
      JOIN voucher_line vl ON vl.voucher_id = v.id
      JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id
      WHERE v.company_id = ${companyId}::uuid
        AND v.source_voucher_id = ${sale.voucherId}::uuid
        AND v.voucher_type = 'journal'
        AND cca.superseded_by IS NULL
      ORDER BY cca.amount_paise DESC
    `) as Array<{
      voucher_id: string;
      profit_centre_id: string | null;
      cost_centre_id: string;
      amount_paise: number;
    }>;
    expect(cogsAllocs).toHaveLength(3);
    const indCogs = cogsAllocs.find(
      (a) =>
        a.profit_centre_id === pcIndustrialId &&
        a.cost_centre_id === ccSalesBId,
    );
    const offCogsA = cogsAllocs.find(
      (a) =>
        a.profit_centre_id === pcOfficeId && a.cost_centre_id === ccSalesAId,
    );
    const offCogsB = cogsAllocs.find(
      (a) =>
        a.profit_centre_id === pcOfficeId && a.cost_centre_id === ccSalesBId,
    );
    expect(indCogs?.amount_paise).toBe(200000); // 5 * 400 = ₹2,000.00
    expect(offCogsA?.amount_paise).toBe(108000); // 60% of 10 * 180 = ₹1,080.00
    expect(offCogsB?.amount_paise).toBe(72000); // 40% of 10 * 180 = ₹720.00

    // 3. Verify stock movements deducted from exact distinct warehouses
    const movements = (await client`
      SELECT stock_item_id::text, godown_id::text, quantity::text
      FROM stock_movement
      WHERE voucher_id = ${sale.voucherId}::uuid AND direction = 'out'
    `) as Array<{ stock_item_id: string; godown_id: string; quantity: string }>;
    expect(movements).toHaveLength(2);
    expect(
      movements.find((m) => m.stock_item_id === paperItemId)?.godown_id,
    ).toBe(whPaharganjId);
    expect(
      movements.find((m) => m.stock_item_id === coolantItemId)?.godown_id,
    ).toBe(whOkhlaId);

    // 4. Verify Profit Centre split ratios match 50/50 (300000 : 300000)
    const ratios = await getInvoiceProfitCentreRatios(
      scope,
      mixedSaleVoucherId,
    );
    expect(
      ratios.find((r) => r.profitCentreId === pcOfficeId)?.weightPaise,
    ).toBe(300000);
    expect(
      ratios.find((r) => r.profitCentreId === pcIndustrialId)?.weightPaise,
    ).toBe(300000);

    // Passive settlement weighted ratio check on partial ₹3,000 receipt
    const settlement = await computeWeightedSettlementAnalysisRatios(scope, [
      { voucherId: mixedSaleVoucherId, allocatedAmount: "3000.00" },
    ]);
    expect(settlement.profitCentreRatios).toHaveLength(2);
  });

  it("posts mixed Purchase Bill (Resale Stock + 194C Service Expense with 17(5) Blocked ITC), reclassifies ONLY stock, scopes TDS ONLY to service line, and keeps resale CC NULL", async () => {
    const pur = await txService.postFlow(scope, {
      flow: flowPurchase,
      partyAccountId: vendorId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-12-10",
      reference: "MIXED-PUR-001",
      supplierInvoiceNumber: "MIXED-PUR-001",
      supplierInvoiceDate: "2026-12-10",
      narration: "Mixed bill: resale paper + repair service",
      dueDate: "2027-01-09",
      creditPeriodDays: 30,
      items: [
        {
          key: "p-resale-1",
          accountId: purchaseLedgerId,
          description: "A4 Copier Paper 75 GSM (Resale)",
          quantity: "20",
          rate: "200.00",
          discount: "0.00",
          stockItemId: paperItemId,
          taxRateId: taxRate18Id,
          gstRate: taxRate18Id ? "18" : "0",
          profitCentreId: pcOfficeId,
          godownId: whPaharganjId,
          itcEligibility: "eligible",
          tdsSection: null,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccAdminId,
              costCentreName: "Admin & Facility Maintenance",
              amount: "4000.00",
              percent: "100",
              shareBasis: "percent",
              source: "user",
            },
          ],
        },
        {
          key: "p-svc-2",
          accountId: repairExpenseLedgerId,
          description: "Compressor Repair Contractual Service",
          quantity: "1",
          rate: "50000.00",
          discount: "0.00",
          stockItemId: null,
          isServiceLine: true,
          taxRateId: taxRate18Id,
          gstRate: taxRate18Id ? "18" : "0",
          profitCentreId: pcIndustrialId,
          godownId: whOkhlaId,
          internalOrderId: ioExpoId,
          itcEligibility: "ineligible_17_5",
          tdsSection: "194C_OTH",
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccAdminId,
              costCentreName: "Admin & Facility Maintenance",
              amount: "50000.00",
              percent: "100",
              shareBasis: "percent",
              source: "user",
            },
          ],
        },
      ],
      journal: [],
      amount: taxRate18Id ? "63720.00" : "54000.00",
      allocations: [],
      stock: [
        {
          stockItemId: paperItemId,
          stockItemName: "A4 Copier Paper 75 GSM",
          godownId: whPaharganjId,
          godownName: "Main Warehouse",
          quantity: "20.0000",
          unitSymbol: "Nos",
          rate: "200.00",
          amount: "4000.00",
          direction: "in",
          accountId: purchaseLedgerId,
          profitCentreId: pcOfficeId,
          itcEligibility: "eligible",
        },
      ],
    });

    // 1. Resale line must have 0 REAL CC allocations; Expense line has ₹50,000 REAL CC to ccAdmin
    const purLineAllocs = (await client`
      SELECT vl.account_id::text, vl.itc_eligibility, vl.tds_section, vl.internal_order_id::text,
             COUNT(cca.id)::int AS alloc_count,
             COALESCE(SUM(cca.amount_paise), 0)::bigint::text AS total_paise
      FROM voucher_line vl
      LEFT JOIN cost_centre_allocation cca
        ON cca.voucher_line_id = vl.id
        AND cca.superseded_by IS NULL
        AND COALESCE(cca.posting_type, 'REAL') = 'REAL'
      WHERE vl.voucher_id = ${pur.voucherId}::uuid
        AND vl.account_id IN (${purchaseLedgerId}::uuid, ${repairExpenseLedgerId}::uuid)
      GROUP BY vl.id, vl.account_id, vl.itc_eligibility, vl.tds_section, vl.internal_order_id
    `) as Array<{
      account_id: string;
      itc_eligibility: string | null;
      tds_section: string | null;
      internal_order_id: string | null;
      alloc_count: number;
      total_paise: string;
    }>;

    const resaleLine = purLineAllocs.find(
      (r) => r.account_id === purchaseLedgerId,
    );
    const serviceLine = purLineAllocs.find(
      (r) => r.account_id === repairExpenseLedgerId,
    );
    expect(resaleLine?.alloc_count).toBe(0);
    expect(resaleLine?.itc_eligibility).toBe("eligible");
    expect(resaleLine?.tds_section).toBeNull();

    expect(serviceLine?.alloc_count).toBe(1);
    expect(serviceLine?.total_paise).toBe("5000000");
    expect(serviceLine?.itc_eligibility).toBe("ineligible_17_5");
    expect(serviceLine?.tds_section).toBe("194C_OTH");
    expect(serviceLine?.internal_order_id).toBe(ioExpoId);

    // 2. Perpetual inventory reclassification only credits ₹4,000 Purchase Account, never touching ₹50,000 service line
    const reclassJrn = (await client`
      SELECT vl.account_id::text, vl.credit::text
      FROM voucher v
      JOIN voucher_line vl ON vl.voucher_id = v.id
      WHERE v.company_id = ${companyId}::uuid
        AND v.source_voucher_id = ${pur.voucherId}::uuid
        AND v.voucher_type = 'journal'
        AND vl.credit > 0
    `) as Array<{ account_id: string; credit: string }>;
    expect(reclassJrn).toHaveLength(1);
    expect(reclassJrn[0]!.account_id).toBe(purchaseLedgerId);
    expect(D(reclassJrn[0]!.credit).equals(D("4000.00"))).toBe(true);

    // 3. Line-scoped 194C TDS computed ONLY on ₹50,000 service line (never ₹54,000!)
    const tdsRows = (await client`
      SELECT section_code, base_amount::text, tax_amount::text, rate::text
      FROM voucher_tds_tcs_line
      WHERE voucher_id = ${pur.voucherId}::uuid AND kind = 'tds'
    `) as Array<{
      section_code: string;
      base_amount: string;
      tax_amount: string;
      rate: string;
    }>;
    expect(tdsRows).toHaveLength(1);
    expect(tdsRows[0]!.section_code).toBe("194C_OTH");
    expect(D(tdsRows[0]!.base_amount).equals(D("50000.00"))).toBe(true);
    expect(D(tdsRows[0]!.tax_amount).gt(D("0"))).toBe(true);

    // 4. Per-line GST ITC eligibility stored on gst_document_line when GST enabled
    if (taxRate18Id) {
      const gstItems = (await client`
        SELECT gdl.taxable_value::text, gdl.itc_eligibility
        FROM gst_document gd
        JOIN gst_document_line gdl ON gdl.document_id = gd.id
        WHERE gd.voucher_id = ${pur.voucherId}::uuid
        ORDER BY gdl.taxable_value ASC
      `) as Array<{ taxable_value: string; itc_eligibility: string }>;
      expect(gstItems).toHaveLength(2);
      expect(gstItems[0]!.itc_eligibility).toBe("eligible");
      expect(gstItems[1]!.itc_eligibility).toBe("ineligible_17_5");
    }

    // 5. Cost Centre Summary includes ₹50,000 Admin expense, excludes ₹4,000 resale reclass
    const ccSummary = await getCostCentreSummaryReport(scope);
    const adminRow = ccSummary.rows.find((r) => r.id === ccAdminId);
    expect(adminRow).toBeDefined();
    expect(D(adminRow!.cells.expense?.value ?? "0").equals(D("50000.00"))).toBe(
      true,
    );

    const pcPnl = await getProfitCentrePnlReport(scope);
    const offRow = pcPnl.rows.find((r) => r.id === pcOfficeId);
    const indRow = pcPnl.rows.find((r) => r.id === pcIndustrialId);
    expect(D(offRow?.cells.revenue?.value ?? "0").equals(D("3000.00"))).toBe(
      true,
    );
    expect(D(indRow?.cells.revenue?.value ?? "0").equals(D("3000.00"))).toBe(
      true,
    );
  });

  it("persists per-line warehouse, IO, ITC eligibility, and mixed PC/CC splits on Adjustment Journals without flattening", async () => {
    const jrn = await txService.postFlow(scope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-12-12",
      reference: "JRN-GRAN-01",
      narration: "Multi-department overhead journal",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: repairExpenseLedgerId,
          debit: "10000.00",
          credit: "0.00",
          profitCentreId: pcOfficeId,
          godownId: whPaharganjId,
          internalOrderId: ioExpoId,
          itcEligibility: "input_services",
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccAdminId,
              costCentreName: "Admin & Facility Maintenance",
              amount: "6000.00",
              percent: "60",
              shareBasis: "percent",
              source: "user",
            },
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesAId,
              costCentreName: "Paharganj Sales Team",
              amount: "4000.00",
              percent: "40",
              shareBasis: "percent",
              source: "user",
            },
          ],
        },
        {
          accountId: bankLedgerId,
          debit: "0.00",
          credit: "10000.00",
          profitCentreId: null,
          godownId: null,
        },
      ],
      amount: "10000.00",
      allocations: [],
      stock: [],
    });

    const jrnLines = (await client`
      SELECT account_id::text, profit_centre_id::text, godown_id::text, internal_order_id::text, itc_eligibility
      FROM voucher_line
      WHERE voucher_id = ${jrn.voucherId}::uuid
    `) as Array<{
      account_id: string;
      profit_centre_id: string | null;
      godown_id: string | null;
      internal_order_id: string | null;
      itc_eligibility: string | null;
    }>;

    const expLine = jrnLines.find(
      (l) => l.account_id === repairExpenseLedgerId,
    );
    expect(expLine?.profit_centre_id).toBe(pcOfficeId);
    expect(expLine?.godown_id).toBe(whPaharganjId);
    expect(expLine?.internal_order_id).toBe(ioExpoId);
    expect(expLine?.itc_eligibility).toBe("input_services");
  });

  it("round-trips mixed 3-line Purchase Bill across saveFlowDraft -> reload -> postFlow -> reverseVoucher without losing line dimensions", async () => {
    const draftPayload = {
      flow: flowPurchase,
      partyAccountId: vendorId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-12-13",
      reference: "PUR-ROUNDTRIP-01",
      narration:
        "Draft round-trip check across resale + service + split freight",
      dueDate: null,
      creditPeriodDays: 30,
      defaultProfitCentreId: null,
      defaultCostCentreId: ccAdminId,
      items: [
        {
          key: "draft-resale-1",
          accountId: purchaseLedgerId,
          description: "Resale A4 Paper",
          quantity: "10",
          rate: "200.00",
          discount: "0.00",
          stockItemId: paperItemId,
          taxRateId: taxRate18Id,
          godownId: whPaharganjId,
          profitCentreId: pcOfficeId,
          itcEligibility: "eligible" as const,
        },
        {
          key: "draft-svc-2",
          accountId: repairExpenseLedgerId,
          description: "Preventive maintenance service",
          quantity: "1",
          rate: "10000.00",
          discount: "0.00",
          isServiceLine: true,
          taxRateId: taxRate18Id,
          godownId: whOkhlaId,
          profitCentreId: pcIndustrialId,
          internalOrderId: ioExpoId,
          itcEligibility: "ineligible_17_5" as const,
          tdsSection: "194C",
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccAdminId,
              costCentreName: "Admin & Facility Maintenance",
              amount: "6000.00",
              percent: "60",
              shareBasis: "percent" as const,
              source: "user" as const,
              postingType: "REAL" as const,
            },
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesAId,
              costCentreName: "Paharganj Sales Team",
              amount: "4000.00",
              percent: "40",
              shareBasis: "percent" as const,
              source: "user" as const,
              postingType: "REAL" as const,
            },
          ],
        },
      ],
      journal: [
        {
          accountId: repairExpenseLedgerId,
          narration: "Manual inbound handling charge",
          debit: "3000.00",
          credit: "0.00",
          godownId: whPaharganjId,
          profitCentreId: pcOfficeId,
          internalOrderId: ioExpoId,
          itcEligibility: "input_services" as const,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccSalesBId,
              costCentreName: "Okhla Enterprise Desk",
              amount: "3000.00",
              percent: "100",
              shareBasis: "percent" as const,
              source: "user" as const,
              postingType: "REAL" as const,
            },
          ],
        },
      ],
      amount: "15000.00",
      allocations: [],
      stock: [
        {
          stockItemId: paperItemId,
          stockItemName: "A4 Copier Paper 75 GSM",
          godownId: whPaharganjId,
          godownName: "Main Warehouse",
          quantity: "10.0000",
          unitSymbol: "Nos",
          rate: "200.00",
          amount: "2000.00",
          direction: "in" as const,
          accountId: purchaseLedgerId,
          profitCentreId: pcOfficeId,
          itcEligibility: "eligible" as const,
        },
      ],
    };

    const draft = await txService.saveFlowDraft(scope, draftPayload);

    // Reload saved draft lines & allocations from DB (proving zero dropped fields before posting)
    const draftLines = (await client`
      SELECT vl.id::text, vl.account_id::text, vl.debit::text, vl.profit_centre_id::text,
             vl.godown_id::text, vl.internal_order_id::text, vl.itc_eligibility, vl.tds_section,
             COALESCE(SUM(cca.amount_paise) FILTER (WHERE cca.superseded_by IS NULL AND COALESCE(cca.posting_type, 'REAL') = 'REAL'), 0)::bigint::text AS cc_real_paise
      FROM voucher_line vl
      LEFT JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id
      WHERE vl.voucher_id = ${draft.voucherId}::uuid
        AND vl.account_id IN (${purchaseLedgerId}::uuid, ${repairExpenseLedgerId}::uuid)
      GROUP BY vl.id, vl.account_id, vl.debit, vl.profit_centre_id, vl.godown_id, vl.internal_order_id, vl.itc_eligibility, vl.tds_section
      ORDER BY vl.debit::numeric ASC
    `) as Array<{
      id: string;
      account_id: string;
      debit: string;
      profit_centre_id: string | null;
      godown_id: string | null;
      internal_order_id: string | null;
      itc_eligibility: string | null;
      tds_section: string | null;
      cc_real_paise: string;
    }>;

    expect(draftLines.length).toBe(3);
    const dResale = draftLines.find((r) => r.account_id === purchaseLedgerId)!;
    expect(dResale.profit_centre_id).toBe(pcOfficeId);
    expect(dResale.godown_id).toBe(whPaharganjId);
    expect(dResale.itc_eligibility).toBe("eligible");
    expect(dResale.cc_real_paise).toBe("0");

    const dService = draftLines.find(
      (r) =>
        r.account_id === repairExpenseLedgerId &&
        D(r.debit).equals(D("10000.00")),
    )!;
    expect(dService.profit_centre_id).toBe(pcIndustrialId);
    expect(dService.godown_id).toBe(whOkhlaId);
    expect(dService.internal_order_id).toBe(ioExpoId);
    expect(dService.itc_eligibility).toBe("ineligible_17_5");
    expect(dService.tds_section).toBe("194C");
    expect(dService.cc_real_paise).toBe("1000000");

    const dManual = draftLines.find(
      (r) =>
        r.account_id === repairExpenseLedgerId &&
        D(r.debit).equals(D("3000.00")),
    )!;
    expect(dManual.profit_centre_id).toBe(pcOfficeId);
    expect(dManual.godown_id).toBe(whPaharganjId);
    expect(dManual.internal_order_id).toBe(ioExpoId);
    expect(dManual.itc_eligibility).toBe("input_services");
    expect(dManual.cc_real_paise).toBe("300000");

    // Edit draft (update manual line amount from 3,000 -> 4,000) & post
    const updatedPayload = {
      ...draftPayload,
      draftVoucherId: draft.voucherId,
      journal: [
        {
          ...draftPayload.journal[0]!,
          debit: "4000.00",
          costCentreAllocations: [
            {
              ...draftPayload.journal[0]!.costCentreAllocations![0]!,
              amount: "4000.00",
            },
          ],
        },
      ],
      amount: "16000.00",
    };
    const posted = await txService.postFlow(scope, updatedPayload, {
      draftVoucherId: draft.voucherId,
    });
    expect(posted.voucherId).toBe(draft.voucherId);

    // Reverse posted voucher and verify mirror allocations net exactly to 0 paise across every centre
    await withTenantTx(client, companyId, userId, (tx) =>
      reverseVoucher(
        tx,
        companyId,
        userId,
        posted.voucherId,
        "Mixed purchase round-trip reversal test",
        { date: "2026-12-13" },
      ),
    );

    const netAfterReversal = (await client`
      SELECT cca.cost_centre_id::text,
             SUM(CASE WHEN vl.debit > 0 THEN cca.amount_paise ELSE -cca.amount_paise END)::bigint::text AS net_paise
      FROM cost_centre_allocation cca
      JOIN voucher_line vl ON vl.id = cca.voucher_line_id
      JOIN voucher v ON v.id = vl.voucher_id
      WHERE v.company_id = ${companyId}::uuid
        AND (v.id = ${posted.voucherId}::uuid OR v.reference_id = ${posted.voucherId}::uuid)
        AND cca.superseded_by IS NULL
        AND COALESCE(cca.posting_type, 'REAL') = 'REAL'
      GROUP BY cca.cost_centre_id
    `) as Array<{ cost_centre_id: string; net_paise: string }>;

    expect(netAfterReversal.length).toBeGreaterThanOrEqual(3);
    for (const row of netAfterReversal) {
      expect(row.net_paise).toBe("0");
    }
  });
});
