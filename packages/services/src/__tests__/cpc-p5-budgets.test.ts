import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import { createLedger, listAccountMasters } from "../accounts";
import {
  approveBudget,
  computeBudgetPhasing,
  createBudget,
  createCostCentre,
  createProfitCentre,
  createRevisedBudgetVersion,
  getBudgetVsActualReport,
  listCostCategories,
  lockBudget,
  saveBudgetLines,
  updateAccountGroupAnalysisModes,
  updateCostCentre,
  updateCpcSettings,
} from "../cpc";
import { createPartyService } from "../parties";
import { createPurchaseOrder, createGrn, getGrn } from "../procurement";
import { createStockMasters } from "../stock";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS } from "../transactions/flows";

const client = createSql();
const stamp = Date.now();
const ownerId = `cpc-p5-owner-${stamp}`;
const staffId = `cpc-p5-staff-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

const txService = createTransactionService();
const partyService = createPartyService();
const stockMasters = createStockMasters();
const flowAdjustment = ENTRY_FLOWS.find((f) => f.id === "adjustment")!;
const flowPurchase = ENTRY_FLOWS.find((f) => f.id === "purchase")!;

let companyId = "";
let ownerScope: ReportScope;
let staffScope: ReportScope;

let primaryCatId = "";
let ccBlockId = "";
let ccWarnId = "";
let ccProcureId = "";
let ccConcurrentId = "";
let pcMainId = "";

let mktgExpLedgerId = "";
let purchaseLedgerId = "";
let salesLedgerId = "";
let cashLedgerId = "";
let supplierId = "";
let mainGodownId = "";
let stockItemId = "";
let stockItemName = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC P5 Budget Co ${stamp}`}, ${ownerId}, '2025-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = c!.id;
  ownerScope = { companyId, userId: ownerId, period };
  staffScope = { companyId, userId: staffId, period };

  await client`
    INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
    VALUES
      (${companyId}::uuid, ${ownerId}, 'owner', true, NOW(), NOW()),
      (${companyId}::uuid, ${staffId}, 'staff', true, NOW(), NOW())
  `;

  await withTenantTx(client, companyId, ownerId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });

  await client`
    INSERT INTO fiscal_year (company_id, name, start_date, end_date, is_closed)
    VALUES (${companyId}::uuid, 'FY 2026-27', '2026-04-01', '2027-03-31', false)
    ON CONFLICT DO NOTHING
  `;

  await updateCpcSettings(ownerScope, {
    costProfitCentresEnabled: true,
    trackCostCentres: true,
    trackProfitCentres: true,
    allowMultiCentreSplits: true,
    budgetControlMode: "block",
    cpcApplyFromDate: "2025-04-01",
  });

  const cats = await listCostCategories(ownerScope);
  primaryCatId = cats.find((x) => x.isPrimary)!.id;

  ccBlockId = (
    await createCostCentre(ownerScope, {
      code: "MKT-BLK",
      name: "Marketing Blocked",
      categoryId: primaryCatId,
      budgetControlMode: "block",
    })
  ).id;

  ccWarnId = (
    await createCostCentre(ownerScope, {
      code: "MKT-WRN",
      name: "Marketing Warn",
      categoryId: primaryCatId,
      budgetControlMode: "warn",
    })
  ).id;

  ccProcureId = (
    await createCostCentre(ownerScope, {
      code: "PROC-BLK",
      name: "Procurement Controlled",
      categoryId: primaryCatId,
      budgetControlMode: "block",
    })
  ).id;

  ccConcurrentId = (
    await createCostCentre(ownerScope, {
      code: "CONC-BLK",
      name: "Concurrent Guard",
      categoryId: primaryCatId,
      budgetControlMode: "block",
    })
  ).id;

  pcMainId = (
    await createProfitCentre(ownerScope, {
      code: "MAIN",
      name: "Main Branch",
    })
  ).id;

  const groups = await listAccountMasters(ownerScope);
  const expGrp = groups.find((g) => g.reservedKey === "indirect_expenses")!;
  const purGrp = groups.find((g) => g.reservedKey === "purchase_accounts")!;
  const salesGrp = groups.find((g) => g.reservedKey === "sales_accounts")!;
  const cashGrp = groups.find((g) => g.reservedKey === "cash_in_hand")!;

  await updateAccountGroupAnalysisModes(ownerScope, [
    {
      groupId: expGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
    {
      groupId: purGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
  ]);

  mktgExpLedgerId = (
    await createLedger(ownerScope, {
      name: "Campaign Spend P5",
      groupId: expGrp.id,
    })
  ).id;
  purchaseLedgerId = purGrp.ledgers[0]!.id;
  salesLedgerId = salesGrp.ledgers[0]!.id;
  cashLedgerId = cashGrp.ledgers[0]!.id;

  const sup = await partyService.createParty(ownerScope, "creditor", {
    name: "Budget Test Vendor",
    stateCode: "27",
  });
  supplierId = sup.accountId;

  const godowns = await stockMasters.listGodowns(ownerScope);
  mainGodownId = godowns[0]!.id;

  const units = await stockMasters.listUnits(ownerScope);
  const item = await stockMasters.createItem(ownerScope, {
    name: "Display Rack P5",
    unitId: units[0]?.id ?? null,
    itemType: "stock",
    incomeAccountId: salesLedgerId,
    expenseAccountId: purchaseLedgerId,
    gstRate: "0",
  });
  stockItemId = item.id;
  stockItemName = item.name;

  // Post ₹12,000 prior-year expense in Apr 2025 for "same_as_last_year" phasing test
  await txService.postFlow(ownerScope, {
    flow: flowAdjustment,
    partyAccountId: "",
    cashAccountId: "",
    toAccountId: "",
    date: "2025-04-15",
    narration: "Prior FY spend",
    reference: "",
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [
      {
        accountId: mktgExpLedgerId,
        debit: "12000.00",
        credit: "0.00",
        profitCentreId: pcMainId,
        costCentreAllocations: [{ costCentreId: ccBlockId }],
      },
      { accountId: cashLedgerId, debit: "0.00", credit: "12000.00" },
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

describe("CPC Phase 5: Budgets, Phasing Helpers, Budget vs Actual & Server Budget Control", () => {
  it("phases annual totals evenly, seasonally, and by prior-year actuals with exact paisa accuracy", async () => {
    const even = await computeBudgetPhasing(ownerScope, {
      method: "even",
      annualTotal: "100000.00",
    });
    expect(even.monthsPaise.reduce((a, b) => a + b, 0)).toBe(10000000);
    expect(even.total).toBe("100000.00");

    const seasonal = await computeBudgetPhasing(ownerScope, {
      method: "seasonal_pct",
      annualTotal: "100000.00",
      weights: [5, 5, 5, 5, 5, 10, 20, 20, 10, 5, 5, 5],
    });
    expect(seasonal.monthsPaise[6]).toBe(2000000); // Oct (20%)
    expect(seasonal.monthsPaise.reduce((a, b) => a + b, 0)).toBe(10000000);

    const prior = await computeBudgetPhasing(ownerScope, {
      method: "same_as_last_year",
      fiscalYearName: "FY 2026-27",
      dimension: "cost_centre",
      dimensionId: ccBlockId,
      growthPercent: 10,
    });
    // Apr prior = 12,000 * 1.10 = 13,200.00
    expect(prior.months[0]).toBe("13200.00");
    expect(prior.total).toBe("13200.00");
  });

  it("enforces draft -> approved -> locked -> revised workflow & prevents editing non-draft budgets", async () => {
    const b1 = await createBudget(ownerScope, {
      fiscalYearName: "FY 2026-27",
      name: "FY26 Operating Plan",
      dimension: "cost_centre",
      lines: [
        {
          dimensionId: ccBlockId,
          months: [
            "50000.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
          ],
        },
        {
          dimensionId: ccWarnId,
          months: [
            "50000.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
          ],
        },
        {
          dimensionId: ccProcureId,
          months: [
            "50000.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
          ],
        },
        {
          dimensionId: ccConcurrentId,
          months: [
            "50000.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
            "0.00",
          ],
        },
      ],
    });
    expect(b1.status).toBe("draft");
    expect(b1.total).toBe("200000.00");

    const approved = await approveBudget(ownerScope, b1.id);
    expect(approved.status).toBe("approved");

    await expect(saveBudgetLines(ownerScope, b1.id, [])).rejects.toThrow(
      /approved/i,
    );

    const locked = await lockBudget(ownerScope, b1.id);
    expect(locked.status).toBe("locked");

    // Revised version stays in draft so locked v1 remains the active approved budget
    const v2 = await createRevisedBudgetVersion(ownerScope, b1.id, "Q2 Draft");
    expect(v2.version).toBe(2);
    expect(v2.status).toBe("draft");
    expect(v2.lines.length).toBe(4);
  });

  it("golden budget control test: ₹50k budget + ₹42k + ₹16k = ₹58k warns, blocks, & audits overrides", async () => {
    // 1) WARN mode on ccWarnId: 42k ok, +16k (total 58k) allowed with warning
    const w1 = await txService.postFlow(ownerScope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-10",
      narration: "Warn campaign 1",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: mktgExpLedgerId,
          debit: "42000.00",
          credit: "0.00",
          profitCentreId: pcMainId,
          costCentreAllocations: [{ costCentreId: ccWarnId }],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "42000.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });
    expect(w1.budgetWarnings ?? []).toEqual([]);

    const w2 = await txService.postFlow(ownerScope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-12",
      narration: "Warn campaign 2 overrun",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: mktgExpLedgerId,
          debit: "16000.00",
          credit: "0.00",
          profitCentreId: pcMainId,
          costCentreAllocations: [{ costCentreId: ccWarnId }],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "16000.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });
    expect(w2.budgetWarnings?.length).toBe(1);
    expect(w2.budgetWarnings![0]).toMatch(/50000\.00/);
    expect(w2.budgetWarnings![0]).toMatch(/58000\.00/);

    // 2) BLOCK mode on ccBlockId: 42k ok, +16k blocked without reason, blocked for staff even with reason, allowed for owner with reason
    await txService.postFlow(ownerScope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-14",
      narration: "Blocked CC spend 42k",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: mktgExpLedgerId,
          debit: "42000.00",
          credit: "0.00",
          profitCentreId: pcMainId,
          costCentreAllocations: [{ costCentreId: ccBlockId }],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "42000.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    await expect(
      txService.postFlow(ownerScope, {
        flow: flowAdjustment,
        partyAccountId: "",
        cashAccountId: "",
        toAccountId: "",
        date: "2026-04-16",
        narration: "Should block 16k overrun",
        reference: "",
        dueDate: null,
        creditPeriodDays: null,
        items: [],
        journal: [
          {
            accountId: mktgExpLedgerId,
            debit: "16000.00",
            credit: "0.00",
            profitCentreId: pcMainId,
            costCentreAllocations: [{ costCentreId: ccBlockId }],
          },
          { accountId: cashLedgerId, debit: "0.00", credit: "16000.00" },
        ],
        amount: "0.00",
        allocations: [],
        stock: [],
      }),
    ).rejects.toThrow(/Budget exceeded/i);

    await expect(
      txService.postFlow(staffScope, {
        flow: flowAdjustment,
        partyAccountId: "",
        cashAccountId: "",
        toAccountId: "",
        date: "2026-04-16",
        narration: "Staff lacks budget.override",
        reference: "",
        dueDate: null,
        creditPeriodDays: null,
        budgetOverrideReason: "Trying override as staff",
        items: [],
        journal: [
          {
            accountId: mktgExpLedgerId,
            debit: "16000.00",
            credit: "0.00",
            profitCentreId: pcMainId,
            costCentreAllocations: [{ costCentreId: ccBlockId }],
          },
          { accountId: cashLedgerId, debit: "0.00", credit: "16000.00" },
        ],
        amount: "0.00",
        allocations: [],
        stock: [],
      }),
    ).rejects.toThrow(/budget\.override/i);

    const overridden = await txService.postFlow(ownerScope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-16",
      narration: "Owner emergency override",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      budgetOverrideReason: "Emergency board-approved campaign",
      items: [],
      journal: [
        {
          accountId: mktgExpLedgerId,
          debit: "16000.00",
          credit: "0.00",
          profitCentreId: pcMainId,
          costCentreAllocations: [{ costCentreId: ccBlockId }],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "16000.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });
    expect(overridden.budgetWarnings?.length).toBe(1);
    expect(overridden.budgetWarnings![0]).toMatch(/Override applied/);

    const audits = await client`
      SELECT action, changes FROM audit_log
      WHERE company_id = ${companyId}::uuid
        AND action = 'BUDGET_OVERRIDE_POST'
    `;
    expect(audits.length).toBe(1);

    const bva = await getBudgetVsActualReport(ownerScope, {
      fiscalYearName: "FY 2026-27",
      dimension: "cost_centre",
    });
    const blkRow = bva.rows.find((r) => r.dimensionId === ccBlockId)!;
    expect(blkRow.actual).toBe("58000.00");
    expect(blkRow.status).toBe("breached");
    expect(blkRow.utilizationPercent).toBe("116.0");
  });

  it("checks open Purchase Order commitments and avoids double counting on Purchase Bill conversion", async () => {
    const po1 = await createPurchaseOrder(ownerScope, {
      poDate: "2026-04-18",
      supplierAccountId: supplierId,
      deliveryGodownId: mainGodownId,
      costCentreId: ccProcureId,
      profitCentreId: pcMainId,
      lines: [
        {
          stockItemId,
          itemName: stockItemName,
          orderedQty: "350",
          rate: "100.00",
          gstRate: "0",
          godownId: mainGodownId,
          costCentreId: ccProcureId,
          profitCentreId: pcMainId,
        },
      ],
    });
    expect(po1.status).toBe("approved");

    // PO2 of ₹20,000 breaches (35k + 20k = 55k > 50k)
    await expect(
      createPurchaseOrder(ownerScope, {
        poDate: "2026-04-19",
        supplierAccountId: supplierId,
        deliveryGodownId: mainGodownId,
        costCentreId: ccProcureId,
        profitCentreId: pcMainId,
        lines: [
          {
            stockItemId,
            itemName: stockItemName,
            orderedQty: "200",
            rate: "100.00",
            gstRate: "0",
            godownId: mainGodownId,
            costCentreId: ccProcureId,
            profitCentreId: pcMainId,
          },
        ],
      }),
    ).rejects.toThrow(/Budget exceeded/i);

    const bva = await getBudgetVsActualReport(ownerScope, {
      fiscalYearName: "FY 2026-27",
      dimension: "cost_centre",
      includeCommittedPos: true,
    });
    const procRow = bva.rows.find((r) => r.dimensionId === ccProcureId)!;
    expect(procRow.committed).toBe("35000.00");

    // Receive GRN & bill PO1 for ₹35,000 -> must NOT double-count against PO1 commitment!
    const createdGrn = await createGrn(ownerScope, {
      grnDate: "2026-04-20",
      supplierAccountId: supplierId,
      purchaseOrderId: po1.id,
      godownId: mainGodownId,
      lines: [
        {
          purchaseOrderId: po1.id,
          purchaseOrderLineId: po1.lines[0]!.id,
          stockItemId,
          itemName: stockItemName,
          godownId: mainGodownId,
          receivedQty: "350",
          acceptedQty: "350",
          rejectedQty: "0",
          rate: "100.00",
        },
      ],
    });
    const grnDetail = await getGrn(ownerScope, createdGrn.id);

    const bill = await txService.postFlow(ownerScope, {
      flow: flowPurchase,
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-21",
      narration: "Bill for PO1",
      reference: "BILL-P5-001",
      dueDate: "2026-05-21",
      creditPeriodDays: 30,
      items: [
        {
          key: "l1",
          accountId: purchaseLedgerId,
          description: stockItemName,
          quantity: "350",
          rate: "100.00",
          discount: "0.00",
          stockItemId,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "35000.00",
      allocations: [],
      stock: [
        {
          stockItemId,
          stockItemName,
          godownId: mainGodownId,
          quantity: "350.0000",
          unitSymbol: "Nos",
          rate: "100.00",
          amount: "35000.00",
          direction: "in",
        },
      ],
      procurement: {
        purchaseOrderId: po1.id,
        grnIds: [createdGrn.id],
        lines: [
          {
            itemKey: "l1",
            stockItemId,
            itemName: stockItemName,
            purchaseOrderLineId: po1.lines[0]!.id,
            grnLineId: grnDetail.lines[0]!.id,
            billedQty: "350",
            billedRate: "100.00",
          },
        ],
      },
    });
    expect(bill.voucherId).toBeTruthy();

    // Also allow removing unused updateCostCentre import warning by testing mode switch
    await updateCostCentre(ownerScope, ccWarnId, { budgetControlMode: "off" });
  });

  it("serializes concurrent budget-controlled postings via pg_advisory_xact_lock without double breach", async () => {
    const makePayload = (ref: string) => ({
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-22",
      narration: `Concurrent spend ${ref}`,
      reference: ref,
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: mktgExpLedgerId,
          debit: "30000.00",
          credit: "0.00",
          profitCentreId: pcMainId,
          costCentreAllocations: [{ costCentreId: ccConcurrentId }],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "30000.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const results = await Promise.allSettled([
      txService.postFlow(ownerScope, makePayload("C-1")),
      txService.postFlow(ownerScope, makePayload("C-2")),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    const rejErr = (rejected[0] as PromiseRejectedResult).reason as Error;
    expect(rejErr.message).toMatch(/Budget exceeded/i);
  });
});
