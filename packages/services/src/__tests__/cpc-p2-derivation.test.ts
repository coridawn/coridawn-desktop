import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { reverseVoucher } from "@coridawn/kernel";
import {
  createAccountGroup,
  createLedger,
  listAccountMasters,
  updateLedgerAnalysisDefaults,
} from "../accounts";
import {
  createCostCentre,
  createProfitCentre,
  deriveAnalysis,
  listCostCategories,
  listProfitCentres,
  resolveEffectiveAnalysisMode,
  saveAllocationTemplate,
  suggestCentreForLine,
  updateAccountGroupAnalysisModes,
  updateCpcSettings,
} from "../cpc";
import { createPartyService } from "../parties";
import { createStockMasters } from "../stock";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS } from "../transactions/flows";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-p2-user-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

const txService = createTransactionService();
const partyService = createPartyService();
const stockMasters = createStockMasters();

let companyId = "";
let scope: ReportScope;

let ccDeptAId = "";
let ccDeptBId = "";
let ccWithPcId = "";
let pcNorthId = "";
let pcSouthId = "";
let pcCompanyDefaultId = "";
let unassignedPcId = "";
let primaryCatId = "";

let indirectExpensesGroupId = "";
let salaryLedgerId = "";
let rentLedgerId = "";
let cashLedgerId = "";
let salesLedgerId = "";
let supplierId = "";
let stockItemId = "";
let templateId = "";

const flowAdjustment = ENTRY_FLOWS.find((f) => f.id === "adjustment")!;
const flowPurchase = ENTRY_FLOWS.find((f) => f.id === "purchase")!;

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC P2 Test Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = c!.id;
  scope = { companyId, userId, period };

  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });

  const pcs0 = await listProfitCentres(scope);
  unassignedPcId = pcs0.find((p) => p.isSystem)!.id;
  const cats = await listCostCategories(scope);
  primaryCatId = cats.find((x) => x.isPrimary)!.id;

  const pcNorth = await createProfitCentre(scope, {
    code: "NORTH",
    name: "North Branch",
  });
  pcNorthId = pcNorth.id;

  const pcSouth = await createProfitCentre(scope, {
    code: "SOUTH",
    name: "South Branch",
  });
  pcSouthId = pcSouth.id;

  const pcHq = await createProfitCentre(scope, {
    code: "HQ",
    name: "HQ Default",
  });
  pcCompanyDefaultId = pcHq.id;

  const ccA = await createCostCentre(scope, {
    code: "DEPT-A",
    name: "Department A",
    type: "administration",
  });
  ccDeptAId = ccA.id;

  const ccB = await createCostCentre(scope, {
    code: "DEPT-B",
    name: "Department B",
    type: "selling",
  });
  ccDeptBId = ccB.id;

  const ccLinked = await createCostCentre(scope, {
    code: "CC-SOUTH",
    name: "South Ops",
    type: "selling",
    defaultProfitCentreId: pcSouthId,
  });
  ccWithPcId = ccLinked.id;

  const groups = await listAccountMasters(scope);
  indirectExpensesGroupId = groups.find(
    (g) => g.reservedKey === "indirect_expenses",
  )!.id;
  const cashGrp = groups.find((g) => g.reservedKey === "cash_in_hand")!;
  cashLedgerId = cashGrp.ledgers[0]!.id;
  const salesGrp = groups.find((g) => g.reservedKey === "sales_accounts")!;
  salesLedgerId = salesGrp.ledgers[0]!.id;

  const salRes = await createLedger(scope, {
    name: "Office Salaries",
    groupId: indirectExpensesGroupId,
  });
  salaryLedgerId = salRes.id;

  const rentRes = await createLedger(scope, {
    name: "Office Rent",
    groupId: indirectExpensesGroupId,
    defaultCostCentreId: ccDeptAId,
    defaultProfitCentreId: pcNorthId,
  });
  rentLedgerId = rentRes.id;

  const sup = await partyService.createParty(scope, "creditor", {
    name: "Metro Landlords",
    defaultCostCentreId: ccDeptBId,
    defaultProfitCentreId: pcSouthId,
  });
  supplierId = sup.accountId;

  // Also test Item group + Item defaults
  const grp = await stockMasters.createStockGroup(scope, {
    name: "IT Consumables",
    defaultCostCentreId: ccDeptAId,
    defaultProfitCentreId: pcNorthId,
  });
  const units = await stockMasters.listUnits(scope);
  const item = await stockMasters.createItem(scope, {
    name: "Laser Toner",
    stockGroupId: grp.id,
    unitId: units[0]?.id ?? null,
    itemType: "service",
    expenseAccountId: rentLedgerId,
    gstRate: "0",
    defaultCostCentreId: ccDeptBId,
    defaultProfitCentreId: pcSouthId,
  });
  stockItemId = item.id;

  const tpl = await saveAllocationTemplate(scope, {
    name: "Equal A/B Split",
    rows: [
      {
        costCentreId: ccDeptAId,
        costCentreName: "Department A",
        percent: "50",
      },
      {
        costCentreId: ccDeptBId,
        costCentreName: "Department B",
        percent: "50",
      },
    ],
  });
  templateId = tpl.id;
});

