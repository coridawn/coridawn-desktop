import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createLedger, listAccountMasters } from "../accounts";
import {
  createCostCategory,
  createCostCentre,
  createProfitCentre,
  getCpcDashboardWidgets,
  listCostCategories,
  runCpcReport,
  updateAccountGroupAnalysisModes,
  updateCpcSettings,
  verifyCpcGlReconciliation,
} from "../cpc";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS } from "../transactions/flows";

const client = createSql();
const stamp = Date.now();
const ownerId = `cpc-p4-owner-${stamp}`;
const restrictedUserId = `cpc-p4-mgr-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

const txService = createTransactionService();
const flowAdjustment = ENTRY_FLOWS.find((f) => f.id === "adjustment")!;

let companyId = "";
let ownerScope: ReportScope;
let restrictedScope: ReportScope;

let primaryCatId = "";
let projectCatId = "";
let ccParentAdminId = "";
let ccChildItId = "";
let ccSalesId = "";
let ccProjXId = "";
let pcNorthId = "";
let pcSouthId = "";

let rentLedgerId = "";
let salaryLedgerId = "";
let salesLedgerId = "";
let cashLedgerId = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC P4 Test Co ${stamp}`}, ${ownerId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = c!.id;
  ownerScope = { companyId, userId: ownerId, period };
  restrictedScope = { companyId, userId: restrictedUserId, period };

  await client`
    INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
    VALUES
      (${companyId}::uuid, ${ownerId}, 'owner', true, NOW(), NOW()),
      (${companyId}::uuid, ${restrictedUserId}, 'staff', true, NOW(), NOW())
  `;

  await withTenantTx(client, companyId, ownerId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });

  await updateCpcSettings(ownerScope, {
    costProfitCentresEnabled: true,
    trackCostCentres: true,
    trackProfitCentres: true,
    trackCostCategories: true,
    allowMultiCentreSplits: true,
    cpcApplyFromDate: "2026-04-01",
  });

  const cats = await listCostCategories(ownerScope);
  primaryCatId = cats.find((x) => x.isPrimary)!.id;
  projectCatId = (
    await createCostCategory(ownerScope, { code: "PRJ", name: "Projects" })
  ).id;

  ccParentAdminId = (
    await createCostCentre(ownerScope, {
      code: "ADMIN",
      name: "Admin HQ",
      categoryId: primaryCatId,
    })
  ).id;
  ccChildItId = (
    await createCostCentre(ownerScope, {
      parentId: ccParentAdminId,
      code: "ADMIN-IT",
      name: "IT Support",
      categoryId: primaryCatId,
    })
  ).id;
  ccSalesId = (
    await createCostCentre(ownerScope, {
      code: "SALES",
      name: "Field Sales",
      categoryId: primaryCatId,
    })
  ).id;
  ccProjXId = (
    await createCostCentre(ownerScope, {
      code: "PX",
      name: "Project X",
      categoryId: projectCatId,
    })
  ).id;

  pcNorthId = (
    await createProfitCentre(ownerScope, {
      code: "NORTH",
      name: "North Branch",
    })
  ).id;
  pcSouthId = (
    await createProfitCentre(ownerScope, {
      code: "SOUTH",
      name: "South Branch",
    })
  ).id;

  // Give restrictedUserId view-only access to ccSalesId and pcNorthId ONLY
  await client`
    INSERT INTO user_analysis_access (company_id, user_id, dimension, centre_id, can_view, can_post)
    VALUES
      (${companyId}::uuid, ${restrictedUserId}, 'cost_centre', ${ccSalesId}::uuid, true, false),
      (${companyId}::uuid, ${restrictedUserId}, 'profit_centre', ${pcNorthId}::uuid, true, false)
  `;

  const groups = await listAccountMasters(ownerScope);
  const expGrp = groups.find((g) => g.reservedKey === "indirect_expenses")!;
  const salesGrp = groups.find((g) => g.reservedKey === "sales_accounts")!;
  const cashGrp = groups.find((g) => g.reservedKey === "cash_in_hand")!;

  await updateAccountGroupAnalysisModes(ownerScope, [
    {
      groupId: expGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
    {
      groupId: salesGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
  ]);

  rentLedgerId = (
    await createLedger(ownerScope, {
      name: "Office Rent P4",
      groupId: expGrp.id,
    })
  ).id;
  salaryLedgerId = (
    await createLedger(ownerScope, {
      name: "Staff Salaries P4",
      groupId: expGrp.id,
    })
  ).id;
  salesLedgerId = salesGrp.ledgers[0]!.id;
  cashLedgerId = cashGrp.ledgers[0]!.id;

  // Post 1: Revenue ₹1,00,000 -> North Branch (₹70,000) & South Branch (₹30,000)
  await txService.postFlow(ownerScope, {
    flow: flowAdjustment,
    partyAccountId: "",
    cashAccountId: "",
    toAccountId: "",
    date: "2026-04-05",
    narration: "Branch Revenue",
    reference: "",
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [
      { accountId: cashLedgerId, debit: "100000.00", credit: "0.00" },
      {
        accountId: salesLedgerId,
        debit: "0.00",
        credit: "70000.00",
        profitCentreId: pcNorthId,
        costCentreAllocations: [{ costCentreId: ccSalesId }],
      },
      {
        accountId: salesLedgerId,
        debit: "0.00",
        credit: "30000.00",
        profitCentreId: pcSouthId,
        costCentreAllocations: [{ costCentreId: ccSalesId }],
      },
    ],
    amount: "0.00",
    allocations: [],
    stock: [],
  });

  // Post 2: Direct expenses on Admin HQ (₹20,000) & child IT Support (₹10,000), plus Project X
  await txService.postFlow(ownerScope, {
    flow: flowAdjustment,
    partyAccountId: "",
    cashAccountId: "",
    toAccountId: "",
    date: "2026-04-10",
    narration: "Admin & IT expenses",
    reference: "",
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [
      {
        accountId: rentLedgerId,
        debit: "20000.00",
        credit: "0.00",
        profitCentreId: pcNorthId,
        costCentreAllocations: [
          { costCategoryId: primaryCatId, costCentreId: ccParentAdminId },
          { costCategoryId: projectCatId, costCentreId: ccProjXId },
        ],
      },
      {
        accountId: salaryLedgerId,
        debit: "10000.00",
        credit: "0.00",
        profitCentreId: pcSouthId,
        costCentreAllocations: [
          { costCategoryId: primaryCatId, costCentreId: ccChildItId },
        ],
      },
      { accountId: cashLedgerId, debit: "0.00", credit: "30000.00" },
    ],
    amount: "0.00",
    allocations: [],
    stock: [],
  });

  // Post 3: Unallocated expense ₹5,000 (tests Unallocated reconciling into GL!)
  await txService.postFlow(ownerScope, {
    flow: flowAdjustment,
    partyAccountId: "",
    cashAccountId: "",
    toAccountId: "",
    date: "2026-04-15",
    narration: "Unallocated travel",
    reference: "",
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [
      { accountId: salaryLedgerId, debit: "5000.00", credit: "0.00" },
      { accountId: cashLedgerId, debit: "0.00", credit: "5000.00" },
    ],
    amount: "0.00",
    allocations: [],
    stock: [],
  });
});

