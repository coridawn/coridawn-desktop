import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createLedger, listAccountMasters } from "../accounts";
import {
  bulkAssignNeedsAllocation,
  createCostCategory,
  createCostCentre,
  createProfitCentre,
  getNeedsAllocationQueue,
  listCostCategories,
  reclassifyVoucherLineAnalysis,
  splitAmountPaise,
  updateAccountGroupAnalysisModes,
  updateCpcSettings,
} from "../cpc";
import { createPartyService } from "../parties";
import {
  approvePurchaseOrder,
  createGrn,
  createPurchaseOrder,
  getGrn,
  listBillableProcurementSources,
} from "../procurement";
import { createStockMasters } from "../stock";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS } from "../transactions/flows";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-p3-user-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

const txService = createTransactionService();
const partyService = createPartyService();
const stockMasters = createStockMasters();

let companyId = "";
let scope: ReportScope;

let primaryCatId = "";
let projectCatId = "";
let ccDeptAId = "";
let ccDeptBId = "";
let ccDeptCId = "";
let ccProjXId = "";
let pcNorthId = "";
let pcSouthId = "";

let indirectExpensesGroupId = "";
let rentLedgerId = "";
let salesLedgerId = "";
let purchaseLedgerId = "";
let cashLedgerId = "";
let supplierId = "";
let customerId = "";
let stockItemId = "";
let stockItemName = "";
let mainGodownId = "";

const flowAdjustment = ENTRY_FLOWS.find((f) => f.id === "adjustment")!;
const flowPurchase = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
const flowSale = ENTRY_FLOWS.find((f) => f.id === "sale")!;
const flowSaleReturn = ENTRY_FLOWS.find((f) => f.id === "sale-return")!;

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC P3 Test Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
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
    cpcApplyFromDate: "2026-04-10",
  });

  const cats0 = await listCostCategories(scope);
  primaryCatId = cats0.find((x) => x.isPrimary)!.id;
  const projCat = await createCostCategory(scope, {
    code: "PROJECT",
    name: "Project",
  });
  projectCatId = projCat.id;

  const ccA = await createCostCentre(scope, {
    code: "CC-A",
    name: "Alpha Dept",
    categoryId: primaryCatId,
  });
  const ccB = await createCostCentre(scope, {
    code: "CC-B",
    name: "Beta Dept",
    categoryId: primaryCatId,
  });
  const ccC = await createCostCentre(scope, {
    code: "CC-C",
    name: "Gamma Dept",
    categoryId: primaryCatId,
  });
  const ccP = await createCostCentre(scope, {
    code: "PRJ-X",
    name: "Project X",
    categoryId: projectCatId,
  });
  ccDeptAId = ccA.id;
  ccDeptBId = ccB.id;
  ccDeptCId = ccC.id;
  ccProjXId = ccP.id;

  pcNorthId = (
    await createProfitCentre(scope, { code: "NORTH", name: "North Branch" })
  ).id;
  pcSouthId = (
    await createProfitCentre(scope, { code: "SOUTH", name: "South Branch" })
  ).id;

  const groups = await listAccountMasters(scope);
  const expGrp = groups.find((g) => g.reservedKey === "indirect_expenses")!;
  indirectExpensesGroupId = expGrp.id;
  rentLedgerId =
    expGrp.ledgers.find((a) => a.name.toLowerCase().includes("rent"))?.id ??
    (
      await createLedger(scope, {
        name: "Office Rent P3",
        groupId: indirectExpensesGroupId,
      })
    ).id;

  const salesGrp = groups.find((g) => g.reservedKey === "sales_accounts")!;
  salesLedgerId = salesGrp.ledgers[0]!.id;

  const purGrp = groups.find((g) => g.reservedKey === "purchase_accounts")!;
  purchaseLedgerId = purGrp.ledgers[0]!.id;

  const cashGrp = groups.find((g) => g.reservedKey === "cash_in_hand")!;
  cashLedgerId = cashGrp.ledgers[0]!.id;

  // Make indirect expenses, sales & purchase optional so we can test unallocated queue + multi-cat splits + PO->GRN->Bill & sales->CN inheritance freely
  await updateAccountGroupAnalysisModes(scope, [
    {
      groupId: indirectExpensesGroupId,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
    {
      groupId: salesGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
    {
      groupId: purGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "optional",
      ccApplicability: "optional",
    },
  ]);

  const sup = await partyService.createParty(scope, "creditor", {
    name: "Hindware Supplies",
    stateCode: "27",
  });
  supplierId = sup.accountId;

  const cust = await partyService.createParty(scope, "debtor", {
    name: "Pune Retail Buyers",
    stateCode: "27",
  });
  customerId = cust.accountId;

  const godowns = await stockMasters.listGodowns(scope);
  mainGodownId = godowns[0]!.id;

  const units = await stockMasters.listUnits(scope);
  const item = await stockMasters.createItem(scope, {
    name: "Copper Valve 15mm",
    unitId: units[0]?.id ?? null,
    itemType: "stock",
    incomeAccountId: salesLedgerId,
    expenseAccountId: purchaseLedgerId,
    gstRate: "0",
  });
  stockItemId = item.id;
  stockItemName = item.name;
});

