import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher, reverseVoucher } from "@coridawn/kernel";
import { createLedger, listAccountMasters } from "../accounts";
import {
  auditAndRepairCpcAllocations,
  createAllocationCycle,
  createCostCentre,
  createProfitCentre,
  getCpcDashboardWidgets,
  inferLineCpcIntelligence,
  listCostCategories,
  listCostCentres,
  listProfitCentres,
  resolveDimensionsForLine,
  reverseAllocationCycleRun,
  runAllocationCycle,
  runCpcReport,
  saveLearnedCpcRule,
  updateAccountGroupAnalysisModes,
  updateCpcSettings,
  verifyCpcGlReconciliation,
} from "../cpc";
import { createPartyService } from "../parties";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS } from "../transactions/flows";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-aarohan-user-${stamp}`;
const period: Period = { key: "custom", from: "2026-12-01", to: "2026-12-31" };

const txService = createTransactionService();
const partyService = createPartyService();

const flowPurchase = ENTRY_FLOWS.find((f) => f.id === "purchase")!;

let companyId = "";
let scope: ReportScope;
let primaryCatId = "";
let ccMarketingId = "";
let ccDelhiSalesId = "";
let ccAdminId = "";
let ccBranchParentId = "";
let ccBranchChildId = "";
let pcOfficeId = "";
let pcIndustrialId = "";

let salesLedgerId = "";
let purchaseLedgerId = "";
let cgstInputLedgerId = "";
let adminExpLedgerId = "";
let customerId = "";
let supplierId = "";
let a4CopierItemId = "";
let officeGroupId = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`Aarohan Regression Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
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
  primaryCatId = cats[0]!.id;

  const pcOffice = await createProfitCentre(scope, {
    code: "OFF-FAC",
    name: "Office & Facility Supplies",
    status: "active",
  });
  pcOfficeId = pcOffice.id;

  const pcInd = await createProfitCentre(scope, {
    code: "IND-CONS",
    name: "Industrial Consumables",
    status: "active",
  });
  pcIndustrialId = pcInd.id;

  const ccMkt = await createCostCentre(scope, {
    code: "MKT",
    name: "Marketing",
    type: "selling",
    defaultProfitCentreId: pcIndustrialId,
    status: "active",
  });
  ccMarketingId = ccMkt.id;

  const ccDelhi = await createCostCentre(scope, {
    code: "DEL-SLS",
    name: "Delhi Sales Team",
    type: "selling",
    defaultProfitCentreId: pcOfficeId,
    status: "active",
  });
  ccDelhiSalesId = ccDelhi.id;

  const ccAdm = await createCostCentre(scope, {
    code: "ADMIN",
    name: "Administration",
    type: "administration",
    status: "active",
  });
  ccAdminId = ccAdm.id;

  const ccParent = await createCostCentre(scope, {
    code: "NORTH",
    name: "North Region",
    type: "selling",
    status: "active",
  });
  ccBranchParentId = ccParent.id;

  const ccChild = await createCostCentre(scope, {
    code: "NORTH-NCR",
    name: "NCR Sub-Team",
    parentId: ccBranchParentId,
    type: "selling",
    status: "active",
  });
  ccBranchChildId = ccChild.id;

  const masters = await listAccountMasters(scope);
  const salesGrp = masters.find((g) => g.reservedKey === "sales_accounts")!;
  const purchGrp = masters.find((g) => g.reservedKey === "purchase_accounts")!;
  const indirectExpGrp = masters.find(
    (g) => g.reservedKey === "indirect_expenses",
  )!;
  const dutiesGrp = masters.find((g) => g.reservedKey === "duties_taxes")!;

  await updateAccountGroupAnalysisModes(scope, [
    {
      groupId: salesGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "mandatory",
    },
    {
      groupId: purchGrp.id,
      costCentreMode: "none",
      profitCentreMode: "mandatory",
    },
    {
      groupId: indirectExpGrp.id,
      costCentreMode: "mandatory",
      profitCentreMode: "optional",
    },
  ]);

  salesLedgerId = salesGrp.ledgers[0]!.id;
  purchaseLedgerId = purchGrp.ledgers[0]!.id;
  cgstInputLedgerId =
    dutiesGrp.ledgers.find((a) => /cgst/i.test(a.name))?.id ??
    (
      await createLedger(scope, {
        name: "Input CGST 9%",
        groupId: dutiesGrp.id,
      })
    ).id;
  adminExpLedgerId = (
    await createLedger(scope, {
      name: "Office Rent & Admin",
      groupId: indirectExpGrp.id,
    })
  ).id;

  const cust = await partyService.createParty(scope, "debtor", {
    name: `Aarohan Buyer ${stamp}`,
  });
  customerId = cust.accountId;

  const sup = await partyService.createParty(scope, "creditor", {
    name: `Aarohan Supplier ${stamp}`,
  });
  supplierId = sup.accountId;

  // Create Stock Group & Stock Item mapped to Office & Facility Supplies
  const [sg] = (await client`
    INSERT INTO stock_group (company_id, name, default_profit_centre_id)
    VALUES (${companyId}::uuid, 'Office Stationery', ${pcOfficeId}::uuid)
    RETURNING id::text
  `) as { id: string }[];
  officeGroupId = sg!.id;

  const [item] = (await client`
    INSERT INTO stock_item (company_id, name, stock_group_id, item_type, default_profit_centre_id)
    VALUES (${companyId}::uuid, 'A4 Copier Paper 75 GSM 500 Sheets', ${officeGroupId}::uuid, 'goods', ${pcOfficeId}::uuid)
    RETURNING id::text
  `) as { id: string }[];
  a4CopierItemId = item!.id;
});

