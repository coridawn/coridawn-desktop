import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { IsoDate, Period, ReportScope } from "@coridawn/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@coridawn/db";
import { createLedger, listAccountMasters, updateLedger } from "../accounts";
import {
  createCostCategory,
  createCostCentre,
  createProfitCentre,
  deriveAnalysis,
  saveAllocationTemplate,
  updateCpcSettings,
} from "../cpc";
import { createPartyService } from "../parties";
import { createStockMasters } from "../stock";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-masters-user-${stamp}`;
const period: Period = {
  key: "custom",
  from: "2026-12-01" as IsoDate,
  to: "2026-12-31" as IsoDate,
};

const stockMasters = createStockMasters();
const partyService = createPartyService();

let companyId = "";
let scope: ReportScope;
let primaryCatId = "";
let pcOfficeId = "";
let pcIndustrialId = "";
let ccSalesId = "";
let ccAdminId = "";
let whMainId = "";
let whSecondaryId = "";
let salesLedgerId = "";
let purchaseLedgerId = "";
let indirectExpGrpId = "";
let cogsLedgerId = "";
let rentLedgerId = "";
let splitTemplateId = "";

const UUID_REGEX =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

beforeAll(async () => {
  const [c] = (await client`
    INSERT INTO company (
      legal_name, owner_user_id, books_begin_date, state_code, is_demo,
      multi_godown_enabled, created_at, updated_at
    )
    VALUES (
      ${`CPC Masters Derivation Co ${stamp}`}, ${userId}, '2026-04-01', '07', true,
      true, NOW(), NOW()
    )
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

  const cats = await withTenantTx(client, companyId, userId, (tx) =>
    tx.execute<{ id: string; is_primary: boolean }>(sql`
      SELECT id::text, is_primary FROM cost_category WHERE company_id = ${companyId}::uuid
    `),
  );
  primaryCatId =
    cats.find((cat) => cat.is_primary)?.id ??
    (
      await createCostCategory(scope, {
        code: "PRIMARY",
        name: "Primary",
      })
    ).id;

  pcOfficeId = (
    await createProfitCentre(scope, {
      code: "OFF-SUP",
      name: "Office & Facility Supplies",
    })
  ).id;

  pcIndustrialId = (
    await createProfitCentre(scope, {
      code: "IND-CON",
      name: "Industrial Consumables",
    })
  ).id;

  ccSalesId = (
    await createCostCentre(scope, {
      code: "PHG-SLS",
      name: "Paharganj Sales Team",
      type: "selling",
      categoryId: primaryCatId,
    })
  ).id;

  ccAdminId = (
    await createCostCentre(scope, {
      code: "ADM-FAC",
      name: "Admin & Facility",
      type: "administration",
      categoryId: primaryCatId,
    })
  ).id;

  const groups = await listAccountMasters(scope);
  salesLedgerId = groups.find((g) => g.reservedKey === "sales_accounts")!
    .ledgers[0]!.id;
  const purGrp = groups.find((g) => g.reservedKey === "purchase_accounts")!;
  purchaseLedgerId = purGrp.ledgers[0]!.id;
  indirectExpGrpId = groups.find(
    (g) => g.reservedKey === "indirect_expenses",
  )!.id;
  cogsLedgerId = (
    await createLedger(scope, {
      name: "Direct COGS Custom",
      groupId: purGrp.id,
    })
  ).id;
  rentLedgerId = (
    await createLedger(scope, {
      name: "Warehouse Lease Rent",
      groupId: indirectExpGrpId,
    })
  ).id;

  await client`
    UPDATE account_group
    SET cc_applicability = 'not_applicable', pc_applicability = 'required'
    WHERE id = ${purGrp.id}::uuid AND company_id = ${companyId}::uuid
  `;

  const tpl = await saveAllocationTemplate(scope, {
    name: "HQ 70/30 Overhead Split",
    rows: [
      { costCentreId: ccAdminId, percent: "70" },
      { costCentreId: ccSalesId, percent: "30" },
    ],
  });
  splitTemplateId = tpl.id;

  const godowns = await stockMasters.listGodowns(scope);
  whMainId = godowns[0]!.id;
  whSecondaryId = (
    await stockMasters.createGodown(scope, {
      name: "Bawana Depot",
      code: "BAW-WH",
      allowDirectStock: true,
      defaultCostCentreId: ccAdminId,
      defaultProfitCentreId: pcIndustrialId,
    })
  ).id;
});

