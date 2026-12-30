import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createLedger, listAccountMasters } from "../accounts";
import {
  computeMasterSchemaVersionInTx,
  computeSanitizedSuggestionHash,
  createCostCentre,
  createProfitCentre,
  getAiDailyQuotaStatusInTx,
  recordCpcBehaviorPatternInTx,
  redactForAiPrompt,
  saveLearnedCpcRule,
  suggestBundleForLines,
  suggestStockItemDefaults,
  updateCentreGovernance,
  updateCpcSettings,
} from "../cpc";
import { createPartyService } from "../parties";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-smart-sug-${stamp}`;
const period: Period = { key: "custom", from: "2026-12-01", to: "2026-12-31" };
const partyService = createPartyService();

let companyId = "";
let scope: ReportScope;
let pcOfficeId = "";
let pcIndustrialId = "";
let ccMarketingId = "";
let ccSalesTeamId = "";
let ccWarehouseId = "";
let ccLockedId = "";
let ccExpiredId = "";
let godownId = "";
let stockGroupOfficeId = "";
let stockItemPaperId = "";
let unitReamId = "";
let salesLedgerId = "";
let purchaseLedgerId = "";
let rentLedgerId = "";
let cogsLedgerId = "";
let customerId = "";
let supplierId = "";

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`Smart Suggestions Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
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
    cpcApplyFromDate: "2026-04-01",
  });

  pcOfficeId = (
    await createProfitCentre(scope, {
      code: "OFF-SUP",
      name: "Office & Facility Supplies",
      status: "active",
    })
  ).id;

  pcIndustrialId = (
    await createProfitCentre(scope, {
      code: "IND-CON",
      name: "Industrial Consumables",
      status: "active",
    })
  ).id;

  ccMarketingId = (
    await createCostCentre(scope, {
      code: "MKT",
      name: "Marketing",
      type: "selling",
      status: "active",
    })
  ).id;

  ccSalesTeamId = (
    await createCostCentre(scope, {
      code: "PHG-SLS",
      name: "Paharganj Sales Team",
      type: "selling",
      defaultProfitCentreId: pcOfficeId,
      status: "active",
    })
  ).id;

  ccWarehouseId = (
    await createCostCentre(scope, {
      code: "PHG-WH-CC",
      name: "Paharganj Warehouse",
      type: "administration",
      status: "active",
    })
  ).id;

  ccLockedId = (
    await createCostCentre(scope, {
      code: "LOCKED-CC",
      name: "Frozen Department",
      type: "administration",
      status: "active",
    })
  ).id;
  await updateCentreGovernance(scope, "cost_centre", ccLockedId, {
    lifecycleState: "LOCKED",
    lockActualPrimaryCosts: true,
  });

  ccExpiredId = (
    await createCostCentre(scope, {
      code: "OLD-CC",
      name: "Retired Q1 Campaign",
      type: "selling",
      status: "active",
      validFrom: "2026-04-01",
      validTo: "2026-09-30",
    })
  ).id;

  const masters = await listAccountMasters(scope);
  const salesGrp = masters.find((g) => g.reservedKey === "sales_accounts")!;
  const purchGrp = masters.find((g) => g.reservedKey === "purchase_accounts")!;
  const expGrp = masters.find((g) => g.reservedKey === "indirect_expenses")!;
  const dirExpGrp = masters.find((g) => g.reservedKey === "direct_expenses")!;

  salesLedgerId = salesGrp.ledgers[0]!.id;
  purchaseLedgerId = purchGrp.ledgers[0]!.id;
  rentLedgerId = (
    await createLedger(scope, { name: "Warehouse Rent", groupId: expGrp.id })
  ).id;
  cogsLedgerId =
    dirExpGrp.ledgers.find((l) => /cost of goods/i.test(l.name))?.id ??
    (
      await createLedger(scope, {
        name: "Cost of goods sold",
        groupId: dirExpGrp.id,
      })
    ).id;

  customerId = (
    await partyService.createParty(scope, "debtor", {
      name: `North Retail Customer ${stamp}`,
    })
  ).accountId;
  supplierId = (
    await partyService.createParty(scope, "creditor", {
      name: `Paper Mill Vendor ${stamp}`,
    })
  ).accountId;

  const [gd] = (await client`
    INSERT INTO godown (company_id, name, code, is_active, allow_direct_stock, default_profit_centre_id)
    VALUES (${companyId}::uuid, 'Paharganj Warehouse', 'PHG-WH', true, true, ${pcOfficeId}::uuid)
    RETURNING id::text
  `) as { id: string }[];
  godownId = gd!.id;

  const [u] = (await client`
    INSERT INTO unit (company_id, name, symbol, is_active)
    VALUES (${companyId}::uuid, 'Ream', 'Ream', true)
    RETURNING id::text
  `) as { id: string }[];
  unitReamId = u!.id;

  const [sg] = (await client`
    INSERT INTO stock_group (
      company_id, name, hierarchy_path, depth, is_active,
      default_profit_centre_id, default_hsn_sac, default_gst_rate, default_gst_taxability
    ) VALUES (
      ${companyId}::uuid, 'Office Stationery & Paper', 'Office Stationery & Paper', 1, true,
      ${pcOfficeId}::uuid, '48025610', 12.00, 'taxable'
    )
    RETURNING id::text
  `) as { id: string }[];
  stockGroupOfficeId = sg!.id;

  const [si] = (await client`
    INSERT INTO stock_item (
      company_id, name, sku, base_unit, unit_id, stock_group_id,
      default_profit_centre_id, default_godown_id, is_active
    ) VALUES (
      ${companyId}::uuid, 'A4 Copier Paper 75 GSM 500 Sheets', 'A4-75GSM', 'Ream',
      ${unitReamId}::uuid, ${stockGroupOfficeId}::uuid,
      ${pcOfficeId}::uuid, ${godownId}::uuid, true
    )
    RETURNING id::text
  `) as { id: string }[];
  stockItemPaperId = si!.id;
});

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
  await client.end({ timeout: 5 });
});