afterAll(async () => {
  await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  await client.end();
});

describe("CPC Phase 2: Defaults Derivation Engine, Mandatory Enforcement & Suggestions", () => {
  it("writes zero CPC metadata while company feature flag is OFF (feature-OFF parity)", async () => {
    await updateAccountGroupAnalysisModes(scope, [
      {
        groupId: indirectExpensesGroupId,
        costCentreMode: "mandatory",
        profitCentreMode: "mandatory",
      },
    ]);

    // Flag is still false -> posting Office Salaries without a cost centre must succeed cleanly
    const posted = await txService.postFlow(scope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-20",
      narration: "Salary with CPC OFF",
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

    const rows = (await client`
      SELECT vl.profit_centre_id::text, cca.id::text AS cca_id
      FROM voucher_line vl
      LEFT JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id
      WHERE vl.voucher_id = ${posted.voucherId}::uuid
    `) as Array<{ profit_centre_id: string | null; cca_id: string | null }>;
    expect(
      rows.every((r) => r.profit_centre_id === null && r.cca_id === null),
    ).toBe(true);
  });

  it("enforces mandatory P&L rules on/after Apply-From date and exempts earlier dates", async () => {
    await updateCpcSettings(scope, {
      costProfitCentresEnabled: true,
      trackCostCentres: true,
      trackProfitCentres: true,
      cpcApplyFromDate: "2026-04-15",
      defaultProfitCentreId: pcCompanyDefaultId,
    });

    // 1. Pre-Apply-From date (2026-04-10) -> exempt from mandatory check even without explicit CC
    const exemptPost = await txService.postFlow(scope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-10",
      narration: "Historical backdated post before Apply-From",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        { accountId: salaryLedgerId, debit: "1000.00", credit: "0.00" },
        { accountId: cashLedgerId, debit: "0.00", credit: "1000.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });
    expect(exemptPost.voucherId).toBeTruthy();

    // 2. On/after Apply-From date (2026-04-18) -> missing cost centre throws exact user-friendly error
    await expect(
      txService.postFlow(scope, {
        flow: flowAdjustment,
        partyAccountId: "",
        cashAccountId: "",
        toAccountId: "",
        date: "2026-04-18",
        narration: "Should fail mandatory CC",
        reference: "",
        dueDate: null,
        creditPeriodDays: null,
        items: [],
        journal: [
          { accountId: salaryLedgerId, debit: "2000.00", credit: "0.00" },
          { accountId: cashLedgerId, debit: "0.00", credit: "2000.00" },
        ],
        amount: "0.00",
        allocations: [],
        stock: [],
      }),
    ).rejects.toThrow(
      "Office Salaries needs a cost centre. Choose one for line 1.",
    );

    // 3. Explicit user selection passes and Cash stays unallocated (balance sheet rule 'none')
    const validPost = await txService.postFlow(scope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-18",
      narration: "Salary allocated to Dept A",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: salaryLedgerId,
          debit: "2000.00",
          credit: "0.00",
          costCentreAllocations: [{ costCentreId: ccDeptAId }],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "2000.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const lineRows = (await client`
      SELECT vl.account_id::text, vl.profit_centre_id::text, cca.cost_centre_id::text, cca.amount_paise
      FROM voucher_line vl
      LEFT JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id
      WHERE vl.voucher_id = ${validPost.voucherId}::uuid
    `) as Array<{
      account_id: string;
      profit_centre_id: string | null;
      cost_centre_id: string | null;
      amount_paise: number | null;
    }>;

    const salLine = lineRows.find((r) => r.account_id === salaryLedgerId)!;
    const cashLine = lineRows.find((r) => r.account_id === cashLedgerId)!;
    expect(salLine.cost_centre_id).toBe(ccDeptAId);
    expect(Number(salLine.amount_paise)).toBe(200000);
    // Falls back to company default HQ Default for Profit Centre
    expect(salLine.profit_centre_id).toBe(pcCompanyDefaultId);
    // Cash ledger is balance sheet 'none' -> null
    expect(cashLine.cost_centre_id).toBeNull();
    expect(cashLine.profit_centre_id).toBeNull();
  });

  it("verifies full 7-step precedence for both cost centre and profit centre + costCentre.defaultProfitCentreId", async () => {
    const subGrp = await createAccountGroup(scope, {
      name: "Facilities Expenses",
      parentId: indirectExpensesGroupId,
    });
    const facLedger = await createLedger(scope, {
      name: "Security Charges",
      groupId: subGrp.id,
      defaultCostCentreId: ccDeptAId,
      defaultProfitCentreId: pcNorthId,
    });

    // Pure derivation verification across every precedence level
    const groupMap = new Map([
      [
        indirectExpensesGroupId,
        {
          id: indirectExpensesGroupId,
          name: "Indirect Expenses",
          parentId: null,
          nature: "expense",
          costCentreMode: "optional" as const,
          profitCentreMode: "optional" as const,
          defaultCostCentreId: null,
          defaultProfitCentreId: null,
        },
      ],
      [
        subGrp.id,
        {
          id: subGrp.id,
          name: "Facilities Expenses",
          parentId: indirectExpensesGroupId,
          nature: "expense",
          costCentreMode: "none" as const,
          profitCentreMode: "none" as const,
          defaultCostCentreId: null,
          defaultProfitCentreId: null,
        },
      ],
    ]);

    const effective = resolveEffectiveAnalysisMode(
      {
        accountId: facLedger.id,
        accountName: "Security Charges",
        accountGroupId: subGrp.id,
        nature: "expense",
        isParty: false,
        isSystem: false,
        costCentreModeOverride: null,
        profitCentreModeOverride: null,
        defaultCostCentreId: ccDeptAId,
        defaultProfitCentreId: pcNorthId,
      },
      groupMap,
    );
    expect(effective.costCentreMode).toBe("optional");
    expect(effective.costCentreInheritedFromGroup).toBe("Indirect Expenses");

    const costCentresById = new Map([
      [ccDeptAId, { id: ccDeptAId, name: "Department A", status: "active" }],
      [ccDeptBId, { id: ccDeptBId, name: "Department B", status: "active" }],
      [
        ccWithPcId,
        {
          id: ccWithPcId,
          name: "South Ops",
          status: "active",
          defaultProfitCentreId: pcSouthId,
        },
      ],
    ]);
    const profitCentresById = new Map([
      [pcNorthId, { id: pcNorthId, name: "North Branch", status: "active" }],
      [pcSouthId, { id: pcSouthId, name: "South Branch", status: "active" }],
      [
        pcCompanyDefaultId,
        { id: pcCompanyDefaultId, name: "HQ Default", status: "active" },
      ],
      [
        unassignedPcId,
        {
          id: unassignedPcId,
          name: "Unassigned",
          status: "active",
          isSystem: true,
        },
      ],
    ]);

    // Level 1: explicit user overrides everything (including ccWithPcId's linked PC!)
    const l1 = deriveAnalysis(
      {
        lineNo: 1,
        ledgerName: "Security Charges",
        amountPaise: 10000,
        explicitCostAllocations: [{ costCentreId: ccWithPcId }],
        explicitProfitCentreId: pcNorthId,
      },
      {
        postingDate: "2026-04-20",
        trackCostCentres: true,
        trackProfitCentres: true,
        primaryCategoryId: primaryCatId,
        effectiveMode: effective,
        costCentresById,
        profitCentresById,
        itemDefaultCostCentreId: ccDeptBId,
        partyDefaultCostCentreId: ccDeptBId,
        documentDefaultCostCentreId: ccDeptBId,
        companyDefaultProfitCentreId: pcCompanyDefaultId,
        unassignedProfitCentreId: unassignedPcId,
      },
    );
    expect(l1.costAllocations[0]!.costCentreId).toBe(ccWithPcId);
    expect(l1.profitCentreId).toBe(pcNorthId);
    expect(l1.profitCentreSource).toBe("user");

    // Level 2: Item's defaultProfitCentreId wins over CostCentre's defaultProfitCentreId
    const l2ItemWins = deriveAnalysis(
      {
        lineNo: 1,
        ledgerName: "Security Charges",
        amountPaise: 10000,
        explicitCostAllocations: [{ costCentreId: ccWithPcId }],
      },
      {
        postingDate: "2026-04-20",
        trackCostCentres: true,
        trackProfitCentres: true,
        primaryCategoryId: primaryCatId,
        effectiveMode: effective,
        costCentresById,
        profitCentresById,
        itemDefaultProfitCentreId: pcNorthId,
        partyDefaultProfitCentreId: pcCompanyDefaultId,
        documentDefaultProfitCentreId: pcCompanyDefaultId,
        companyDefaultProfitCentreId: pcCompanyDefaultId,
        unassignedProfitCentreId: unassignedPcId,
      },
    );
    expect(l2ItemWins.profitCentreId).toBe(pcNorthId);
    expect(l2ItemWins.profitCentreSource).toBe("default");

    // Level 3: CostCentre's defaultProfitCentreId wins when no item PC is present
    const l2 = deriveAnalysis(
      {
        lineNo: 1,
        ledgerName: "Security Charges",
        amountPaise: 10000,
        explicitCostAllocations: [{ costCentreId: ccWithPcId }],
      },
      {
        postingDate: "2026-04-20",
        trackCostCentres: true,
        trackProfitCentres: true,
        primaryCategoryId: primaryCatId,
        effectiveMode: effective,
        costCentresById,
        profitCentresById,
        partyDefaultProfitCentreId: pcCompanyDefaultId,
        documentDefaultProfitCentreId: pcCompanyDefaultId,
        companyDefaultProfitCentreId: pcCompanyDefaultId,
        unassignedProfitCentreId: unassignedPcId,
      },
    );
    expect(l2.profitCentreId).toBe(pcSouthId);
    expect(l2.profitCentreSource).toBe("default");

    // End-to-end Purchase Bill with Item + Party + Header + Template split (50/50 -> exact paise)
    const bill = await txService.postFlow(scope, {
      flow: flowPurchase,
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-22",
      narration:
        "Purchase with template split on line 1 & item default on line 2",
      reference: "BILL-CPC-1",
      dueDate: null,
      creditPeriodDays: null,
      isServiceVoucher: true,
      defaultCostCentreId: ccDeptAId,
      defaultProfitCentreId: pcNorthId,
      items: [
        {
          key: "line-1",
          accountId: rentLedgerId,
          description: "Split Rent Expense",
          quantity: "1",
          rate: "100.01",
          discount: "0.00",
          stockItemId: null,
          taxRateId: null,
          templateId,
        },
        {
          key: "line-2",
          accountId: rentLedgerId,
          description: "Laser Toner Supply",
          quantity: "1",
          rate: "200.00",
          discount: "0.00",
          stockItemId,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const billLines = (await client`
      SELECT vl.id::text, vl.debit::text, vl.profit_centre_id::text,
             cca.cost_centre_id::text, cca.amount_paise, cca.source
      FROM voucher_line vl
      LEFT JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id
      WHERE vl.voucher_id = ${bill.voucherId}::uuid
        AND vl.is_party = false
      ORDER BY vl.debit ASC, cca.amount_paise DESC
    `) as Array<{
      id: string;
      debit: string;
      profit_centre_id: string | null;
      cost_centre_id: string | null;
      amount_paise: number | null;
      source: string | null;
    }>;

    // 100.01 = 10001 paise -> 50/50 split gives 5001 + 5000 = 10001 paise
    const splitLineRows = billLines.filter((r) => r.debit === "100.01");
    expect(splitLineRows).toHaveLength(2);
    expect(
      splitLineRows.reduce((s, r) => s + Number(r.amount_paise ?? 0), 0),
    ).toBe(10001);
    expect(splitLineRows.every((r) => r.source === "rule")).toBe(true);
    // Party (pcSouthId) beats Document (pcNorthId) for line 1 since no Item on line 1
    expect(splitLineRows[0]!.profit_centre_id).toBe(pcSouthId);

    // Line 2 has stockItemId -> Item defaults (ccDeptBId, pcSouthId)
    const itemLineRows = billLines.filter((r) => r.debit === "200.00");
    expect(itemLineRows[0]!.cost_centre_id).toBe(ccDeptBId);
    expect(itemLineRows[0]!.profit_centre_id).toBe(pcSouthId);
    expect(itemLineRows[0]!.source).toBe("default");
  });

  it("computes deterministic recent-history suggestions and preserves allocations across voucher reversal", async () => {
    await updateLedgerAnalysisDefaults(scope, {
      id: rentLedgerId,
      costCentreModeOverride: "optional",
      profitCentreModeOverride: "optional",
    });

    // Post 2 transactions using Sales + Dept B / South Branch so suggestCentreForLine builds confidence
    await txService.postFlow(scope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-24",
      narration: "Hist 1",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: salesLedgerId,
          debit: "0.00",
          credit: "3000.00",
          costCentreAllocations: [{ costCentreId: ccDeptBId }],
          profitCentreId: pcSouthId,
        },
        { accountId: cashLedgerId, debit: "3000.00", credit: "0.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    await txService.postFlow(scope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-25",
      narration: "Hist 2",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: salesLedgerId,
          debit: "0.00",
          credit: "4000.00",
          costCentreAllocations: [{ costCentreId: ccDeptBId }],
          profitCentreId: pcSouthId,
        },
        { accountId: cashLedgerId, debit: "4000.00", credit: "0.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const suggestion = await suggestCentreForLine(scope, {
      accountId: salesLedgerId,
      asOfDate: "2026-04-30",
    });
    expect(suggestion).not.toBeNull();
    expect(suggestion!.profitCentreId).toBe(pcSouthId);
    expect(suggestion!.confidenceLabel).toMatch(/^Used 2 of last 2 times/);

    // Post an allocated expense entry & reverse it -> verify both PC and cost_centre_allocation carry over
    const expPost = await txService.postFlow(scope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-25",
      narration: "Rent to reverse",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: rentLedgerId,
          debit: "1500.00",
          credit: "0.00",
          costCentreAllocations: [{ costCentreId: ccDeptBId }],
          profitCentreId: pcSouthId,
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "1500.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });

    const reversed = await withTenantTx(client, companyId, userId, async (tx) =>
      reverseVoucher(
        tx,
        companyId,
        userId,
        expPost.voucherId,
        "Test reversal",
        {
          date: "2026-04-26",
        },
      ),
    );

    const revRows = await queryReversalCpc(reversed.reversalVoucher.id);
    expect(revRows.profitCentreId).toBe(pcSouthId);
    expect(revRows.voucherLineCount).toBe(2);
    expect(revRows.allocAmountPaise).toBe(150000);
  });
});

async function queryReversalCpc(voucherId: string) {
  const rows = (await client`
    SELECT vl.profit_centre_id::text, cca.amount_paise::int AS amount_paise
    FROM voucher_line vl
    LEFT JOIN cost_centre_allocation cca ON cca.voucher_line_id = vl.id
    WHERE vl.voucher_id = ${voucherId}::uuid
  `) as Array<{ profit_centre_id: string | null; amount_paise: number | null }>;
  return {
    voucherLineCount: rows.length,
    profitCentreId:
      rows.find((r) => r.profit_centre_id !== null)?.profit_centre_id ?? null,
    allocAmountPaise:
      rows.find((r) => r.amount_paise !== null)?.amount_paise ?? 0,
  };
}