afterAll(async () => {
  await client`DELETE FROM period_lock WHERE company_id = ${companyId}::uuid`;
  await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  await client.end();
});

describe("CPC Phase 3: Vouchers, Splits, Procurement & Reclassification", () => {
  it("computes deterministic 3-way split rounding (100000 -> 33334 + 33333 + 33333) and posts multi-category splits independently", async () => {
    const shares = splitAmountPaise(100000, [
      {
        costCentreId: ccDeptAId,
        costCentreName: "Alpha",
        weight: 1,
        code: "A",
      },
      { costCentreId: ccDeptBId, costCentreName: "Beta", weight: 1, code: "B" },
      {
        costCentreId: ccDeptCId,
        costCentreName: "Gamma",
        weight: 1,
        code: "C",
      },
    ]);
    expect(shares.map((s) => s.amountPaise)).toEqual([33334, 33333, 33333]);
    expect(shares.reduce((a, b) => a + b.amountPaise, 0)).toBe(100000);

    const posted = await txService.postFlow(scope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-18",
      narration: "3-way split across Dept + 100% Project X",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: rentLedgerId,
          debit: "1000.00",
          credit: "0.00",
          profitCentreId: pcNorthId,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccDeptAId,
              shareBasis: "equal",
            },
            {
              costCategoryId: primaryCatId,
              costCentreId: ccDeptBId,
              shareBasis: "equal",
            },
            {
              costCategoryId: primaryCatId,
              costCentreId: ccDeptCId,
              shareBasis: "equal",
            },
            {
              costCategoryId: projectCatId,
              costCentreId: ccProjXId,
              percent: "100",
              shareBasis: "percent",
            },
          ],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "1000.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const rows = (await client`
      SELECT cca.cost_category_id::text, cca.cost_centre_id::text, cca.amount_paise::int AS amount_paise
      FROM cost_centre_allocation cca
      JOIN voucher_line vl ON vl.id = cca.voucher_line_id
      WHERE vl.voucher_id = ${posted.voucherId}::uuid
        AND cca.superseded_by IS NULL
    `) as Array<{
      cost_category_id: string;
      cost_centre_id: string;
      amount_paise: number;
    }>;

    const cat1Rows = rows.filter((r) => r.cost_category_id === primaryCatId);
    const cat2Rows = rows.filter((r) => r.cost_category_id === projectCatId);
    expect(cat1Rows.map((r) => r.amount_paise).sort((a, b) => b - a)).toEqual([
      33334, 33333, 33333,
    ]);
    expect(cat2Rows).toHaveLength(1);
    expect(cat2Rows[0]!.amount_paise).toBe(100000);
  });

  it("propagates costCentreId, profitCentreId, and allocationsJson cleanly across PO -> GRN -> Purchase Bill", async () => {
    const po = await createPurchaseOrder(scope, {
      poDate: "2026-04-12",
      supplierAccountId: supplierId,
      deliveryGodownId: mainGodownId,
      costCentreId: ccDeptAId,
      profitCentreId: pcNorthId,
      lines: [
        {
          stockItemId,
          itemName: stockItemName,
          orderedQty: "10",
          rate: "100.00",
          gstRate: "0",
          godownId: mainGodownId,
          costCentreId: ccDeptBId,
          profitCentreId: pcSouthId,
          allocationsJson: [
            { costCentreId: ccDeptAId, percent: "60", shareBasis: "percent" },
            { costCentreId: ccDeptBId, percent: "40", shareBasis: "percent" },
          ],
        },
      ],
    });
    if (po.status !== "approved") {
      await approvePurchaseOrder(scope, po.id);
    }

    const createdGrn = await createGrn(scope, {
      grnDate: "2026-04-14",
      purchaseOrderId: po.id,
      supplierAccountId: supplierId,
      godownId: mainGodownId,
      lines: [
        {
          purchaseOrderId: po.id,
          purchaseOrderLineId: po.lines[0]!.id,
          stockItemId,
          itemName: stockItemName,
          godownId: mainGodownId,
          receivedQty: "10",
          acceptedQty: "10",
          rejectedQty: "0",
          rate: "100.00",
        },
      ],
    });

    const grnDetail = await getGrn(scope, createdGrn.id);
    expect(grnDetail.profitCentreId).toBe(pcNorthId);
    expect(grnDetail.costCentreId).toBe(ccDeptAId);
    expect(grnDetail.lines[0]!.profitCentreId).toBe(pcSouthId);
    expect(Array.isArray(grnDetail.lines[0]!.allocationsJson)).toBe(true);

    const sources = await listBillableProcurementSources(scope, supplierId);
    const grnSrc = sources.find((s) => s.id === createdGrn.id);
    expect(grnSrc?.lines[0]?.profitCentreId).toBe(pcSouthId);
    expect(grnSrc?.lines[0]?.costCentreId).toBe(ccDeptBId);

    // Post Purchase Bill referencing GRN line without explicit CC/PC on voucher -> inherits from GRN
    const billPost = await txService.postFlow(scope, {
      flow: flowPurchase,
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-15",
      reference: "BILL-PROP-01",
      narration: "Bill from GRN",
      dueDate: "2026-05-15",
      creditPeriodDays: 30,
      items: [
        {
          key: "bill-l1",
          accountId: purchaseLedgerId,
          description: stockItemName,
          quantity: "10",
          rate: "100.00",
          discount: "0.00",
          stockItemId,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "1000.00",
      allocations: [],
      stock: [
        {
          stockItemId,
          stockItemName,
          godownId: mainGodownId,
          quantity: "10.0000",
          unitSymbol: "Nos",
          rate: "100.00",
          amount: "1000.00",
          direction: "in",
        },
      ],
      procurement: {
        purchaseOrderId: po.id,
        grnIds: [createdGrn.id],
        lines: [
          {
            itemKey: "bill-l1",
            stockItemId,
            itemName: stockItemName,
            purchaseOrderLineId: po.lines[0]!.id,
            grnLineId: grnDetail.lines[0]!.id,
            billedQty: "10",
            billedRate: "100.00",
          },
        ],
      },
    });

    const allocRows = (await client`
      SELECT vl.profit_centre_id::text, cca.cost_centre_id::text, cca.amount_paise::int AS amount_paise, cca.source
      FROM voucher_line vl
      JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id
      WHERE vl.voucher_id = ${billPost.voucherId}::uuid
        AND cca.superseded_by IS NULL
      ORDER BY cca.amount_paise DESC
    `) as Array<{
      profit_centre_id: string | null;
      cost_centre_id: string;
      amount_paise: number;
      source: string;
    }>;

    expect(allocRows).toHaveLength(2);
    expect(allocRows[0]!.profit_centre_id).toBe(pcSouthId);
    expect(allocRows[0]!.cost_centre_id).toBe(ccDeptAId);
    expect(allocRows[0]!.amount_paise).toBe(60000);
    expect(allocRows[1]!.cost_centre_id).toBe(ccDeptBId);
    expect(allocRows[1]!.amount_paise).toBe(40000);
  });

  it("propagates Sales profitCentreId to outbound COGS journal and inherits proportional splits on partial Credit Note return", async () => {
    const salePost = await txService.postFlow(scope, {
      flow: flowSale,
      partyAccountId: customerId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-16",
      reference: "",
      narration: "Sale 4 valves",
      dueDate: "2026-05-16",
      creditPeriodDays: 30,
      defaultProfitCentreId: pcNorthId,
      items: [
        {
          key: "s1",
          accountId: salesLedgerId,
          description: stockItemName,
          quantity: "4",
          rate: "250.00",
          discount: "0.00",
          stockItemId,
          taxRateId: null,
          profitCentreId: pcNorthId,
          costCentreAllocations: [
            { costCentreId: ccDeptAId, percent: "75", shareBasis: "percent" },
            { costCentreId: ccDeptBId, percent: "25", shareBasis: "percent" },
          ],
        },
      ],
      journal: [],
      amount: "1000.00",
      allocations: [],
      stock: [
        {
          stockItemId,
          stockItemName,
          godownId: mainGodownId,
          quantity: "4.0000",
          unitSymbol: "Nos",
          rate: "250.00",
          amount: "1000.00",
          direction: "out",
        },
      ],
    });

    // Outbound COGS journal generated on sale date must inherit pcNorthId
    const cogsRows = (await client`
      SELECT vl.profit_centre_id::text, v.voucher_type, v.narration
      FROM voucher v
      JOIN voucher_line vl ON vl.voucher_id = v.id
      WHERE v.company_id = ${companyId}::uuid
        AND v.date = '2026-04-16'
        AND v.voucher_type = 'journal'
        AND v.id <> ${salePost.voucherId}::uuid
    `) as Array<{
      profit_centre_id: string | null;
      voucher_type: string;
      narration: string | null;
    }>;

    expect(cogsRows.length).toBeGreaterThan(0);
    expect(cogsRows.some((r) => r.profit_centre_id === pcNorthId)).toBe(true);

    // Partial Credit Note return for 50% (2 units = ₹500.00) against_ref orig invoice -> inherits 75/25 split and pcNorthId
    const cnPost = await txService.postFlow(scope, {
      flow: flowSaleReturn,
      partyAccountId: customerId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-17",
      reference: "",
      narration: "Partial return 2 units",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "cn1",
          accountId: salesLedgerId,
          description: stockItemName,
          quantity: "2",
          rate: "250.00",
          discount: "0.00",
          stockItemId,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "500.00",
      allocations: [
        {
          billType: "against_ref",
          billName: salePost.voucherNumber,
          amount: "500.00",
        },
      ],
      stock: [
        {
          stockItemId,
          stockItemName,
          godownId: mainGodownId,
          quantity: "2.0000",
          unitSymbol: "Nos",
          rate: "250.00",
          amount: "500.00",
          direction: "in",
        },
      ],
    });

    const cnAllocs = (await client`
      SELECT vl.profit_centre_id::text, cca.cost_centre_id::text, cca.amount_paise::int AS amount_paise, cca.source
      FROM voucher_line vl
      JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id
      WHERE vl.voucher_id = ${cnPost.voucherId}::uuid
        AND cca.superseded_by IS NULL
      ORDER BY cca.amount_paise DESC
    `) as Array<{
      profit_centre_id: string | null;
      cost_centre_id: string;
      amount_paise: number;
      source: string;
    }>;

    expect(cnAllocs).toHaveLength(2);
    expect(cnAllocs[0]!.profit_centre_id).toBe(pcNorthId);
    expect(cnAllocs[0]!.cost_centre_id).toBe(ccDeptAId);
    expect(cnAllocs[0]!.amount_paise).toBe(37500);
    expect(cnAllocs[1]!.cost_centre_id).toBe(ccDeptBId);
    expect(cnAllocs[1]!.amount_paise).toBe(12500);
  });

  it("reclassifies posted lines cleanly with versioning, audit trail, GL invariance, and period lock guard", async () => {
    const posted = await txService.postFlow(scope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-20",
      narration: "Rent to reclassify",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: rentLedgerId,
          debit: "2000.00",
          credit: "0.00",
          profitCentreId: pcNorthId,
          costCentreAllocations: [{ costCentreId: ccDeptAId }],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "2000.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const [rentVl] = (await client`
      SELECT id::text, debit::text, credit::text
      FROM voucher_line
      WHERE voucher_id = ${posted.voucherId}::uuid
        AND account_id = ${rentLedgerId}::uuid
    `) as Array<{ id: string; debit: string; credit: string }>;

    const rec = await reclassifyVoucherLineAnalysis(scope, {
      voucherLineId: rentVl!.id,
      reason: "Move 60/40 to Alpha/Beta South Branch",
      profitCentreId: pcSouthId,
      allocations: [
        { costCentreId: ccDeptAId, percent: "60", shareBasis: "percent" },
        { costCentreId: ccDeptBId, percent: "40", shareBasis: "percent" },
      ],
    });

    expect(rec.version).toBe(2);
    expect(rec.profitCentreId).toBe(pcSouthId);
    expect(rec.costAllocationsCount).toBe(2);

    // Version 1 marked superseded_by, Version 2 active = 200000 paise total, GL untouched
    const [vlAfter] = (await client`
      SELECT debit::text, credit::text, profit_centre_id::text, profit_centre_source
      FROM voucher_line WHERE id = ${rentVl!.id}::uuid
    `) as Array<{
      debit: string;
      credit: string;
      profit_centre_id: string;
      profit_centre_source: string;
    }>;
    expect(vlAfter!.debit).toBe(rentVl!.debit);
    expect(vlAfter!.credit).toBe(rentVl!.credit);
    expect(vlAfter!.profit_centre_id).toBe(pcSouthId);
    expect(vlAfter!.profit_centre_source).toBe("reclassified");

    const v1Rows = (await client`
      SELECT superseded_by::text FROM cost_centre_allocation
      WHERE voucher_line_id = ${rentVl!.id}::uuid AND version = 1
    `) as Array<{ superseded_by: string | null }>;
    expect(v1Rows[0]!.superseded_by).toBeTruthy();

    const v2Rows = (await client`
      SELECT amount_paise::int AS amount_paise FROM cost_centre_allocation
      WHERE voucher_line_id = ${rentVl!.id}::uuid AND version = 2 AND superseded_by IS NULL
    `) as Array<{ amount_paise: number }>;
    expect(v2Rows.reduce((s, r) => s + r.amount_paise, 0)).toBe(200000);

    const [auditRow] = (await client`
      SELECT entity_type, action FROM audit_log
      WHERE company_id = ${companyId}::uuid
        AND entity_id = ${rentVl!.id}
        AND action = 'reclassify'
      ORDER BY created_at DESC LIMIT 1
    `) as Array<{ entity_type: string; action: string }>;
    expect(auditRow?.action).toBe("reclassify");

    // Locking period through 2026-04-20 blocks further reclassification
    await client`
      INSERT INTO period_lock (company_id, locked_upto_date)
      VALUES (${companyId}::uuid, '2026-04-20')
    `;
    await expect(
      reclassifyVoucherLineAnalysis(scope, {
        voucherLineId: rentVl!.id,
        reason: "Should fail in locked period",
        profitCentreId: pcNorthId,
        allocations: [{ costCentreId: ccDeptAId }],
      }),
    ).rejects.toThrow(/locked period/i);

    await client`DELETE FROM period_lock WHERE company_id = ${companyId}::uuid`;
  });

  it("populates Needs Allocation queue for post-apply-from unallocated lines and clears them via bulkAssignNeedsAllocation", async () => {
    // Exempt before apply-from (2026-04-10)
    await txService.postFlow(scope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-05",
      narration: "Historical exempt",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        { accountId: rentLedgerId, debit: "500.00", credit: "0.00" },
        { accountId: cashLedgerId, debit: "0.00", credit: "500.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    // Unallocated post apply-from (2026-04-22)
    const unallocPost = await txService.postFlow(scope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-22",
      narration: "Needs CC & PC tag",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        { accountId: rentLedgerId, debit: "750.00", credit: "0.00" },
        { accountId: cashLedgerId, debit: "0.00", credit: "750.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const q = await getNeedsAllocationQueue(scope, {
      fromDate: "2026-04-01",
      toDate: "2026-04-30",
    });
    const match = q.items.find((i) => i.voucherId === unallocPost.voucherId);
    expect(match).toBeDefined();
    expect(match!.missingCostCentre).toBe(true);
    expect(match!.missingProfitCentre).toBe(true);
    // Historical date 2026-04-05 must NOT appear
    expect(q.items.some((i) => i.date === "2026-04-05")).toBe(false);

    const assigned = await bulkAssignNeedsAllocation(scope, {
      items: [
        {
          voucherLineId: match!.voucherLineId,
          costCentreId: ccDeptAId,
          profitCentreId: pcNorthId,
        },
      ],
      reason: "Bulk assign P3 test",
    });
    expect(assigned.updated).toBe(1);

    const qAfter = await getNeedsAllocationQueue(scope, {
      fromDate: "2026-04-01",
      toDate: "2026-04-30",
    });
    expect(
      qAfter.items.some((i) => i.voucherLineId === match!.voucherLineId),
    ).toBe(false);
  });
});