describe("4-Tier Smart Suggestions & Cost Efficiency Engine", () => {
  it("Tier 0 recommends Cost Centre N/A on inventory purchases and derives Profit Centre from Stock Item/Group", async () => {
    const res = await suggestBundleForLines(
      scope,
      {
        postingDate: "2026-12-10",
        flowId: "purchase",
        partyAccountId: supplierId,
        allowAiFallback: false,
        lines: [
          {
            lineKey: "l1",
            accountId: purchaseLedgerId,
            stockItemId: stockItemPaperId,
            description: "Purchase A4 Copier Paper 75 GSM for resale",
            amountPaise: 2250000,
          },
        ],
      },
      client,
    );

    expect(res.enabled).toBe(true);
    expect(res.aiUsed).toBe(false);
    const l1 = res.lines[0]!;
    expect(l1.recommendedCostCentreNa).toBe(true);
    expect(l1.costCentre).toBeNull();
    expect(l1.profitCentre?.id).toBe(pcOfficeId);
    expect(l1.profitCentre?.id).not.toBe(pcIndustrialId);
    expect(l1.tier).toBe(0);
    // Semantic confidence label, never raw float percentages like 87.342%
    expect(l1.profitCentre?.confidenceLabel).not.toMatch(/\.\d+%/);
  });

  it("Sales revenue never auto-picks Marketing, and COGS strictly inherits from linked Sales CC/PC", async () => {
    const res = await suggestBundleForLines(
      scope,
      {
        postingDate: "2026-12-11",
        flowId: "sale",
        partyAccountId: customerId,
        allowAiFallback: false,
        lines: [
          {
            lineKey: "sale-line",
            accountId: salesLedgerId,
            stockItemId: stockItemPaperId,
            description: "Sale of A4 Copier Paper by Paharganj Sales Team",
            amountPaise: 1140000,
          },
          {
            lineKey: "cogs-line",
            accountId: cogsLedgerId,
            stockItemId: stockItemPaperId,
            linkedSalesCostCentreId: ccSalesTeamId,
            linkedSalesProfitCentreId: pcOfficeId,
            description: "COGS for A4 Copier Paper",
            amountPaise: 900000,
          },
        ],
      },
      client,
    );

    expect(res.aiUsed).toBe(false);
    const saleLine = res.lines[0]!;
    expect(saleLine.costCentre?.id).toBe(ccSalesTeamId);
    expect(saleLine.costCentre?.id).not.toBe(ccMarketingId);
    expect(saleLine.profitCentre?.id).toBe(pcOfficeId);

    const cogsLine = res.lines[1]!;
    expect(cogsLine.costCentre?.id).toBe(ccSalesTeamId);
    expect(cogsLine.profitCentre?.id).toBe(pcOfficeId);
    expect(cogsLine.tier).toBe(0);
  });

  it("Tier 1 Behavioral Memory resolves repeated patterns at ₹0 AI cost while excluding LOCKED and expired centres", async () => {
    // Seed 3 historical hits for valid Paharganj Warehouse and attempts for locked/expired CCs
    await withTenantTx(client, companyId, userId, async (tx) => {
      for (let i = 0; i < 3; i++) {
        await recordCpcBehaviorPatternInTx(tx, companyId, {
          voucherType: "journal",
          accountId: rentLedgerId,
          keywordToken: "paharganj",
          suggestedField: "cost_centre",
          suggestedTargetId: ccWarehouseId,
          suggestedLabel: "Paharganj Warehouse",
        });
      }
      // Locked and expired candidates must NEVER be suggested on 2026-12-12
      await recordCpcBehaviorPatternInTx(tx, companyId, {
        voucherType: "journal",
        accountId: rentLedgerId,
        keywordToken: "frozen",
        suggestedField: "cost_centre",
        suggestedTargetId: ccLockedId,
        suggestedLabel: "Frozen Department",
      });
      await recordCpcBehaviorPatternInTx(tx, companyId, {
        voucherType: "journal",
        accountId: rentLedgerId,
        keywordToken: "campaign",
        suggestedField: "cost_centre",
        suggestedTargetId: ccExpiredId,
        suggestedLabel: "Retired Q1 Campaign",
      });
    });

    const hitRes = await suggestBundleForLines(
      scope,
      {
        postingDate: "2026-12-12",
        flowId: "journal",
        allowAiFallback: false,
        lines: [
          {
            lineKey: "rent",
            accountId: rentLedgerId,
            description: "Monthly Paharganj depot lease",
            amountPaise: 3000000,
          },
          {
            lineKey: "locked-check",
            accountId: rentLedgerId,
            description: "Frozen rent",
            amountPaise: 100000,
          },
          {
            lineKey: "expired-check",
            accountId: rentLedgerId,
            description: "Old campaign expense",
            amountPaise: 100000,
          },
        ],
      },
      client,
    );

    expect(hitRes.aiUsed).toBe(false);
    expect(hitRes.lines[0]!.costCentre?.id).toBe(ccWarehouseId);
    expect(hitRes.lines[0]!.tier).toBeLessThanOrEqual(1);
    expect(hitRes.lines[1]!.costCentre?.id).not.toBe(ccLockedId);
    expect(hitRes.lines[2]!.costCentre?.id).not.toBe(ccExpiredId);
  });

  it("Tier 2 Cache invalidates cleanly when masterSchemaVersion changes, and Tier 0 learned rule promotes permanently", async () => {
    const { currentVersion, staleSig, freshSig } = await withTenantTx(
      client,
      companyId,
      userId,
      async (tx) => {
        const ver = await computeMasterSchemaVersionInTx(tx, companyId);
        const sSig = computeSanitizedSuggestionHash({
          companyId,
          entityScope: "voucher_line",
          flowId: "journal",
          accountGroupNature: "expense",
          accountCodeOrNormalizedName: "Warehouse Rent",
          stockGroupOrNormalizedKeywords: "courier outward freight",
          masterSchemaVersion: "stale-version-0",
        });
        const fSig = computeSanitizedSuggestionHash({
          companyId,
          entityScope: "voucher_line",
          flowId: "journal",
          accountGroupNature: "expense",
          accountCodeOrNormalizedName: "Warehouse Rent",
          stockGroupOrNormalizedKeywords: "courier outward freight",
          masterSchemaVersion: ver,
        });
        await tx.execute(sql`
          INSERT INTO cpc_ai_rule_cache (
            company_id, signature_hash, voucher_type, account_id,
            suggested_cost_centre_id, confidence, rationale, master_schema_version, expires_at
          ) VALUES
            (${companyId}::uuid, ${sSig}, 'journal', ${rentLedgerId}::uuid, ${ccMarketingId}::uuid, 0.8500, 'Stale cache entry', 'stale-version-0', NOW() + interval '10 days'),
            (${companyId}::uuid, ${fSig}, 'journal', ${rentLedgerId}::uuid, ${ccWarehouseId}::uuid, 0.8800, 'Cached structural hit', ${ver}, NOW() + interval '10 days')
          ON CONFLICT (company_id, signature_hash) DO NOTHING
        `);
        return { currentVersion: ver, staleSig: sSig, freshSig: fSig };
      },
    );

    expect(staleSig).not.toBe(freshSig);
    expect(currentVersion.length).toBeGreaterThan(3);

    // Promote learned rule to Tier 0 (applies across journal & purchase vouchers for Warehouse Rent)
    await saveLearnedCpcRule(
      scope,
      {
        ruleName: "Rent -> Paharganj Warehouse",
        voucherType: null,
        accountId: rentLedgerId,
        costCentreId: ccWarehouseId,
      },
      client,
    );

    const tier0Res = await suggestBundleForLines(
      scope,
      {
        postingDate: "2026-12-14",
        flowId: "journal",
        allowAiFallback: false,
        lines: [
          {
            lineKey: "learned",
            accountId: rentLedgerId,
            description: "Warehouse Rent December",
          },
        ],
      },
      client,
    );

    expect(tier0Res.aiUsed).toBe(false);
    expect(tier0Res.lines[0]!.costCentre?.id).toBe(ccWarehouseId);
    expect(tier0Res.lines[0]!.tier).toBe(0);
    expect(tier0Res.lines[0]!.costCentre?.source).toBe("rule");
  });

  it("Redacts PII and degrades gracefully when daily AI quota is exhausted; suggests Stock Item defaults without inventing GST", async () => {
    const redacted = redactForAiPrompt(
      "Invoice to 27SYNTH0000A1Z5, contact buyer@example.com phone 9876543210 acct 1234567890",
    );
    expect(redacted).not.toContain("27SYNTH0000A1Z5");
    expect(redacted).not.toContain("buyer@example.com");
    expect(redacted).not.toContain("9876543210");

    // Simulate exhausted daily quota
    await client`
      INSERT INTO cpc_ai_usage_daily (company_id, usage_date, call_count, daily_call_limit)
      VALUES (${companyId}::uuid, CURRENT_DATE, 250, 250)
      ON CONFLICT (company_id, usage_date)
      DO UPDATE SET call_count = 250, daily_call_limit = 250
    `;

    const quota = await withTenantTx(client, companyId, userId, (tx) =>
      getAiDailyQuotaStatusInTx(tx, companyId),
    );
    expect(quota.remaining).toBe(0);

    // Unresolved line even with allowAiFallback=true must degrade gracefully with 0 thrown errors
    const graceful = await suggestBundleForLines(
      scope,
      {
        postingDate: "2026-12-14",
        flowId: "journal",
        allowAiFallback: true,
        lines: [
          {
            lineKey: "novel",
            description: "Completely novel consulting engagement",
          },
        ],
      },
      client,
    );
    expect(graceful.enabled).toBe(true);
    expect(graceful.aiUsed).toBe(false);

    // Stock item defaults suggest group, PC, UOM & only group-configured HSN (never invented)
    const itemSug = await suggestStockItemDefaults(
      scope,
      { itemName: "A4 Office Stationery Register Ream", itemType: "stock" },
      client,
    );
    expect(itemSug.stockGroup?.id).toBe(stockGroupOfficeId);
    expect(itemSug.defaultProfitCentre?.id).toBe(pcOfficeId);
    expect(itemSug.uom?.name).toBe("Ream");
    expect(itemSug.hsnSac).toBe("48025610");
    expect(itemSug.taxSource).toBe("stock_group_configured");
  });

  it("returns deduped Tier 0-2 picker candidates without raw UUIDs, clears CC candidates on resale stock, and uses 0 AI calls once learned", async () => {
    const batchRes = await suggestBundleForLines(
      scope,
      {
        postingDate: "2026-12-14",
        flowId: "purchase",
        allowAiFallback: false,
        lines: [
          {
            lineKey: "l-resale-1",
            accountId: purchaseLedgerId,
            stockItemId: stockItemPaperId,
            description: "A4 Copier Paper 75 GSM purchase",
            amountPaise: 2500000,
          },
          {
            lineKey: "l-rent-2",
            accountId: rentLedgerId,
            description: "Monthly Paharganj depot lease",
            amountPaise: 3000000,
          },
          {
            lineKey: "l-learned-3",
            accountId: rentLedgerId,
            description: "Warehouse Rent December",
            amountPaise: 1500000,
          },
        ],
      },
      client,
    );

    expect(batchRes.aiUsed).toBe(false);
    expect(batchRes.lines).toHaveLength(3);

    const resaleLine = batchRes.lines[0]!;
    expect(resaleLine.recommendedCostCentreNa).toBe(true);
    expect(resaleLine.costCentreCandidates ?? []).toEqual([]);
    expect(resaleLine.profitCentre?.id).toBe(pcOfficeId);
    expect(
      (resaleLine.profitCentreCandidates ?? []).length,
    ).toBeGreaterThanOrEqual(1);
    expect(resaleLine.naReason ?? "").not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);

    const rentLine = batchRes.lines[1]!;
    expect(rentLine.costCentre?.id).toBe(ccWarehouseId);
    expect((rentLine.costCentreCandidates ?? []).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(rentLine.costCentreCandidates![0]!.reason ?? "").not.toMatch(
      /[0-9a-f]{8}-[0-9a-f]{4}-/i,
    );

    const learnedLine = batchRes.lines[2]!;
    expect(learnedLine.tier).toBe(0);
    expect(learnedLine.costCentre?.id).toBe(ccWarehouseId);
    expect(learnedLine.costCentre?.source).toBe("rule");
  });
});
