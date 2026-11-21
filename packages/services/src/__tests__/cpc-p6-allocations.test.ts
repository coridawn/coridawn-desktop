import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { createLedger, listAccountMasters } from "../accounts";
import {
  carryForwardSkfValues,
  createAllocationCycle,
  createCostCentre,
  createProfitCentre,
  createStatisticalKeyFigure,
  listAllocationCycleRuns,
  listCostCategories,
  listStatisticalKeyValues,
  previewAllocationCycle,
  reverseAllocationCycleRun,
  runAllocationCycle,
  runCpcReport,
  updateAccountGroupAnalysisModes,
  updateCpcSettings,
  upsertStatisticalKeyValues,
  verifyCpcGlReconciliation,
} from "../cpc";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS } from "../transactions/flows";

const client = createSql();
const stamp = Date.now();
const ownerId = `cpc-p6-owner-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

const txService = createTransactionService();
const flowAdjustment = ENTRY_FLOWS.find((f) => f.id === "adjustment")!;

let companyId = "";
let ownerScope: ReportScope;
let primaryCatId = "";
let ccAdminId = "";
let ccMfgId = "";
let ccSalesId = "";
let ccServiceId = "";
let pcMainId = "";

let rentLedgerId = "";
let salesLedgerId = "";
let cashLedgerId = "";

let skfSqFtId = "";
let cycleId = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC P6 Alloc Co ${stamp}`}, ${ownerId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = c!.id;
  ownerScope = { companyId, userId: ownerId, period };

  await client`
    INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
    VALUES (${companyId}::uuid, ${ownerId}, 'owner', true, NOW(), NOW())
  `;

  await withTenantTx(client, companyId, ownerId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });

  await updateCpcSettings(ownerScope, {
    costProfitCentresEnabled: true,
    trackCostCentres: true,
    trackProfitCentres: true,
    allowMultiCentreSplits: true,
    cpcApplyFromDate: "2026-04-01",
  });

  const cats = await listCostCategories(ownerScope);
  primaryCatId = cats.find((x) => x.isPrimary)!.id;

  ccAdminId = (
    await createCostCentre(ownerScope, {
      code: "ADMIN",
      name: "Admin HQ",
      categoryId: primaryCatId,
    })
  ).id;
  ccMfgId = (
    await createCostCentre(ownerScope, {
      code: "MFG",
      name: "Manufacturing",
      categoryId: primaryCatId,
    })
  ).id;
  ccSalesId = (
    await createCostCentre(ownerScope, {
      code: "SALES",
      name: "Sales",
      categoryId: primaryCatId,
    })
  ).id;
  ccServiceId = (
    await createCostCentre(ownerScope, {
      code: "SVC",
      name: "Service",
      categoryId: primaryCatId,
    })
  ).id;

  pcMainId = (
    await createProfitCentre(ownerScope, { code: "MAIN", name: "Main Branch" })
  ).id;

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
      name: "Factory & Office Rent P6",
      groupId: expGrp.id,
    })
  ).id;
  salesLedgerId = salesGrp.ledgers[0]!.id;
  cashLedgerId = cashGrp.ledgers[0]!.id;

  // Post ₹60,000 Admin Rent + ₹1,00,000 Sales Revenue in 2026-04
  await txService.postFlow(ownerScope, {
    flow: flowAdjustment,
    partyAccountId: "",
    cashAccountId: "",
    toAccountId: "",
    date: "2026-04-10",
    narration: "April HQ Rent",
    reference: "",
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [
      {
        accountId: rentLedgerId,
        debit: "60000.00",
        credit: "0.00",
        profitCentreId: pcMainId,
        costCentreAllocations: [{ costCentreId: ccAdminId }],
      },
      { accountId: cashLedgerId, debit: "0.00", credit: "60000.00" },
    ],
    amount: "0.00",
    allocations: [],
    stock: [],
  });

  await txService.postFlow(ownerScope, {
    flow: flowAdjustment,
    partyAccountId: "",
    cashAccountId: "",
    toAccountId: "",
    date: "2026-04-12",
    narration: "April Sales",
    reference: "",
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [
      { accountId: cashLedgerId, debit: "100000.00", credit: "0.00" },
      {
        accountId: salesLedgerId,
        debit: "0.00",
        credit: "100000.00",
        profitCentreId: pcMainId,
        costCentreAllocations: [{ costCentreId: ccSalesId }],
      },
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

describe("CPC Phase 6: Statistical Key Figures & Allocation Cycles", () => {
  it("runs golden Admin Rent test (₹60,000 split 3000/1000/500 Sq Ft -> 40000.00/13333.33/6666.67) with GL invariance & exact reconciliation", async () => {
    const skf = await createStatisticalKeyFigure(ownerScope, {
      code: "SQFT",
      name: "Floor Area",
      unit: "Sq Ft",
    });
    skfSqFtId = skf.id;

    await upsertStatisticalKeyValues(ownerScope, [
      {
        keyFigureId: skfSqFtId,
        costCentreId: ccMfgId,
        periodMonth: "2026-04",
        value: 3000,
      },
      {
        keyFigureId: skfSqFtId,
        costCentreId: ccSalesId,
        periodMonth: "2026-04",
        value: 1000,
      },
      {
        keyFigureId: skfSqFtId,
        costCentreId: ccServiceId,
        periodMonth: "2026-04",
        value: 500,
      },
    ]);

    const cf = await carryForwardSkfValues(ownerScope, "2026-04", "2026-05");
    expect(cf.copied).toBe(3);
    const mayVals = await listStatisticalKeyValues(ownerScope, {
      periodMonth: "2026-05",
    });
    expect(mayVals.length).toBe(3);

    const cycle = await createAllocationCycle(ownerScope, {
      name: "Admin Rent Cycle",
      senderCostCentreIds: [ccAdminId],
      receivers: [
        {
          costCentreId: ccMfgId,
          driverType: "key_figure",
          keyFigureId: skfSqFtId,
        },
        {
          costCentreId: ccSalesId,
          driverType: "key_figure",
          keyFigureId: skfSqFtId,
        },
        {
          costCentreId: ccServiceId,
          driverType: "key_figure",
          keyFigureId: skfSqFtId,
        },
      ],
    });
    cycleId = cycle.id;

    const preview = await previewAllocationCycle(
      ownerScope,
      cycleId,
      "2026-04",
    );
    expect(preview.totalPool).toBe("60000.00");
    expect(preview.transfers.map((t) => [t.toCostCentreId, t.amount])).toEqual([
      [ccMfgId, "40000.00"],
      [ccSalesId, "13333.33"],
      [ccServiceId, "6666.67"],
    ]);

    const glBefore = await client`
      SELECT id::text, account_id::text, debit::text, credit::text
      FROM voucher_line
      WHERE company_id = ${companyId}::uuid
      ORDER BY id
    `;

    const run1 = await runAllocationCycle(ownerScope, {
      cycleId,
      periodMonth: "2026-04",
      idempotencyKey: "golden-apr-1",
    });
    expect(run1.status).toBe("posted");
    expect(run1.totalAllocated).toBe("60000.00");

    // Idempotent retry MUST return exact same run with zero duplicate transfers
    const runRetry = await runAllocationCycle(ownerScope, {
      cycleId,
      periodMonth: "2026-04",
      idempotencyKey: "golden-apr-1",
    });
    expect(runRetry.id).toBe(run1.id);

    const glAfter = await client`
      SELECT id::text, account_id::text, debit::text, credit::text
      FROM voucher_line
      WHERE company_id = ${companyId}::uuid
      ORDER BY id
    `;
    expect(glAfter).toEqual(glBefore);

    const postSummary = await runCpcReport(ownerScope, "cc-summary", {
      allocationMode: "post_allocation",
    });
    const adminRow = postSummary.rows.find((r) => r.id === ccAdminId)!;
    const mfgRow = postSummary.rows.find((r) => r.id === ccMfgId)!;
    const salesRow = postSummary.rows.find((r) => r.id === ccSalesId)!;
    const svcRow = postSummary.rows.find((r) => r.id === ccServiceId)!;

    expect(adminRow.cells.directExpense!.value).toBe("60000.00");
    expect(adminRow.cells.allocatedOffset!.value).toBe("-60000.00");
    expect(adminRow.cells.rolledNetCost!.value).toBe("0.00");
    expect(mfgRow.cells.allocatedOffset!.value).toBe("40000.00");
    expect(salesRow.cells.allocatedOffset!.value).toBe("13333.33");
    expect(svcRow.cells.allocatedOffset!.value).toBe("6666.67");
    expect(postSummary.footer?.rolledNetPnl?.value).toBe("40000.00");

    const reconPost = await verifyCpcGlReconciliation(ownerScope, {
      allocationMode: "post_allocation",
    });
    expect(reconPost.reconciled).toBe(true);
    for (const c of reconPost.checks) {
      expect(c.diffPaise).toBe(0);
    }
  });

  it("rejects circular allocation graphs and zero total driver weights", async () => {
    await expect(
      createAllocationCycle(ownerScope, {
        name: "Circular Cycle",
        senderCostCentreIds: [ccMfgId],
        receivers: [{ costCentreId: ccAdminId, driverType: "equal" }],
      }),
    ).rejects.toThrow(/Circular allocation/i);

    // Post ₹5,000 in 2026-06 where no SQFT SKF values exist -> must fail with ZERO_ALLOCATION_DRIVER
    await txService.postFlow(ownerScope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-06-05",
      narration: "June HQ Rent",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: rentLedgerId,
          debit: "5000.00",
          credit: "0.00",
          profitCentreId: pcMainId,
          costCentreAllocations: [{ costCentreId: ccAdminId }],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "5000.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    await expect(
      previewAllocationCycle(ownerScope, cycleId, "2026-06"),
    ).rejects.toThrow(/driver weight is zero/i);
  });

  it("computes incremental delta for backdated entries and restores balances on reversal", async () => {
    // Backdated ₹15,000 posted into Admin HQ during 2026-04 AFTER initial ₹60,000 allocation
    await txService.postFlow(ownerScope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-28",
      narration: "Backdated April Utilities",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: rentLedgerId,
          debit: "15000.00",
          credit: "0.00",
          profitCentreId: pcMainId,
          costCentreAllocations: [{ costCentreId: ccAdminId }],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "15000.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const deltaPreview = await previewAllocationCycle(
      ownerScope,
      cycleId,
      "2026-04",
    );
    expect(deltaPreview.totalPool).toBe("15000.00");

    const run2 = await runAllocationCycle(ownerScope, {
      cycleId,
      periodMonth: "2026-04",
      idempotencyKey: "golden-apr-delta-2",
    });
    expect(run2.totalAllocated).toBe("15000.00");

    // Total cumulative Admin HQ net cost after both runs is strictly ₹0.00
    const postBoth = await runCpcReport(ownerScope, "cc-summary", {
      allocationMode: "post_allocation",
    });
    const adminAfter = postBoth.rows.find((r) => r.id === ccAdminId)!;
    expect(adminAfter.cells.rolledNetCost!.value).toBe("0.00");

    // Reverse both runs -> restores full ₹75,000 direct cost cleanly onto Admin HQ
    const allRuns = await listAllocationCycleRuns(ownerScope, {
      periodMonth: "2026-04",
    });
    for (const r of allRuns.filter((x) => x.status === "posted")) {
      const rev = await reverseAllocationCycleRun(
        ownerScope,
        r.id,
        "Test restoration check",
      );
      expect(rev.status).toBe("reversed");
    }

    const postRev = await runCpcReport(ownerScope, "cc-summary", {
      allocationMode: "post_allocation",
    });
    const adminRestored = postRev.rows.find((r) => r.id === ccAdminId)!;
    const mfgRestored = postRev.rows.find((r) => r.id === ccMfgId)!;
    expect(adminRestored.cells.allocatedOffset!.value).toBe("0.00");
    expect(adminRestored.cells.rolledNetCost!.value).toBe("75000.00");
    expect(mfgRestored.cells.allocatedOffset!.value).toBe("0.00");
  });
});
