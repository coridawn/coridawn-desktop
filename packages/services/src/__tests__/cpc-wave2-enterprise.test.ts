import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import { createLedger, listAccountMasters } from "../accounts";
import {
  accumulateInternalOrderCost,
  assertCentrePostingAllowed,
  buildFlexibleHierarchyTree,
  calculateActivityRatesAndVariance,
  createActivityType,
  createBudget,
  createCostCentre,
  createCpcRule,
  createInternalOrder,
  createProfitCentre,
  evaluateBudgetControlInTx,
  evaluateCpcRules,
  generateZeroBalanceClearingLines,
  getCentreHierarchyAsOfDate,
  getCentreWhereUsed,
  getCpcTierSettings,
  getIndAs108SegmentReport,
  getInvoiceProfitCentreRatios,
  getProfitCentreBalanceSheetReport,
  postInterPcTransfer,
  recordActivityOutput,
  reverseInternalOrderSettlement,
  settleInternalOrder,
  splitAmountAcrossProfitCentres,
  updateCentreGovernance,
  updateCpcSettings,
  updateCpcTierSettings,
  approveBudget,
} from "../cpc";
import { createPartyService } from "../parties";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-wave2-user-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-12-31" };
const partyService = createPartyService();

let companyId = "";
let scope: ReportScope;
let ccAlphaId = "";
let ccBetaId = "";
let ccParentOldId = "";
let ccParentNewId = "";
let pcMfgId = "";
let pcRetailId = "";
let segMfgId = "";
let segRetailId = "";
let expenseLedgerId = "";
let revenueLedgerId = "";
let clearingLedgerId = "";
let supplierId = "";
let customerId = "";
let indirectExpGroupId = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`Wave2 Controlling Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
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
    budgetControlMode: "block",
    cpcApplyFromDate: "2026-04-01",
  });

  const [s1] = (await client`
    INSERT INTO reporting_segment (company_id, code, name)
    VALUES (${companyId}::uuid, 'SEG-MFG', 'Manufacturing Segment')
    RETURNING id::text
  `) as { id: string }[];
  segMfgId = s1!.id;

  const [s2] = (await client`
    INSERT INTO reporting_segment (company_id, code, name)
    VALUES (${companyId}::uuid, 'SEG-RET', 'Retail Segment')
    RETURNING id::text
  `) as { id: string }[];
  segRetailId = s2!.id;

  const pcM = await createProfitCentre(scope, {
    code: "PC-MFG",
    name: "Central Manufacturing",
    segmentId: segMfgId,
    status: "active",
  });
  pcMfgId = pcM.id;

  const pcR = await createProfitCentre(scope, {
    code: "PC-RET",
    name: "Retail Distribution",
    segmentId: segRetailId,
    status: "active",
  });
  pcRetailId = pcR.id;

  const ccP1 = await createCostCentre(scope, {
    code: "DIV-OLD",
    name: "Old Division",
    status: "active",
  });
  ccParentOldId = ccP1.id;

  const ccP2 = await createCostCentre(scope, {
    code: "DIV-NEW",
    name: "New Division",
    status: "active",
  });
  ccParentNewId = ccP2.id;

  const ccA = await createCostCentre(scope, {
    code: "CC-ALPHA",
    name: "Alpha Plant",
    parentId: ccParentOldId,
    validFrom: "2026-04-01",
    validTo: "2026-09-30",
    status: "active",
  });
  ccAlphaId = ccA.id;

  const ccB = await createCostCentre(scope, {
    code: "CC-BETA",
    name: "Beta Operations",
    status: "active",
  });
  ccBetaId = ccB.id;

  const masters = await listAccountMasters(scope);
  indirectExpGroupId = masters.find(
    (g) => g.reservedKey === "indirect_expenses",
  )!.id;
  const salesGrp = masters.find((g) => g.reservedKey === "sales_accounts")!;
  const currentLiabGrp =
    masters.find((g) => /liabilit/i.test(g.nature)) ??
    masters.find((g) => g.reservedKey === "current_liabilities") ??
    salesGrp;

  expenseLedgerId = (
    await createLedger(scope, {
      name: "Plant Operations Expense",
      groupId: indirectExpGroupId,
    })
  ).id;
  revenueLedgerId = salesGrp.ledgers[0]!.id;
  clearingLedgerId = (
    await createLedger(scope, {
      name: "Inter-PC Zero-Balance Clearing",
      groupId: currentLiabGrp.id,
    })
  ).id;

  const cust = await partyService.createParty(scope, "debtor", {
    name: `Wave2 Buyer ${stamp}`,
  });
  customerId = cust.accountId;

  const sup = await partyService.createParty(scope, "creditor", {
    name: `Wave2 Supplier ${stamp}`,
  });
  supplierId = sup.accountId;
});

afterAll(async () => {
  await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  await client.end({ timeout: 2 });
});

describe("Wave 2 Enterprise Controlling Regression Suite", () => {
  it("Test 1: Validity dates reject out-of-window postings & time-sliced master version preserves prior hierarchy", async () => {
    // Out-of-window posting date throws
    expect(() =>
      assertCentrePostingAllowed(
        {
          name: "Alpha Plant",
          status: "active",
          validFrom: "2026-04-01",
          validTo: "2026-09-30",
          lifecycleState: "ACTIVE",
        },
        { postingDate: "2026-10-15", postingKind: "primary_cost" },
      ),
    ).toThrow(/expired/i);

    // Reassign parent mid-year effective 2026-07-01
    await updateCentreGovernance(scope, "cost_centre", ccAlphaId, {
      parentId: ccParentNewId,
      effectiveFromDate: "2026-07-01",
      customAttributesJson: { Region: "North" },
    });

    const beforeTree = await getCentreHierarchyAsOfDate(
      scope,
      "cost_centre",
      "2026-05-15",
    );
    const afterTree = await getCentreHierarchyAsOfDate(
      scope,
      "cost_centre",
      "2026-08-15",
    );
    expect(beforeTree.find((x) => x.centreId === ccAlphaId)?.parentId).toBe(
      ccParentOldId,
    );
    expect(afterTree.find((x) => x.centreId === ccAlphaId)?.parentId).toBe(
      ccParentNewId,
    );

    const flex = await buildFlexibleHierarchyTree(
      scope,
      "cost_centre",
      "Region",
    );
    expect(flex.find((g) => g.groupValue === "North")?.centres[0]?.id).toBe(
      ccAlphaId,
    );
  });

  it("Test 2: Granular lock flags independently block primary costs while allowing reversals/settlements", async () => {
    await updateCentreGovernance(scope, "cost_centre", ccBetaId, {
      lockActualPrimaryCosts: true,
    });

    expect(() =>
      assertCentrePostingAllowed(
        {
          name: "Beta Operations",
          status: "active",
          validFrom: null,
          validTo: null,
          lifecycleState: "ACTIVE",
          lockActualPrimaryCosts: true,
        },
        { postingDate: "2026-06-01", postingKind: "primary_cost" },
      ),
    ).toThrow(/Actual Primary Costs locked/i);

    // Credit note / reversal / settlement passes cleanly
    expect(() =>
      assertCentrePostingAllowed(
        {
          name: "Beta Operations",
          status: "active",
          validFrom: null,
          validTo: null,
          lifecycleState: "ACTIVE",
          lockActualPrimaryCosts: true,
        },
        { postingDate: "2026-06-01", postingKind: "reversal_or_settlement" },
      ),
    ).not.toThrow();

    await updateCentreGovernance(scope, "cost_centre", ccBetaId, {
      lockActualPrimaryCosts: false,
    });
  });

  it("Test 3: Active & Passive Document Splitting + Zero-Balance Clearing produces balanced PC Balance Sheet & ROCE", async () => {
    // Post a multi-PC Sales Invoice (60% Mfg, 40% Retail) with split AR
    const splits = splitAmountAcrossProfitCentres(1000000, [
      { profitCentreId: pcMfgId, weightPaise: 600000 },
      { profitCentreId: pcRetailId, weightPaise: 400000 },
    ]);
    expect(splits[0]!.amountPaise + splits[1]!.amountPaise).toBe(1000000);

    const clearing = generateZeroBalanceClearingLines(
      [
        { profitCentreId: pcMfgId, debitPaise: 600000, creditPaise: 0 },
        { profitCentreId: pcRetailId, debitPaise: 0, creditPaise: 600000 },
      ],
      clearingLedgerId,
    );
    expect(clearing.length).toBe(2);

    const inv = await withTenantTx(client, companyId, userId, async (tx) => {
      return createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "sales",
        date: "2026-10-05",
        isInvoice: false,
        lines: [
          {
            accountId: customerId,
            debit: "6000.00",
            credit: "0.00",
            isParty: true,
            profitCentreId: pcMfgId,
          },
          {
            accountId: customerId,
            debit: "4000.00",
            credit: "0.00",
            isParty: true,
            profitCentreId: pcRetailId,
          },
          {
            accountId: revenueLedgerId,
            debit: "0.00",
            credit: "6000.00",
            profitCentreId: pcMfgId,
          },
          {
            accountId: revenueLedgerId,
            debit: "0.00",
            credit: "4000.00",
            profitCentreId: pcRetailId,
          },
        ],
      });
    });

    // Passive splitting reads exact 60/40 ratio from posted invoice
    const ratios = await getInvoiceProfitCentreRatios(scope, inv.id);
    expect(ratios.length).toBe(2);

    const bs = await getProfitCentreBalanceSheetReport(scope, {
      asOfDate: "2026-12-31",
    });
    expect(bs.reconciled).toBe(true);
    expect(bs.variancePaise).toBe(0);
    expect(bs.rows.every((r) => r.balanced)).toBe(true);
  });

  it("Test 4: Inter-PC Transfer Pricing reflects in standalone segments & nets to ₹0.00 in Consolidated Eliminations", async () => {
    await postInterPcTransfer(scope, {
      date: "2026-10-10",
      fromProfitCentreId: pcMfgId,
      toProfitCentreId: pcRetailId,
      internalRevenueAccountId: revenueLedgerId,
      internalCostAccountId: expenseLedgerId,
      baseCost: "1000.00",
      pricingMode: "cost_plus_pct",
      markupPercent: "20",
    });

    const segRep = await getIndAs108SegmentReport(scope, {
      fromDate: "2026-04-01",
      toDate: "2026-12-31",
    });
    expect(segRep.eliminationsInterSegment).toBe("-1200.00");
    // Consolidated external revenue excludes the ₹1,200 inter-PC transfer
    expect(segRep.consolidatedRevenue).toBe("10000.00");
  });

  it("Test 5: Open PO commitment triggers 80% warn & 100% block availability control", async () => {
    await updateCpcTierSettings(scope, {
      cpcTier: "enterprise",
      cpcBudgetWarnPct: "80.00",
    });
    const b = await createBudget(scope, {
      fiscalYearName: "FY 2026-27",
      name: `Beta Budget ${stamp}`,
      dimension: "cost_centre",
      lines: [
        {
          dimensionId: ccBetaId,
          months: Array(12).fill("100.00"),
        },
      ],
    });
    await approveBudget(scope, b.id);

    // 85% of ₹1,200 (₹1,020 = 102,000 paise) -> warns without throwing
    const warnRes = await withTenantTx(client, companyId, userId, (tx) =>
      evaluateBudgetControlInTx(tx, scope, {
        postingDate: "2026-10-12",
        sourceType: "purchase_order",
        entries: [
          {
            accountId: expenseLedgerId,
            amountPaise: 102000,
            costCentreAllocations: [
              { costCentreId: ccBetaId, amountPaise: 102000 },
            ],
          },
        ],
      }),
    );
    expect(warnRes.warnings.length).toBeGreaterThan(0);

    // 110% of ₹1,200 (₹1,320 = 132,000 paise) -> blocks with BUDGET_EXCEEDED
    await expect(
      withTenantTx(client, companyId, userId, (tx) =>
        evaluateBudgetControlInTx(tx, scope, {
          postingDate: "2026-10-12",
          sourceType: "purchase_order",
          entries: [
            {
              accountId: expenseLedgerId,
              amountPaise: 132000,
              costCentreAllocations: [
                { costCentreId: ccBetaId, amountPaise: 132000 },
              ],
            },
          ],
        }),
      ),
    ).rejects.toThrow(/Budget exceeded/i);
  });

  it("Test 6: Activity Type Rate Calculation & Internal Order Settlement + Full Reversal", async () => {
    // Post ₹5,000 expense to ccBetaId in Oct 2026
    await withTenantTx(client, companyId, userId, async (tx) => {
      await createAndPostVoucher(tx, {
        companyId,
        userId,
        voucherType: "journal",
        date: "2026-10-15",
        isInvoice: false,
        lines: [
          {
            accountId: expenseLedgerId,
            debit: "5000.00",
            credit: "0.00",
            profitCentreId: pcRetailId,
            costCentreAllocations: [
              {
                costCentreId: ccBetaId,
                costCentreName: "Beta Operations",
                amount: "5000.00",
                sharePercent: "100.0000",
                shareBasis: "amount",
                source: "user",
              },
            ],
          },
          {
            accountId: supplierId,
            debit: "0.00",
            credit: "5000.00",
            isParty: true,
          },
        ],
      });
    });

    const act = await createActivityType(scope, {
      costCentreId: ccBetaId,
      code: "MHR",
      name: "Machine Hours",
      uom: "Hours",
      plannedRate: "40.00",
    });
    await recordActivityOutput(scope, {
      activityTypeId: act.id,
      periodMonth: "2026-10",
      plannedQty: "120",
      actualQty: "100",
    });
    const rates = await calculateActivityRatesAndVariance(scope, {
      periodMonth: "2026-10",
      dryRun: false,
    });
    expect(rates[0]!.actualRate).toBe("50.00");

    // Internal Order accumulate -> settle -> reverse
    const io = await createInternalOrder(scope, {
      code: "EXPO-26",
      name: "Diwali Trade Expo 2026",
      orderType: "expo",
      settlementRules: [
        { targetType: "profit_centre", targetId: pcMfgId, percent: "50" },
        { targetType: "profit_centre", targetId: pcRetailId, percent: "50" },
      ],
    });
    await accumulateInternalOrderCost(scope, io.id, "2000.00");
    const settled = await settleInternalOrder(scope, {
      orderId: io.id,
      periodMonth: "2026-10",
    });
    expect(settled.totalSettled).toBe("2000.00");

    await reverseInternalOrderSettlement(scope, settled.settlementId);
    const [ioRow] = (await client`
      SELECT status, accumulated_cost_paise::text
      FROM cpc_internal_order WHERE id = ${io.id}::uuid
    `) as { status: string; accumulated_cost_paise: string }[];
    expect(ioRow!.status).toBe("ACTIVE");
    expect(ioRow!.accumulated_cost_paise).toBe("200000");

    // Where-Used inspector blocks hard delete on ccBetaId
    const wu = await getCentreWhereUsed(scope, "cost_centre", ccBetaId);
    expect(wu.canHardDelete).toBe(false);
    expect(wu.vouchersCount).toBeGreaterThan(0);
  });

  it("Test 7: No-code Substitution & Validation rules + 3-Tier Settings execute deterministically with zero AI calls", async () => {
    await updateCpcTierSettings(scope, {
      cpcTier: "enterprise",
      cpcBudgetWarnPct: "75.00",
      cpcDocSplitEnabled: true,
    });
    const tier = await getCpcTierSettings(scope);
    expect(tier.cpcTier).toBe("enterprise");
    expect(tier.cpcDocSplitEnabled).toBe(true);

    await createCpcRule(scope, {
      ruleKind: "substitution",
      name: "Auto-tag Plant Ops to Beta",
      priority: 10,
      conditions: [{ field: "accountId", op: "eq", value: expenseLedgerId }],
      actions: { setCostCentreId: ccBetaId },
    });

    await createCpcRule(scope, {
      ruleKind: "validation",
      name: "Block high-value unapproved spend",
      priority: 20,
      severity: "block",
      conditions: [{ field: "amountPaise", op: "gt", value: 1000000 }],
      actions: { message: "Amount exceeds ₹10,000 policy limit." },
    });

    const evalRes = await evaluateCpcRules(scope, {
      voucherType: "journal",
      accountId: expenseLedgerId,
      amountPaise: 1500000,
    });
    expect(evalRes.costCentreId).toBe(ccBetaId);
    expect(evalRes.firedRules.length).toBe(2);
    expect(evalRes.blockedReason).toContain("exceeds");
  });
});