afterAll(async () => {
  await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  await client.end({ timeout: 2 });
});

describe("Phase 5 Mandatory CC/PC Regression Suite", () => {
  it("Test 1: Aarohan Cancelled Sales & Amendment Chain nets strictly to ₹0.00 with zero 1->2->4 duplication", async () => {
    const rev1 = await withTenantTx(client, companyId, userId, async (tx) => {
      const v1 = await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "sales",
        voucherNumber: "TWCC/26-27/0001",
        date: "2026-12-05",
        partyName: "Aarohan Buyer",
        isInvoice: false,
        defaultProfitCentreId: pcOfficeId,
        lines: [
          {
            accountId: customerId,
            debit: "28500.00",
            credit: "0.00",
            isParty: true,
          },
          {
            accountId: salesLedgerId,
            debit: "0.00",
            credit: "28500.00",
            profitCentreId: pcOfficeId,
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccDelhiSalesId,
                costCentreName: "Delhi Sales Team",
                amount: "28500.00",
                sharePercent: "100.0000",
                shareBasis: "amount",
                source: "user",
              },
            ],
          },
        ],
      });

      // Verify exactly 1 allocation row on TWCC/26-27/0001
      const allocs1 = await tx.execute<{ id: string }>(sql`
        SELECT id::text FROM cost_centre_allocation
        WHERE company_id = ${companyId}::uuid AND voucher_id = ${v1.id}::uuid AND superseded_by IS NULL
      `);
      expect(allocs1.length).toBe(1);

      // Reverse TWCC/26-27/0001 cleanly
      const r1 = await reverseVoucher(
        tx,
        companyId,
        userId,
        v1.id,
        "Amendment 1",
        { date: "2026-12-06" },
      );
      return { v1, r1 };
    });

    // Verify mirror polarity on reversal allocation
    const revAllocs = await client`
      SELECT is_reversal, reversed_from_voucher_id::text, amount_paise
      FROM cost_centre_allocation
      WHERE company_id = ${companyId}::uuid AND voucher_id = ${rev1.r1.reversalVoucher.id}::uuid AND superseded_by IS NULL
    `;
    expect(revAllocs.length).toBe(1);
    expect(revAllocs[0]!.is_reversal).toBe(true);
    expect(revAllocs[0]!.reversed_from_voucher_id).toBe(rev1.v1.id);
    expect(Number(revAllocs[0]!.amount_paise)).toBe(2850000);

    // Check Dashboards & Masters Netting
    const ccs = await listCostCentres(scope);
    const delhiCc = ccs.find((c) => c.id === ccDelhiSalesId)!;
    expect(delhiCc.periodRevenue).toBe("0.00");
    expect(delhiCc.periodExpense).toBe("0.00");
    expect(delhiCc.netMargin).toBe("0.00");

    const pcs = await listProfitCentres(scope);
    const officePc = pcs.find((p) => p.id === pcOfficeId)!;
    expect(officePc.periodRevenue).toBe("0.00");
    expect(officePc.periodExpense).toBe("0.00");
    expect(officePc.netMargin).toBe("0.00");

    const recon = await verifyCpcGlReconciliation(scope);
    expect(recon.reconciled).toBe(true);
    expect(recon.variance).toBe("0.00");
  });

  it("Test 2: Inventory Purchase & Tax Isolation (PUR/26-27/0001) has CC=NULL, PC=Office & Facility Supplies, Unallocated=0", async () => {
    await txService.postFlow(scope, {
      flow: flowPurchase,
      date: "2026-12-08",
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      voucherNumber: "PUR/26-27/0001",
      reference: "INV-PUR-0001",
      dueDate: null,
      creditPeriodDays: null,
      items: [
        {
          key: "l1",
          accountId: purchaseLedgerId,
          stockItemId: a4CopierItemId,
          description: "A4 Copier Paper 75 GSM 500 Sheets",
          quantity: "1",
          rate: "146185.50",
          discount: "0.00",
          taxRateId: null,
          profitCentreId: pcOfficeId,
        },
      ],
      journal: [],
      amount: "0.00",
      stock: [],
      allocations: [],
    });

    // Also post a GST tax line to confirm Duties & Taxes are excluded from Unallocated count
    await withTenantTx(client, companyId, userId, async (tx) => {
      await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "journal",
        date: "2026-12-08",
        isInvoice: false,
        lines: [
          {
            accountId: cgstInputLedgerId,
            debit: "24963.50",
            credit: "0.00",
          },
          {
            accountId: supplierId,
            debit: "0.00",
            credit: "24963.50",
            isParty: true,
          },
        ],
      });
    });

    const widgets = await getCpcDashboardWidgets(scope);
    expect(widgets.unallocatedCount).toBe(0);
    expect(widgets.glReconciliation.reconciled).toBe(true);

    const purAllocs = await client`
      SELECT cca.id
      FROM cost_centre_allocation cca
      JOIN voucher v ON v.id = cca.voucher_id
      WHERE v.company_id = ${companyId}::uuid
        AND v.voucher_number = 'PUR/26-27/0001'
        AND cca.superseded_by IS NULL
    `;
    expect(purAllocs.length).toBe(0);
  });

  it("Test 3: Hierarchy Consolidation Without Double-Counting", async () => {
    await withTenantTx(client, companyId, userId, async (tx) => {
      await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "journal",
        date: "2026-12-09",
        isInvoice: false,
        lines: [
          {
            accountId: adminExpLedgerId,
            debit: "1000.00",
            credit: "0.00",
            profitCentreId: pcOfficeId,
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccBranchParentId,
                costCentreName: "North Region",
                amount: "1000.00",
                sharePercent: "100.0000",
                shareBasis: "amount",
                source: "user",
              },
            ],
          },
          {
            accountId: adminExpLedgerId,
            debit: "500.00",
            credit: "0.00",
            profitCentreId: pcOfficeId,
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccBranchChildId,
                costCentreName: "NCR Sub-Team",
                amount: "500.00",
                sharePercent: "100.0000",
                shareBasis: "amount",
                source: "user",
              },
            ],
          },
          {
            accountId: customerId,
            debit: "0.00",
            credit: "1500.00",
            isParty: true,
          },
        ],
      });
    });

    const summary = await runCpcReport(scope, "cc-summary");
    const parentRow = summary.rows.find((r) => r.id === ccBranchParentId)!;
    const childRow = summary.rows.find((r) => r.id === ccBranchChildId)!;
    expect(childRow.cells.rolledNetCost?.value).toBe("500.00");
    expect(parentRow.cells.directExpense?.value).toBe("1000.00");
    expect(parentRow.cells.rolledNetCost?.value).toBe("1500.00");
  });

  it("Test 4: Step-Down Overhead Allocation Cycle preserves Company EBIT & Reverses cleanly to ₹0.00", async () => {
    await withTenantTx(client, companyId, userId, async (tx) => {
      await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "journal",
        date: "2026-12-10",
        isInvoice: false,
        lines: [
          {
            accountId: adminExpLedgerId,
            debit: "10000.00",
            credit: "0.00",
            profitCentreId: pcOfficeId,
            costCentreAllocations: [
              {
                costCategoryId: primaryCatId,
                costCentreId: ccAdminId,
                costCentreName: "Administration",
                amount: "10000.00",
                sharePercent: "100.0000",
                shareBasis: "amount",
                source: "user",
              },
            ],
          },
          {
            accountId: customerId,
            debit: "0.00",
            credit: "10000.00",
            isParty: true,
          },
        ],
      });
    });

    const cycle = await createAllocationCycle(scope, {
      name: `Admin Step-Down ${stamp}`,
      senderCostCentreIds: [ccAdminId],
      allocationMethod: "step_down",
      receivers: [
        {
          costCentreId: ccMarketingId,
          driverType: "fixed_percent",
          weight: "40",
        },
        {
          costCentreId: ccDelhiSalesId,
          driverType: "fixed_percent",
          weight: "60",
        },
      ],
    });

    const run = await runAllocationCycle(scope, {
      cycleId: cycle.id,
      periodMonth: "2026-12",
      idempotencyKey: `stepdown-${stamp}`,
    });
    expect(run.totalAllocatedPaise).toBe(1000000);

    const reconDuring = await verifyCpcGlReconciliation(scope);
    expect(reconDuring.reconciled).toBe(true);

    await reverseAllocationCycleRun(scope, run.id, "Test cycle reversal");
    const reconAfter = await verifyCpcGlReconciliation(scope);
    expect(reconAfter.reconciled).toBe(true);
  });

  it("Test 5: DB Unique Index & Sum Trigger enforce zero-duplication and no over-allocation", async () => {
    const [vlRow] = (await client`
      SELECT vl.id::text AS line_id, v.id::text AS voucher_id, vl.debit::text AS amt
      FROM voucher_line vl
      JOIN voucher v ON v.id = vl.voucher_id
      WHERE v.company_id = ${companyId}::uuid
        AND vl.account_id = ${adminExpLedgerId}::uuid
        AND vl.debit = 10000.00
      LIMIT 1
    `) as { line_id: string; voucher_id: string; amt: string }[];

    // Attempt duplicate insert on same (voucher_line_id, category, centre, REAL)
    await expect(
      client`
        INSERT INTO cost_centre_allocation (
          company_id, voucher_id, voucher_line_id, cost_category_id,
          cost_centre_id, cost_centre_name, amount, amount_paise, posting_type
        ) VALUES (
          ${companyId}::uuid, ${vlRow!.voucher_id}::uuid, ${vlRow!.line_id}::uuid,
          ${primaryCatId}::uuid, ${ccAdminId}::uuid, 'Administration', 100.00, 10000, 'REAL'
        )
      `,
    ).rejects.toThrow();

    // Attempt over-allocation exceeding line amount on a different centre
    await expect(
      client`
        INSERT INTO cost_centre_allocation (
          company_id, voucher_id, voucher_line_id, cost_category_id,
          cost_centre_id, cost_centre_name, amount, amount_paise, posting_type
        ) VALUES (
          ${companyId}::uuid, ${vlRow!.voucher_id}::uuid, ${vlRow!.line_id}::uuid,
          ${primaryCatId}::uuid, ${ccDelhiSalesId}::uuid, 'Delhi Sales Team', 5000.00, 500000, 'REAL'
        )
      `,
    ).rejects.toThrow();
  });

  it("Test 6: Deterministic Dimension Resolution & AI Tier 0 Rule Bypass", async () => {
    const masters = await listAccountMasters(scope);
    const groupMap = new Map(
      masters.map((g) => [
        g.id,
        {
          id: g.id,
          name: g.name,
          parentId: g.parentId,
          nature: g.nature,
          reservedKey: g.reservedKey,
          costCentreMode: g.costCentreMode as "none" | "optional" | "mandatory",
          profitCentreMode: g.profitCentreMode as
            "none" | "optional" | "mandatory",
          defaultCostCentreId: g.defaultCostCentreId,
          defaultProfitCentreId: g.defaultProfitCentreId,
        },
      ]),
    );
    const purchGrp = masters.find(
      (g) => g.reservedKey === "purchase_accounts",
    )!;
    const purchAcc = purchGrp.ledgers.find((a) => a.id === purchaseLedgerId)!;

    // Purchase stock line: Item PC beats CC default PC, and CC = NULL (Marketing blocked)
    const res = resolveDimensionsForLine({
      voucherType: "purchase",
      ledger: {
        accountId: purchAcc.id,
        accountName: purchAcc.name,
        accountGroupId: purchGrp.id,
        nature: "expense",
        isParty: false,
        isSystem: purchAcc.isSystem,
        costCentreModeOverride: null,
        profitCentreModeOverride: null,
        defaultCostCentreId: null,
        defaultProfitCentreId: null,
      },
      groupMap,
      postingDate: "2026-12-10",
      itemDefaultProfitCentreId: pcOfficeId,
      costCentresById: new Map([
        [
          ccMarketingId,
          {
            id: ccMarketingId,
            name: "Marketing",
            status: "active",
            defaultProfitCentreId: pcIndustrialId,
          },
        ],
      ]),
      profitCentresById: new Map([
        [
          pcOfficeId,
          {
            id: pcOfficeId,
            name: "Office & Facility Supplies",
            status: "active",
          },
        ],
        [
          pcIndustrialId,
          {
            id: pcIndustrialId,
            name: "Industrial Consumables",
            status: "active",
          },
        ],
      ]),
    });

    expect(res.costCenterId).toBeNull();
    expect(res.profitCenterId).toBe(pcOfficeId);
    expect(res.profitCenterSource).toBe("STOCK_ITEM_MASTER");

    // Save learned rule -> Tier 0 hit with aiUsed = false
    await saveLearnedCpcRule(scope, {
      ruleName: "Rent to Admin",
      voucherType: "journal",
      accountId: adminExpLedgerId,
      costCentreId: ccAdminId,
      profitCentreId: pcOfficeId,
    });

    const intel = await inferLineCpcIntelligence(scope, {
      postingDate: "2026-12-10",
      flowId: "journal",
      accountId: adminExpLedgerId,
      allowAiFallback: true,
    });
    expect(intel.aiUsed).toBe(false);
    expect(intel.suggestion.costCentre?.id).toBe(ccAdminId);

    // Dry-run repair utility reports clean counts
    const dryRun = await auditAndRepairCpcAllocations(scope, { dryRun: true });
    expect(dryRun.duplicateAllocationsFound).toBe(0);
  });
});
