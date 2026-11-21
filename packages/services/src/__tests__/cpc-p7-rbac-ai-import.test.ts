import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import {
  createLedger,
  listAccountMasters,
  updateLedgerAnalysisDefaults,
} from "../accounts";
import { createAiExecutor } from "../ai/executor";
import { createIndiSdkTools } from "../ai/sdk-tools";
import {
  applyDefaultBackfill,
  approveBudget,
  createBudget,
  createCostCentre,
  createProfitCentre,
  importTallyCostCentresXml,
  listCompanyMembersForAccess,
  listCostCategories,
  listCostCentres,
  listUserAnalysisAccess,
  previewDefaultBackfill,
  runCpcReport,
  setUserAnalysisAccess,
  updateAccountGroupAnalysisModes,
  updateCpcSettings,
} from "../cpc";
import { exportFullTallyXml } from "../tally/xml-export";
import { createTransactionService } from "../transactions";
import { ENTRY_FLOWS } from "../transactions/flows";

const client = createSql();
const stamp = Date.now();
const ownerId = `cpc-p7-owner-${stamp}`;
const restrictedId = `cpc-p7-staff-${stamp}`;
const viewerId = `cpc-p7-viewer-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

const txService = createTransactionService();
const executor = createAiExecutor();
const flowAdjustment = ENTRY_FLOWS.find((f) => f.id === "adjustment")!;

let companyId = "";
let company2Id = "";
let ownerScope: ReportScope;
let restrictedScope: ReportScope;
let viewerScope: ReportScope;
let company2Scope: ReportScope;

let primaryCatId = "";
let ccAllowedId = "";
let _ccChildAllowedId = "";
let ccForbiddenId = "";
let pcAllowedId = "";
let pcForbiddenId = "";

let defaultedExpLedgerId = "";
let cashLedgerId = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC P7 Co ${stamp}`}, ${ownerId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = c!.id;
  ownerScope = { companyId, userId: ownerId, period };
  restrictedScope = { companyId, userId: restrictedId, period };
  viewerScope = { companyId, userId: viewerId, period };

  const [c2] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC P7 Target Co ${stamp}`}, ${ownerId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  company2Id = c2!.id;
  company2Scope = { companyId: company2Id, userId: ownerId, period };

  await client`
    INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
    VALUES
      (${companyId}::uuid, ${ownerId}, 'owner', true, NOW(), NOW()),
      (${companyId}::uuid, ${restrictedId}, 'staff', true, NOW(), NOW()),
      (${companyId}::uuid, ${viewerId}, 'viewer', true, NOW(), NOW()),
      (${company2Id}::uuid, ${ownerId}, 'owner', true, NOW(), NOW())
  `;

  await withTenantTx(client, companyId, ownerId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });
  await withTenantTx(client, company2Id, ownerId, async (tx) => {
    await seedCompanyMasters({ tx, companyId: company2Id });
  });

  await updateCpcSettings(ownerScope, {
    costProfitCentresEnabled: true,
    trackCostCentres: true,
    trackProfitCentres: true,
    allowMultiCentreSplits: true,
    cpcApplyFromDate: "2026-04-14",
  });
  await updateCpcSettings(company2Scope, {
    costProfitCentresEnabled: true,
    trackCostCentres: true,
    trackProfitCentres: true,
  });

  const cats = await listCostCategories(ownerScope);
  primaryCatId = cats.find((x) => x.isPrimary)!.id;

  ccAllowedId = (
    await createCostCentre(ownerScope, {
      code: "NORTH-OPS",
      name: "North Ops",
      categoryId: primaryCatId,
    })
  ).id;
  _ccChildAllowedId = (
    await createCostCentre(ownerScope, {
      parentId: ccAllowedId,
      code: "NORTH-FIELD",
      name: "North Field Team",
      categoryId: primaryCatId,
    })
  ).id;
  ccForbiddenId = (
    await createCostCentre(ownerScope, {
      code: "EXEC-HQ",
      name: "Exec HQ",
      categoryId: primaryCatId,
    })
  ).id;

  pcAllowedId = (
    await createProfitCentre(ownerScope, {
      code: "NORTH",
      name: "North Branch",
    })
  ).id;
  pcForbiddenId = (
    await createProfitCentre(ownerScope, {
      code: "SOUTH",
      name: "South Branch",
    })
  ).id;

  const groups = await listAccountMasters(ownerScope);
  const expGrp = groups.find((g) => g.reservedKey === "indirect_expenses")!;
  const cashGrp = groups.find((g) => g.reservedKey === "cash_in_hand")!;

  await updateAccountGroupAnalysisModes(ownerScope, [
    {
      groupId: expGrp.id,
      costCentreMode: "optional",
      profitCentreMode: "optional",
    },
  ]);

  defaultedExpLedgerId = (
    await createLedger(ownerScope, {
      name: "Office Supplies P7",
      groupId: expGrp.id,
    })
  ).id;
  cashLedgerId = cashGrp.ledgers[0]!.id;

  // Post 2 pre-apply-from entries without ledger defaults so they stay unallocated initially
  // Entry A (2026-04-05 -> will be period-locked)
  await txService.postFlow(ownerScope, {
    flow: flowAdjustment,
    partyAccountId: "",
    cashAccountId: "",
    toAccountId: "",
    date: "2026-04-05",
    narration: "Locked period unallocated",
    reference: "",
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [
      { accountId: defaultedExpLedgerId, debit: "2000.00", credit: "0.00" },
      { accountId: cashLedgerId, debit: "0.00", credit: "2000.00" },
    ],
    amount: "0.00",
    allocations: [],
    stock: [],
  });

  // Entry B (2026-04-12 -> open period unallocated, just before applyFrom 2026-04-14)
  await txService.postFlow(ownerScope, {
    flow: flowAdjustment,
    partyAccountId: "",
    cashAccountId: "",
    toAccountId: "",
    date: "2026-04-12",
    narration: "Open period unallocated",
    reference: "",
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [
      { accountId: defaultedExpLedgerId, debit: "4000.00", credit: "0.00" },
      { accountId: cashLedgerId, debit: "0.00", credit: "4000.00" },
    ],
    amount: "0.00",
    allocations: [],
    stock: [],
  });

  // Entry C (2026-04-16 -> explicitly assigned to ccForbiddenId + pcForbiddenId, MUST NOT be overwritten)
  await txService.postFlow(ownerScope, {
    flow: flowAdjustment,
    partyAccountId: "",
    cashAccountId: "",
    toAccountId: "",
    date: "2026-04-16",
    narration: "Explicitly assigned HQ expense",
    reference: "",
    dueDate: null,
    creditPeriodDays: null,
    items: [],
    journal: [
      {
        accountId: defaultedExpLedgerId,
        debit: "9000.00",
        credit: "0.00",
        profitCentreId: pcForbiddenId,
        costCentreAllocations: [{ costCentreId: ccForbiddenId }],
      },
      { accountId: cashLedgerId, debit: "0.00", credit: "9000.00" },
    ],
    amount: "0.00",
    allocations: [],
    stock: [],
  });

  // Set default CC & PC on the expense ledger + lock up to 2026-04-10
  await updateLedgerAnalysisDefaults(ownerScope, {
    id: defaultedExpLedgerId,
    defaultCostCentreId: ccAllowedId,
    defaultProfitCentreId: pcAllowedId,
  });

  await client`
    INSERT INTO period_lock (company_id, locked_upto_date)
    VALUES (${companyId}::uuid, '2026-04-10')
  `;
});

afterAll(async () => {
  await client`DELETE FROM period_lock WHERE company_id = ${companyId}::uuid`;
  await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  await client`DELETE FROM company WHERE id = ${company2Id}::uuid`;
  await client.end();
});

describe("CPC Phase 7: RBAC, Centre Scoping, Backfill, Tally Round-Trip & Indi AI", () => {
  it("enforces RBAC and user_analysis_access view/post scoping across users", async () => {
    const members = await listCompanyMembersForAccess(ownerScope);
    expect(members.length).toBe(3);

    await setUserAnalysisAccess(ownerScope, {
      targetUserId: restrictedId,
      entries: [
        {
          dimension: "cost_centre",
          centreId: ccAllowedId,
          canView: true,
          canPost: true,
        },
        {
          dimension: "profit_centre",
          centreId: pcAllowedId,
          canView: true,
          canPost: true,
        },
      ],
    });

    const accessRows = await listUserAnalysisAccess(ownerScope, restrictedId);
    expect(accessRows.length).toBe(2);

    // Restricted user CAN post on allowed centres
    const okPost = await txService.postFlow(restrictedScope, {
      flow: flowAdjustment,
      partyAccountId: "",
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-18",
      narration: "Allowed centre spend",
      reference: "",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [
        {
          accountId: defaultedExpLedgerId,
          debit: "1500.00",
          credit: "0.00",
          profitCentreId: pcAllowedId,
          costCentreAllocations: [{ costCentreId: ccAllowedId }],
        },
        { accountId: cashLedgerId, debit: "0.00", credit: "1500.00" },
      ],
      amount: "0.00",
      allocations: [],
      stock: [],
    });
    expect(okPost.voucherId).toBeTruthy();

    // Restricted user CANNOT post to ccForbiddenId
    await expect(
      txService.postFlow(restrictedScope, {
        flow: flowAdjustment,
        partyAccountId: "",
        cashAccountId: "",
        toAccountId: "",
        date: "2026-04-19",
        narration: "Forbidden centre spend",
        reference: "",
        dueDate: null,
        creditPeriodDays: null,
        items: [],
        journal: [
          {
            accountId: defaultedExpLedgerId,
            debit: "500.00",
            credit: "0.00",
            profitCentreId: pcAllowedId,
            costCentreAllocations: [{ costCentreId: ccForbiddenId }],
          },
          { accountId: cashLedgerId, debit: "0.00", credit: "500.00" },
        ],
        amount: "0.00",
        allocations: [],
        stock: [],
      }),
    ).rejects.toThrow(/do not have permission to post/i);

    // Viewer CANNOT create centres or backfill
    await expect(
      createCostCentre(viewerScope, { name: "Blocked Viewer CC" }),
    ).rejects.toThrow(/Missing permission|does not have/i);
    await expect(
      previewDefaultBackfill(viewerScope, {
        fromDate: "2026-04-01",
        toDate: "2026-04-30",
      }),
    ).rejects.toThrow(/Missing permission|does not have/i);

    // Restricted user view report ONLY sees allowed subtree (North Ops + child North Field Team), never Exec HQ
    const rep = await runCpcReport(restrictedScope, "cc-summary", {});
    expect(rep.restrictedScope).toBe(true);
    expect(rep.rows.map((r) => r.id)).toContain(ccAllowedId);
    expect(rep.rows.map((r) => r.id)).toContain(_ccChildAllowedId);
    expect(rep.rows.map((r) => r.id)).not.toContain(ccForbiddenId);
  });

  it("previews and applies Guided Mid-Year Default Backfill respecting period lock & existing tags", async () => {
    const prev = await previewDefaultBackfill(ownerScope, {
      fromDate: "2026-04-01",
      toDate: "2026-04-30",
    });
    expect(prev.lockedUptoDate).toBe("2026-04-10");
    expect(prev.totalUnallocatedLines).toBe(2);
    expect(prev.skippedLockedLines).toBe(1);
    expect(prev.eligibleLines).toBe(1);

    const applied = await applyDefaultBackfill(ownerScope, {
      fromDate: "2026-04-01",
      toDate: "2026-04-30",
    });
    expect(applied.updatedLines).toBe(1);
    expect(applied.skippedLockedLines).toBe(1);

    // Entry C (Explicitly assigned HQ expense) must STILL belong solely to ccForbiddenId
    const hqCheck = await client`
      SELECT cca.cost_centre_id::text
      FROM cost_centre_allocation cca
      JOIN voucher_line vl ON vl.id = cca.voucher_line_id
      JOIN voucher v ON v.id = vl.voucher_id
      WHERE v.company_id = ${companyId}::uuid
        AND v.narration = 'Explicitly assigned HQ expense'
    `;
    expect(hqCheck.map((r) => r.cost_centre_id)).toEqual([ccForbiddenId]);
  });

  it("exports Tally XML with nested COSTCENTRE & CATEGORYALLOCATIONS and round-trips cleanly", async () => {
    const xml = await exportFullTallyXml(
      ownerScope,
      { fromDate: "2026-04-01", toDate: "2026-04-30" },
      client,
    );
    expect(xml).toContain("<COSTCATEGORY NAME=");
    expect(xml).toContain('<COSTCENTRE NAME="North Field Team"');
    expect(xml).toContain("<PARENT>North Ops</PARENT>");
    expect(xml).toContain("<CATEGORYALLOCATIONS.LIST>");
    expect(xml).toContain("<COSTCENTREALLOCATIONS.LIST>");
    expect(xml).toContain("<NAME>Exec HQ</NAME>");

    const imp = await importTallyCostCentresXml(company2Scope, xml, client);
    expect(imp.costCentresCreated).toBeGreaterThanOrEqual(3);
    const targetCcs = await listCostCentres(company2Scope, undefined, client);
    const importedChild = targetCcs.find((c) => c.name === "North Field Team");
    expect(importedChild).toBeTruthy();
    expect(importedChild!.depth).toBe(2);
  });

  it("executes all 5 Indi AI CPC tools with access scoping and zero unrequested mutations", async () => {
    const b1 = await createBudget(ownerScope, {
      fiscalYearName: "FY 2026-27",
      name: "P7 AI Budget",
      dimension: "cost_centre",
      lines: [
        {
          dimensionId: ccAllowedId,
          months: [
            "10000.00",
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
          dimensionId: ccForbiddenId,
          months: [
            "5000.00",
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
    await approveBudget(ownerScope, b1.id);

    const sumRes = await executor.run(restrictedScope, {
      tool: "cpc_summary",
      input: { dimension: "cost_centre" },
    });
    // Subtree expansion includes North Ops + North Field Team (2), excluding Exec HQ
    expect(sumRes.facts.find((f) => f.key === "f_count")?.value).toBe("2");

    const pcCmp = await executor.run(restrictedScope, {
      tool: "cpc_pnl_comparison",
      input: {},
    });
    expect(pcCmp.facts.find((f) => f.key === "f_count")?.value).toBe("1");

    const bvaRes = await executor.run(restrictedScope, {
      tool: "cpc_budget_variance",
      input: { fiscalYearName: "FY 2026-27", dimension: "cost_centre" },
    });
    expect(bvaRes.facts.find((f) => f.key === "f_count")?.value).toBe("1");

    const needsRes = await executor.run(ownerScope, {
      tool: "cpc_needs_allocation",
      input: {},
    });
    expect(needsRes.blocks.some((b) => b.kind === "table")).toBe(true);

    const allocCountBefore = await client`
      SELECT COUNT(*)::int AS cnt FROM cost_centre_allocation WHERE company_id = ${companyId}::uuid
    `;
    const sugRes = await executor.run(ownerScope, {
      tool: "cpc_suggest_reclass",
      input: {},
    });
    expect(sugRes.blocks.some((b) => b.kind === "action")).toBe(true);
    const allocCountAfter = await client`
      SELECT COUNT(*)::int AS cnt FROM cost_centre_allocation WHERE company_id = ${companyId}::uuid
    `;
    expect(allocCountAfter[0]!.cnt).toBe(allocCountBefore[0]!.cnt);

    const sdkTools = createIndiSdkTools(ownerScope, { role: "owner" });
    expect(sdkTools.cpc_summary).toBeDefined();
    expect(sdkTools.cpc_pnl_comparison).toBeDefined();
    expect(sdkTools.cpc_budget_variance).toBeDefined();
    expect(sdkTools.cpc_needs_allocation).toBeDefined();
    expect(sdkTools.cpc_suggest_reclass).toBeDefined();
  });
});
