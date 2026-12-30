import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createAndPostVoucher } from "@coridawn/kernel";
import { createLedger, listAccountMasters } from "../accounts";
import {
  UUID_REGEX,
  buildFlexibleHierarchyTree,
  createCostCentre,
  createCpcRule,
  createProfitCentre,
  evaluateCpcRules,
  formatUuidSafeErrorText,
  getCentreTimeline,
  getCentreWhereUsed,
  getGlobalControllingTimeline,
  getVoucherCausalTimeline,
  listCentreAuditLog,
  listCostCategories,
  listCpcRules,
  reclassifyVoucherLineAnalysis,
  runCpcReport,
  stripOrResolveUuidsForDisplay,
  updateCentreGovernance,
  updateCpcSettings,
} from "../cpc";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-zero-uuid-${stamp}`;
const period: Period = { key: "custom", from: "2026-12-01", to: "2026-12-31" };

let companyId = "";
let scope: ReportScope;
let pcId = "";
let ccParentId = "";
let ccChildId = "";
let ccNewParentId = "";
let expLedgerId = "";
let cashLedgerId = "";
let voucherId = "";
let voucherLineId = "";
let primaryCatId = "";

function assertContainsNoUuid(value: unknown, contextLabel: string): void {
  const rx = new RegExp(UUID_REGEX.source, "i");
  const str = typeof value === "string" ? value : JSON.stringify(value);
  const match = str.match(rx);
  expect(
    match,
    `UUID leak detected in ${contextLabel}: matched "${match?.[0] ?? ""}" in ${str.slice(0, 220)}`,
  ).toBeNull();
}

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`Zero UUID Leak Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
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
    cpcApplyFromDate: "2026-04-01",
  });

  primaryCatId = (await listCostCategories(scope)).find((x) => x.isPrimary)!.id;

  pcId = (
    await createProfitCentre(scope, {
      code: "PC-MAIN",
      name: "Office & Facility Supplies",
      status: "active",
    })
  ).id;

  ccParentId = (
    await createCostCentre(scope, {
      code: "OPS-OLD",
      name: "Legacy Operations",
      type: "administration",
      status: "active",
    })
  ).id;

  ccNewParentId = (
    await createCostCentre(scope, {
      code: "OPS-NEW",
      name: "North Operations",
      type: "administration",
      status: "active",
    })
  ).id;

  ccChildId = (
    await createCostCentre(scope, {
      parentId: ccParentId,
      code: "WH-01",
      name: "Paharganj Warehouse",
      type: "administration",
      defaultProfitCentreId: pcId,
      status: "active",
    })
  ).id;

  const masters = await listAccountMasters(scope);
  const expGrp = masters.find((g) => g.reservedKey === "indirect_expenses")!;
  const cashGrp =
    masters.find((g) => g.reservedKey === "cash_in_hand") ??
    masters.find((g) => g.reservedKey === "bank_accounts")!;
  expLedgerId = (
    await createLedger(scope, { name: "Warehouse Rent", groupId: expGrp.id })
  ).id;
  cashLedgerId = cashGrp.ledgers[0]!.id;

  // Trigger governance audit diff changing parent_id and owner_user_id
  await updateCentreGovernance(scope, "cost_centre", ccChildId, {
    parentId: ccNewParentId,
    ownerUserId: userId,
    effectiveFromDate: "2026-12-05",
  });

  // Create substitution rule
  await createCpcRule(scope, {
    ruleKind: "substitution",
    name: "Auto Rent CC Rule",
    conditions: [{ field: "accountId", op: "eq", value: expLedgerId }],
    actions: {
      setCostCentreId: ccChildId,
      setProfitCentreId: pcId,
      message: "Assign Warehouse Rent cleanly",
    },
  });

  // Post voucher & reclassify it
  const posted = await withTenantTx(client, companyId, userId, async (tx) => {
    const v = await createAndPostVoucher(tx, {
      companyId,
      userId,
      voucherType: "payment",
      voucherNumber: "PMT/26-27/0001",
      date: "2026-12-06",
      isInvoice: false,
      lines: [
        {
          accountId: expLedgerId,
          debit: "12000.00",
          credit: "0.00",
          profitCentreId: pcId,
          costCentreAllocations: [
            {
              costCategoryId: primaryCatId,
              costCentreId: ccParentId,
              costCentreName: "Legacy Operations",
              amount: "12000.00",
              sharePercent: "100.0000",
              shareBasis: "amount",
              source: "user",
            },
          ],
        },
        {
          accountId: cashLedgerId,
          debit: "0.00",
          credit: "12000.00",
        },
      ],
    });
    const vlRows = await tx.execute<{ id: string }>(sql`
      SELECT id::text FROM voucher_line
      WHERE voucher_id = ${v.id}::uuid AND account_id = ${expLedgerId}::uuid
      LIMIT 1
    `);
    return { voucherId: v.id, lineId: vlRows[0]!.id };
  });
  voucherId = posted.voucherId;
  voucherLineId = posted.lineId;

  await reclassifyVoucherLineAnalysis(
    scope,
    {
      voucherLineId,
      reason: "Move rent to Paharganj Warehouse",
      profitCentreId: pcId,
      allocations: [
        {
          costCategoryId: primaryCatId,
          costCentreId: ccChildId,
          shareBasis: "derived",
        },
      ],
    },
    client,
  );
});

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
  await client.end({ timeout: 5 });
});