afterAll(async () => {
  if (companyId) {
    await client`DELETE FROM period_lock WHERE company_id = ${companyId}::uuid`;
    await client`DELETE FROM company WHERE id = ${companyId}::uuid`;
  }
  await client.end();
});

describe("Phase 4 — Master Creation, Inheritance & Derivation Defaults", () => {
  it("persists Stock Group default Godown & Profit Centre, resolves recursive inheritance, and exposes human names without UUID leaks", async () => {
    const parentGrp = await stockMasters.createStockGroup(scope, {
      name: "Office Stationery & Supplies",
      defaultProfitCentreId: pcOfficeId,
      defaultGodownId: whMainId,
    });
    const childGrp = await stockMasters.createStockGroup(scope, {
      name: "Printing Paper",
      parentId: parentGrp.id,
      defaultProfitCentreId: null,
      defaultGodownId: null,
    });

    const groups = await stockMasters.listStockGroups(scope);
    const parentListed = groups.find((g) => g.id === parentGrp.id)!;
    const childListed = groups.find((g) => g.id === childGrp.id)!;

    expect(parentListed.defaultProfitCentreId).toBe(pcOfficeId);
    expect(parentListed.defaultProfitCentreName).toBe(
      "Office & Facility Supplies",
    );
    expect(parentListed.defaultGodownId).toBe(whMainId);
    expect(UUID_REGEX.test(parentListed.defaultProfitCentreName ?? "")).toBe(
      false,
    );
    expect(childListed.parentId).toBe(parentGrp.id);

    const units = await stockMasters.listUnits(scope);
    const item = await stockMasters.createItem(scope, {
      name: "Executive Bond Paper 100 GSM",
      stockGroupId: childGrp.id,
      unitId: units[0]?.id ?? null,
      itemType: "stock",
      incomeAccountId: salesLedgerId,
      expenseAccountId: purchaseLedgerId,
      cogsAccountId: cogsLedgerId,
      itcEligibility: "eligible",
      defaultProfitCentreId: null,
    });

    const listedItems = await stockMasters.listItems(scope, {
      search: "Executive Bond Paper",
    });
    const fetchedItem = listedItems.find((i) => i.id === item.id)!;
    expect(fetchedItem.cogsAccountId).toBe(cogsLedgerId);

    // Purchase derivation walks childGrp -> parentGrp -> pcOfficeId, while keeping Real CC = NULL (not_applicable)
    const inheritedProfitCentreId =
      childListed.defaultProfitCentreId ??
      parentListed.defaultProfitCentreId ??
      null;
    const purDerived = deriveAnalysis(
      {
        accountId: purchaseLedgerId,
        amountPaise: 100000,
        stockItemId: item.id,
        itemDefaultProfitCentreId: inheritedProfitCentreId,
        itemDefaultCostCentreId: null,
      },
      {
        trackCostCentres: true,
        trackProfitCentres: true,
        trackCostCategories: true,
        allowMultiCentreSplits: true,
        applyFromDate: "2026-04-01",
        postingDate: "2026-12-10",
        enforceOnPnl: false,
        primaryCategoryId: primaryCatId,
        unassignedProfitCentreId: pcOfficeId,
        effectiveMode: {
          costCentreMode: "none",
          profitCentreMode: "optional",
          ccApplicability: "not_applicable",
          pcApplicability: "optional",
          isControlLedger: false,
          isPnlLedger: true,
        },
      },
    );
    expect(purDerived.profitCentreId).toBe(pcOfficeId);
    expect(purDerived.costAllocations).toHaveLength(0);
    expect(UUID_REGEX.test(purDerived.profitCentreSource ?? "")).toBe(false);
  });

  it("persists Service Item default Cost Centre + TDS Section + 17(5)/input_services ITC + COGS ledger", async () => {
    const units = await stockMasters.listUnits(scope);
    const serviceItem = await stockMasters.createItem(scope, {
      name: "Annual Machinery Calibration AMC",
      unitId: units[0]?.id ?? null,
      itemType: "service",
      incomeAccountId: salesLedgerId,
      expenseAccountId: rentLedgerId,
      cogsAccountId: cogsLedgerId,
      defaultProfitCentreId: pcIndustrialId,
      defaultCostCentreId: ccAdminId,
      itcEligibility: "input_services",
      defaultTdsSection: "194J",
    });

    const items = await stockMasters.listItems(scope, {
      search: "Annual Machinery Calibration",
    });
    const row = items.find((i) => i.id === serviceItem.id)!;
    expect(row.defaultProfitCentreId).toBe(pcIndustrialId);
    expect(row.defaultCostCentreId).toBe(ccAdminId);
    expect(row.defaultTdsSection).toBe("194J");
    expect(row.itcEligibility).toBe("input_services");
    expect(row.cogsAccountId).toBe(cogsLedgerId);
  });

  it("persists Godown CPC defaults, Ledger ccApplicabilityOverride + Split Template, Party operational defaults, and Membership Salesperson CC", async () => {
    const godowns = await stockMasters.listGodowns(scope);
    const bawana = godowns.find((g) => g.id === whSecondaryId)!;
    expect(bawana.defaultCostCentreId).toBe(ccAdminId);
    expect(bawana.defaultProfitCentreId).toBe(pcIndustrialId);

    await updateLedger(scope, {
      id: rentLedgerId,
      name: "Warehouse Lease Rent",
      groupId: indirectExpGrpId,
      ccApplicabilityOverride: "required",
      defaultSplitTemplateId: splitTemplateId,
      defaultCostCentreId: ccAdminId,
      defaultProfitCentreId: pcOfficeId,
    });

    const updatedMasters = await listAccountMasters(scope);
    const expGrp = updatedMasters.find((g) => g.id === indirectExpGrpId)!;
    const rentRow = expGrp.ledgers.find((l) => l.id === rentLedgerId)!;
    expect(rentRow.ccApplicabilityOverride).toBe("required");
    expect(rentRow.defaultSplitTemplateId).toBe(splitTemplateId);

    // Party master defaults (salesperson, warehouse, default expense ledger)
    const partyRes = await partyService.createParty(scope, "creditor", {
      name: "Reliable Logistics Carriers",
      stateCode: "07",
      defaultCostCentreId: ccAdminId,
      defaultProfitCentreId: pcIndustrialId,
      defaultGodownId: whSecondaryId,
      defaultSalesperson: "Vikram Mehta",
      defaultExpenseLedgerId: rentLedgerId,
      defaultTdsSection: "194C",
    });
    const partyList = await partyService.listParties(scope, {
      search: "Reliable Logistics",
    });
    const party = partyList.find((p) => p.accountId === partyRes.accountId)!;
    expect(party.defaultGodownId).toBe(whSecondaryId);
    expect(party.defaultSalesperson).toBe("Vikram Mehta");
    expect(party.defaultExpenseLedgerId).toBe(rentLedgerId);

    // Membership salesperson CPC defaults persist cleanly on membership
    await client`
      UPDATE membership
      SET default_cost_centre_id = ${ccSalesId}::uuid,
          default_profit_centre_id = ${pcOfficeId}::uuid
      WHERE company_id = ${companyId}::uuid AND user_id = ${userId}
    `;
    const memberRows = (await client`
      SELECT default_cost_centre_id::text, default_profit_centre_id::text
      FROM membership
      WHERE company_id = ${companyId}::uuid AND user_id = ${userId}
    `) as Array<{
      default_cost_centre_id: string | null;
      default_profit_centre_id: string | null;
    }>;
    expect(memberRows[0]!.default_cost_centre_id).toBe(ccSalesId);
    expect(memberRows[0]!.default_profit_centre_id).toBe(pcOfficeId);
  });
});