afterAll(async () => {
  await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  await client.end();
});

describe("CPC Phase 4: Unified 10 Reports, GL Reconciliation & Dashboard Widgets", () => {
  it("runs all 10 CPC reports without errors and avoids hierarchy double-counting", async () => {
    const ids = [
      "cc-summary",
      "cc-pnl",
      "cc-breakup",
      "cc-voucher-register",
      "pc-pnl",
      "pc-comparison",
      "pc-breakup",
      "pc-cc-cross",
      "cpc-unallocated",
      "cpc-gl-reconciliation",
    ] as const;

    for (const id of ids) {
      const rep = await runCpcReport(ownerScope, id, {}, client);
      expect(rep.reportId).toBe(id);
      expect(rep.columns.length).toBeGreaterThan(0);
    }

    const summary = await runCpcReport(ownerScope, "cc-summary", {}, client);
    const parentRow = summary.rows.find((r) => r.id === ccParentAdminId)!;
    const childRow = summary.rows.find((r) => r.id === ccChildItId)!;
    // Parent direct = 20,000.00, rolled up with child IT (10,000.00) = 30,000.00
    expect(parentRow.cells.directExpense!.value).toBe("20000.00");
    expect(parentRow.cells.rolledNetCost!.value).toBe("30000.00");
    expect(childRow.cells.rolledNetCost!.value).toBe("10000.00");
    // Total footer net P&L effect MUST equal +65,000.00 (100,000 sales - 35,000 expenses), NEVER double-counting child!
    expect(summary.footer?.rolledNetPnl?.value).toBe("65000.00");
  });

  it("proves SUM(centres) + Unallocated === GL P&L Net to the exact paisa (diffPaise === 0)", async () => {
    const recon = await verifyCpcGlReconciliation(ownerScope, {}, client);
    expect(recon.glIncomePaise).toBe(10000000);
    expect(recon.glExpensePaise).toBe(3500000);
    expect(recon.glNetProfitPaise).toBe(6500000);
    expect(recon.reconciled).toBe(true);
    expect(recon.checks.length).toBeGreaterThanOrEqual(3);
    for (const chk of recon.checks) {
      expect(chk.diffPaise).toBe(0);
      expect(chk.reconciled).toBe(true);
    }
  });

  it("respects Pre-allocation vs Post-allocation toggle while keeping company total invariant", async () => {
    const [cycleRow] = (await client`
      INSERT INTO allocation_cycle (company_id, name, version, sender_cost_centre_ids, receivers)
      VALUES (
        ${companyId}::uuid,
        'Test P4 Reclass',
        1,
        ${JSON.stringify([ccParentAdminId])}::jsonb,
        '[]'::jsonb
      )
      RETURNING id::text
    `) as Array<{ id: string }>;

    const [runRow] = (await client`
      INSERT INTO allocation_cycle_run (company_id, cycle_id, period_month, status, total_allocated_paise, run_by)
      VALUES (${companyId}::uuid, ${cycleRow!.id}::uuid, '2026-04', 'posted', 500000, ${ownerId})
      RETURNING id::text
    `) as Array<{ id: string }>;

    await client`
      INSERT INTO cost_reclassification (company_id, run_id, from_cost_centre_id, to_cost_centre_id, amount_paise, period_month, effective_date)
      VALUES (${companyId}::uuid, ${runRow!.id}::uuid, ${ccParentAdminId}::uuid, ${ccSalesId}::uuid, 500000, '2026-04', '2026-04-30')
    `;

    const pre = await runCpcReport(
      ownerScope,
      "cc-summary",
      { allocationMode: "pre_allocation" },
      client,
    );
    const post = await runCpcReport(
      ownerScope,
      "cc-summary",
      { allocationMode: "post_allocation" },
      client,
    );

    const preSales = pre.rows.find((r) => r.id === ccSalesId)!;
    const postSales = post.rows.find((r) => r.id === ccSalesId)!;
    expect(preSales.cells.allocatedOffset!.value).toBe("0.00");
    expect(postSales.cells.allocatedOffset!.value).toBe("5000.00");

    // Company grand total MUST remain exact GL P&L (+65,000.00) in BOTH pre and post allocation modes
    expect(pre.footer?.rolledNetPnl?.value).toBe("65000.00");
    expect(post.footer?.rolledNetPnl?.value).toBe("65000.00");
  });

  it("enforces user_analysis_access scoping and returns dashboard widgets cleanly", async () => {
    const scopedSummary = await runCpcReport(
      restrictedScope,
      "cc-summary",
      {},
      client,
    );
    expect(scopedSummary.restrictedScope).toBe(true);
    expect(scopedSummary.rows.map((r) => r.id)).toEqual([ccSalesId]);

    const scopedPc = await runCpcReport(restrictedScope, "pc-pnl", {}, client);
    expect(scopedPc.restrictedScope).toBe(true);
    expect(scopedPc.rows.every((r) => r.id === pcNorthId)).toBe(true);

    const widgets = await getCpcDashboardWidgets(ownerScope, client);
    expect(widgets.enabled).toBe(true);
    expect(widgets.unallocatedCount).toBe(1);
    expect(widgets.unallocatedAmount).toBe("5000.00");
    expect(widgets.topProfitCentres.length).toBe(2);
    expect(widgets.topCostCentres.length).toBeGreaterThan(0);
    expect(widgets.latestCycleRun?.cycleName).toBe("Test P4 Reclass");
  });

  it("includes unallocated-CC lines in pc-cc-cross matrix so totals match GL P&L and blocks unallocated leaks in restricted pc-breakup", async () => {
    const matrix = await runCpcReport(
      ownerScope,
      "pc-cc-cross",
      { allocationMode: "post_allocation" },
      client,
    );
    expect(matrix.rows.some((r) => r.id === "__unallocated_cc__")).toBe(true);
    expect(matrix.footer?.rowTotal?.value).toBe("65000.00");

    const restrictedBreakup = await runCpcReport(
      restrictedScope,
      "pc-breakup",
      {},
      client,
    );
    expect(restrictedBreakup.restrictedScope).toBe(true);
    expect(
      restrictedBreakup.rows.every(
        (r) => r.cells.profitCentre?.text !== "Unallocated",
      ),
    ).toBe(true);

    const restrictedMom = await runCpcReport(
      restrictedScope,
      "pc-comparison",
      { comparisonMode: "mom" },
      client,
    );
    expect(restrictedMom.rows.map((r) => r.id)).toEqual([pcNorthId]);
  });
});