describe("Global Zero-UUID Display Resolver & Leak Sweep", () => {
  it("resolves master audit logs, where-used samples, and flexible hierarchy owner names with zero raw UUIDs", async () => {
    const auditLogs = await listCentreAuditLog(
      scope,
      "cost_centre",
      ccChildId,
      client,
    );
    expect(auditLogs.length).toBeGreaterThan(0);
    for (const log of auditLogs) {
      assertContainsNoUuid(log.old_value, "auditLog.old_value");
      assertContainsNoUuid(log.new_value, "auditLog.new_value");
      assertContainsNoUuid(log.old_display_value, "auditLog.old_display_value");
      assertContainsNoUuid(log.new_display_value, "auditLog.new_display_value");
      assertContainsNoUuid(log.changed_by_name, "auditLog.changed_by_name");
    }

    const parentChange = auditLogs.find((l) => l.field_name === "parent_id");
    expect(parentChange?.old_display_value).toContain("Legacy Operations");
    expect(parentChange?.new_display_value).toContain("North Operations");

    const whereUsed = await getCentreWhereUsed(
      scope,
      "cost_centre",
      ccChildId,
      client,
    );
    expect(whereUsed.linkedVouchers.length).toBeGreaterThan(0);
    assertContainsNoUuid(whereUsed.linkedVouchers, "whereUsed.linkedVouchers");
    assertContainsNoUuid(whereUsed.linkedLedgers, "whereUsed.linkedLedgers");
    assertContainsNoUuid(
      whereUsed.linkedStockItems,
      "whereUsed.linkedStockItems",
    );
    assertContainsNoUuid(whereUsed.linkedRules, "whereUsed.linkedRules");

    const flex = await buildFlexibleHierarchyTree(
      scope,
      "cost_centre",
      "owner",
      client,
    );
    expect(flex.length).toBeGreaterThan(0);
    for (const grp of flex) {
      assertContainsNoUuid(grp.groupValue, "flexibleHierarchy.groupValue");
    }
  });

  it("formats rule chips and fired rule effects with human names instead of raw UUIDs", async () => {
    const rules = await listCpcRules(scope, client);
    expect(rules.length).toBeGreaterThan(0);
    for (const r of rules) {
      assertContainsNoUuid(r.displaySummary, "cpcRule.displaySummary");
      expect(r.displaySummary).toContain("Warehouse Rent");
      expect(r.displaySummary).toContain("Paharganj Warehouse");
    }

    const evalRes = await evaluateCpcRules(
      scope,
      {
        voucherType: "payment",
        accountId: expLedgerId,
        amountPaise: 1200000,
        costCentreId: null,
        profitCentreId: null,
      },
      undefined,
      client,
    );
    expect(evalRes.costCentreId).toBe(ccChildId);
    expect(evalRes.firedRules.length).toBeGreaterThan(0);
    for (const f of evalRes.firedRules) {
      assertContainsNoUuid(f.effect, "firedRule.effect");
      expect(f.effect).toContain("Paharganj Warehouse");
    }
  });

  it("exposes zero raw UUID strings in report cells, timeline text, and display sanitizer", async () => {
    const register = await runCpcReport(
      scope,
      "cc-voucher-register",
      { includeNetZeroPairs: true },
      client,
    );
    for (const row of register.rows) {
      for (const [k, cell] of Object.entries(row.cells)) {
        assertContainsNoUuid(cell.text, `voucherRegister.cells.${k}.text`);
      }
    }

    const centreTl = await getCentreTimeline(
      scope,
      { dimension: "cost_centre", centreId: ccChildId },
      client,
    );
    expect(centreTl.events.length).toBeGreaterThan(0);
    for (const ev of centreTl.events) {
      assertContainsNoUuid(ev.title, "centreTimeline.title");
      assertContainsNoUuid(ev.summary, "centreTimeline.summary");
      assertContainsNoUuid(ev.badgeLabel, "centreTimeline.badgeLabel");
      assertContainsNoUuid(ev.linkLabel, "centreTimeline.linkLabel");
      assertContainsNoUuid(ev.actorName, "centreTimeline.actorName");
      assertContainsNoUuid(ev.diffSummary ?? "", "centreTimeline.diffSummary");
      for (const lnk of ev.links) {
        assertContainsNoUuid(lnk.label, "centreTimeline.links.label");
      }
    }

    const vTl = await getVoucherCausalTimeline(scope, voucherId, client);
    expect(vTl.events.length).toBeGreaterThan(0);
    for (const ev of vTl.events) {
      assertContainsNoUuid(ev.summary, "voucherTimeline.summary");
      assertContainsNoUuid(ev.actorName, "voucherTimeline.actorName");
    }

    const gTl = await getGlobalControllingTimeline(scope, {}, client);
    expect(gTl.events.length).toBeGreaterThan(0);
    for (const ev of gTl.events) {
      assertContainsNoUuid(ev.summary, "globalTimeline.summary");
    }

    const sampleText = `Cost centre ${ccChildId} locked`;
    const cleaned = formatUuidSafeErrorText(
      sampleText,
      new Map([[ccChildId, "Paharganj Warehouse"]]),
    );
    assertContainsNoUuid(cleaned, "formatUuidSafeErrorText");
    expect(cleaned).toContain("Paharganj Warehouse");
    expect(stripOrResolveUuidsForDisplay(`Unknown ${companyId}`)).not.toContain(
      companyId,
    );
  });
});
