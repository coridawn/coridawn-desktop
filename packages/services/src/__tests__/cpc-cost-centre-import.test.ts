import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import {
  commitImportCpcMastersCsv,
  commitUniversalCostCentreRows,
  createCostCentre,
  createProfitCentre,
  dryRunImportCpcMastersCsv,
  exportCpcMastersCsv,
  getCpcMastersCsvTemplate,
  listCostCentres,
  validateUniversalCostCentreRows,
} from "../cpc";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-cc-imp-user-${stamp}`;
const otherUserId = `cpc-cc-other-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let companyId = "";
let companyBId = "";
let scope: ReportScope;
let scopeB: ReportScope;
let retailPcId = "";
let d2cPcId = "";
let closedPcId = "";
let foreignPcId = "";

beforeAll(async () => {
  await client`
    INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at)
    VALUES
      (${userId}, 'CC Importer Owner', ${`${userId}@example.com`}, NOW(), NOW(), NOW()),
      (${otherUserId}, 'Other Owner', ${`${otherUserId}@example.com`}, NOW(), NOW(), NOW())
    ON CONFLICT (id) DO NOTHING
  `;

  const [c1] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC CC Import Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = c1!.id;
  scope = { companyId, userId, period };

  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });
  await client`
    INSERT INTO membership (company_id, user_id, role, is_active, created_at, updated_at)
    VALUES (${companyId}::uuid, ${userId}, 'owner', true, NOW(), NOW())
    ON CONFLICT DO NOTHING
  `;

  const [c2] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC CC Other Co ${stamp}`}, ${otherUserId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyBId = c2!.id;
  scopeB = { companyId: companyBId, userId: otherUserId, period };
  await withTenantTx(client, companyBId, otherUserId, async (tx) => {
    await seedCompanyMasters({ tx, companyId: companyBId });
  });

  const retailPc = await createProfitCentre(
    scope,
    {
      code: "PC-RET",
      name: "Retail Stores",
      status: "active",
    },
    client,
  );
  retailPcId = retailPc.id;

  const d2cPc = await createProfitCentre(
    scope,
    {
      code: "PC-D2C",
      name: "Online D2C",
      status: "active",
    },
    client,
  );
  d2cPcId = d2cPc.id;

  const closedPc = await createProfitCentre(
    scope,
    {
      code: "PC-OLD",
      name: "Closed Division",
      status: "closed",
    },
    client,
  );
  closedPcId = closedPc.id;

  const foreignPc = await createProfitCentre(
    scopeB,
    {
      code: "PC-FOR",
      name: "Foreign Company Division",
      status: "active",
    },
    client,
  );
  foreignPcId = foreignPc.id;
});

afterAll(async () => {
  await client`DELETE FROM company WHERE id IN (${companyId}::uuid, ${companyBId}::uuid)`;
  await client`DELETE FROM "user" WHERE id IN (${userId}, ${otherUserId})`;
  await client.end();
});

describe("Cost Centre Bulk Import (CPC CSV & Universal Pipeline + Tenant/Profit Centre Guards)", () => {
  it("rejects cross-tenant and closed profit centre IDs in createCostCentre", async () => {
    await expect(
      createCostCentre(
        scope,
        {
          name: "Cross Tenant Leak Attempt",
          defaultProfitCentreId: foreignPcId,
        },
        client,
      ),
    ).rejects.toThrow(/Selected profit centre was not found/i);

    await expect(
      createCostCentre(
        scope,
        {
          name: "Closed PC Attempt",
          defaultProfitCentreId: closedPcId,
        },
        client,
      ),
    ).rejects.toThrow(/Closed profit centres cannot be assigned/i);
  });

  it("includes profit_centre & optional columns in CPC CSV template, dry-run validation, commit & export", async () => {
    const tpl = getCpcMastersCsvTemplate("cost_centre");
    expect(tpl).toContain("profit_centre");
    expect(tpl).toContain("alias");
    expect(tpl).toContain("budget_control_mode");
    expect(tpl).toContain("sort_order");

    const badDry = await dryRunImportCpcMastersCsv(
      scope,
      "cost_centre",
      [
        "code,name,alias,category,parent_code,profit_centre,type,status,valid_from,valid_to,budget_control_mode,sort_order,notes",
        "CC-BAD-PC,Bad PC Row,,Departments,,NonExistentPC,selling,active,2026-04-01,,warn,10,note",
        "CC-CLOSED-PC,Closed PC Row,,Departments,,Closed Division,selling,active,2026-04-01,,warn,10,note",
      ].join("\n"),
      client,
    );
    expect(badDry.errorCount).toBe(2);
    expect(badDry.errors[0]!.error).toContain("NonExistentPC");
    expect(badDry.errors[1]!.error).toContain("closed");

    const goodCsv = [
      "code,name,alias,category,parent_code,profit_centre,type,status,valid_from,valid_to,budget_control_mode,sort_order,notes",
      "CC-WEST,West Sales Hub,West Hub,Regions,,Retail Stores,selling,active,2026-04-01,2027-03-31,warn,15,Regional HQ",
      "CC-MUM,Mumbai Outlet,MUM Store,Regions,CC-WEST,PC-D2C,production,blocked,2026-04-01,,block,25,Showroom unit",
    ].join("\n");

    const commitRes = await commitImportCpcMastersCsv(
      scope,
      "cost_centre",
      goodCsv,
      client,
    );
    expect(commitRes.errors).toEqual([]);
    expect(commitRes.created).toBe(2);

    const list = await listCostCentres(scope, undefined, client);
    const west = list.find((c) => c.code === "CC-WEST");
    const mum = list.find((c) => c.code === "CC-MUM");
    expect(west).toBeDefined();
    expect(west?.defaultProfitCentreId).toBe(retailPcId);
    expect(west?.alias).toBe("West Hub");
    expect(west?.budgetControlMode).toBe("warn");
    expect(west?.sortOrder).toBe(15);
    expect(west?.validFrom).toBe("2026-04-01");
    expect(west?.validTo).toBe("2027-03-31");
    expect(west?.notes).toBe("Regional HQ");

    expect(mum).toBeDefined();
    expect(mum?.parentId).toBe(west?.id);
    expect(mum?.defaultProfitCentreId).toBe(d2cPcId);
    expect(mum?.status).toBe("blocked");
    expect(mum?.budgetControlMode).toBe("block");
    expect(mum?.sortOrder).toBe(25);

    const exported = await exportCpcMastersCsv(scope, "cost_centre", client);
    expect(exported).toContain("Retail Stores");
    expect(exported).toContain("West Hub");
    expect(exported).toContain("warn");
  });

  it("validates and commits universal cost centre rows with parent-child order, dynamic Profit Centre matching, and updates", async () => {
    const valRes = await validateUniversalCostCentreRows(
      scope,
      [
        {
          rowNumber: 2,
          values: {
            name: "Invalid Row",
            profitCentreName: "Ghost PC",
            ownerEmail: "stranger@outside.com",
            parentName: "Invalid Row",
          },
        },
        {
          rowNumber: 3,
          values: {
            name: "Fleet Parent",
            code: "FLT-P",
            profitCentreName: "Retail Stores (PC-RET)",
            ownerEmail: `${userId}@example.com`,
          },
        },
        {
          rowNumber: 4,
          values: {
            name: "Truck MH02",
            code: "FLT-MH02",
            parentName: "Fleet Parent",
            profitCentreName: "PC-D2C",
          },
        },
      ],
      client,
    );

    expect(valRes.errorsByRow.has(2)).toBe(true);
    expect(valRes.errorsByRow.get(2)!.join(" ")).toContain("Ghost PC");
    expect(valRes.errorsByRow.get(2)!.join(" ")).toContain("not a member");
    expect(valRes.errorsByRow.get(2)!.join(" ")).toContain("own parent");
    expect(valRes.errorsByRow.has(3)).toBe(false);
    expect(valRes.errorsByRow.has(4)).toBe(false);

    const commitRes = await commitUniversalCostCentreRows(
      scope,
      {
        orderedRows: [
          {
            rowNumber: 3,
            values: {
              name: "Fleet Parent",
              categoryName: "Vehicles",
              parentName: "",
              code: "FLT-P",
              alias: "Main Fleet",
              profitCentreName: "Retail Stores (PC-RET)",
              type: "project",
              status: "active",
              validFrom: "2026-04-01",
              validTo: "2027-03-31",
              budgetControlMode: "warn",
              sortOrder: "5",
              ownerEmail: `${userId}@example.com`,
              notes: "All fleet trucks",
            },
          },
          {
            rowNumber: 4,
            values: {
              name: "Truck MH02",
              categoryName: "Vehicles",
              parentName: "Fleet Parent",
              code: "FLT-MH02",
              profitCentreName: "PC-D2C",
              type: "project",
              status: "active",
            },
          },
        ],
      },
      client,
    );

    expect(commitRes.errorRows).toEqual([]);
    expect(commitRes.created).toBe(2);

    const list = await listCostCentres(scope, undefined, client);
    const parent = list.find((c) => c.code === "FLT-P");
    const child = list.find((c) => c.code === "FLT-MH02");
    expect(parent?.defaultProfitCentreId).toBe(retailPcId);
    expect(parent?.ownerUserId).toBe(userId);
    expect(parent?.alias).toBe("Main Fleet");
    expect(child?.parentId).toBe(parent?.id);
    expect(child?.defaultProfitCentreId).toBe(d2cPcId);

    // Re-import in update mode and reassign Profit Centre to Unassigned ("")
    const updateRes = await commitUniversalCostCentreRows(
      scope,
      {
        duplicateMode: "update",
        orderedRows: [
          {
            rowNumber: 2,
            values: {
              name: "Truck MH02",
              code: "FLT-MH02",
              profitCentreName: "",
              notes: "Cleared PC",
            },
          },
        ],
      },
      client,
    );
    expect(updateRes.errorRows).toEqual([]);
    expect(updateRes.updated).toBe(1);

    const updatedList = await listCostCentres(scope, undefined, client);
    const updatedChild = updatedList.find((c) => c.code === "FLT-MH02");
    expect(updatedChild?.defaultProfitCentreId).toBeNull();
    expect(updatedChild?.notes).toBe("Cleared PC");
  });
});
