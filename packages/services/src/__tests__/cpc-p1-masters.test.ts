import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import {
  bulkUpdateCostCentres,
  commitImportCpcMastersCsv,
  createCostCategory,
  createCostCentre,
  createProfitCentre,
  deleteOrArchiveCostCentre,
  deleteOrArchiveProfitCentre,
  dryRunImportCpcMastersCsv,
  exportCpcMastersCsv,
  exportTallyCostCentresXml,
  getCpcSettings,
  importTallyCostCentresXml,
  isCentreSelectableOnDate,
  isCpcEnabled,
  listCostCategories,
  listCostCentres,
  listProfitCentres,
  runCpcSetupWizard,
  updateCostCentre,
  updateCpcSettings,
} from "../cpc";

const client = createSql();
const stamp = Date.now();
const userId = `cpc-p1-user-${stamp}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

let companyId = "";
let companyBId = "";
let scope: ReportScope;
let scopeB: ReportScope;

beforeAll(async () => {
  const [c1] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC P1 Test Co ${stamp}`}, ${userId}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyId = c1!.id;
  scope = { companyId, userId, period };

  await withTenantTx(client, companyId, userId, async (tx) => {
    await seedCompanyMasters({ tx, companyId });
  });

  const [c2] = (await client`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`CPC P1 Other Co ${stamp}`}, ${`other-${stamp}`}, '2026-04-01', NOW(), NOW())
    RETURNING id
  `) as { id: string }[];
  companyBId = c2!.id;
  scopeB = { companyId: companyBId, userId: `other-${stamp}`, period };
  await withTenantTx(client, companyBId, `other-${stamp}`, async (tx) => {
    await seedCompanyMasters({ tx, companyId: companyBId });
  });
});

afterAll(async () => {
  await client`DELETE FROM company WHERE id IN (${companyId}::uuid, ${companyBId}::uuid)`;
  await client.end();
});

describe("CPC Phase 1: Enablement, Wizard, Masters & Import/Export", () => {
  it("defaults cost_profit_centres_enabled to false and seeds Primary Cost Category & system Unassigned profit centre", async () => {
    const settings = await getCpcSettings(scope);
    expect(settings.costProfitCentresEnabled).toBe(false);
    expect(isCpcEnabled(settings.costProfitCentresEnabled)).toBe(false);

    const cats = await listCostCategories(scope);
    expect(
      cats.some((c) => c.isPrimary && c.name === "Primary Cost Category"),
    ).toBe(true);

    const pcs = await listProfitCentres(scope);
    const unassigned = pcs.find((p) => p.isSystem);
    expect(unassigned?.name).toBe("Unassigned");
  });

  it("runs Manufacturing 3-step setup wizard atomically and protects system Unassigned profit centre", async () => {
    const res = await runCpcSetupWizard(scope, {
      trackDepartments: true,
      trackProjects: true,
      trackBranches: true,
      trackChannels: false,
      templateId: "manufacturing",
      mandatoryAccountGroupIds: [],
      defaultSalesProfitCentreCode: "MFG-1",
    });
    expect(res.createdCostCentres).toBe(7);
    expect(res.createdProfitCentres).toBe(2);
    expect(res.settings.costProfitCentresEnabled).toBe(true);
    expect(res.settings.trackCostCategories).toBe(true);

    const ccs = await listCostCentres(scope);
    const mach = ccs.find((c) => c.code === "PROD-MACH");
    expect(mach?.fullPathLabel).toBe("Production › Machining");
    expect(mach?.depth).toBe(2);

    const pcs = await listProfitCentres(scope);
    const unassigned = pcs.find((p) => p.isSystem)!;
    await expect(
      deleteOrArchiveProfitCentre(scope, unassigned.id),
    ).rejects.toThrow(/Unassigned/);
  });

  it("enforces duplicate sibling rejection, cycle protection, max depth 6, and date/status validity", async () => {
    const cats = await listCostCategories(scope);
    const primaryCat = cats.find((c) => c.isPrimary)!;
    const ccs = await listCostCentres(scope, { categoryId: primaryCat.id });
    const prod = ccs.find((c) => c.code === "PROD")!;

    await expect(
      createCostCentre(scope, {
        categoryId: primaryCat.id,
        parentId: prod.id,
        name: "Machining",
      }),
    ).rejects.toThrow(/Machining already exists under Production/i);

    const mach = ccs.find((c) => c.code === "PROD-MACH")!;
    await expect(
      updateCostCentre(scope, prod.id, { parentId: mach.id }),
    ).rejects.toThrow(/cycle/i);

    // Depth 1 -> 2 -> 3 -> 4 -> 5 -> 6 succeeds; depth 7 throws
    let parentId = mach.id; // currently depth 2
    for (let d = 3; d <= 6; d++) {
      const child = await createCostCentre(scope, {
        categoryId: primaryCat.id,
        parentId,
        code: `D-${d}`,
        name: `Depth ${d}`,
      });
      expect(child.depth).toBe(d);
      parentId = child.id;
    }
    await expect(
      createCostCentre(scope, {
        categoryId: primaryCat.id,
        parentId,
        code: "D-7",
        name: "Depth 7",
      }),
    ).rejects.toThrow(/depth 6/i);

    // Delete leaf D-6 (unused -> hard delete)
    const leaf = (await listCostCentres(scope)).find((c) => c.code === "D-6")!;
    const del = await deleteOrArchiveCostCentre(scope, leaf.id);
    expect(del.mode).toBe("deleted");

    // Blocking a centre makes it non-selectable for new postings while preserving visibility
    const blocked = await updateCostCentre(scope, leaf.parentId!, {
      status: "blocked",
    });
    expect(isCentreSelectableOnDate(blocked, "2026-04-15").selectable).toBe(
      false,
    );

    await updateCostCentre(scope, blocked.id, { status: "active" });

    // Bulk action
    const d4 = (await listCostCentres(scope)).find((c) => c.code === "D-4")!;
    await bulkUpdateCostCentres(scope, { ids: [d4.id], action: "block" });
    const d4After = (await listCostCentres(scope)).find((c) => c.id === d4.id)!;
    expect(d4After.status).toBe("blocked");
  });

  it("isolates tenants cleanly via RLS and validates settings toggle", async () => {
    const ccsB = await listCostCentres(scopeB);
    expect(ccsB).toHaveLength(0);

    const updated = await updateCpcSettings(scopeB, {
      costProfitCentresEnabled: true,
      trackCostCentres: true,
    });
    expect(updated.costProfitCentresEnabled).toBe(true);
    const catB = await createCostCategory(scopeB, {
      code: "JOB",
      name: "Job Costing",
    });
    expect(catB.name).toBe("Job Costing");
  });

  it("imports Tally XML with nested cost centres and 2 categories + exports formula-safe CSV", async () => {
    const tallyXml = `
      <ENVELOPE>
        <BODY>
          <IMPORTDATA>
            <REQUESTDATA>
              <TALLYMESSAGE><COSTCATEGORY NAME="Branch Category"><NAME>Branch Category</NAME></COSTCATEGORY></TALLYMESSAGE>
              <TALLYMESSAGE><COSTCATEGORY NAME="Project Category"><NAME>Project Category</NAME></COSTCATEGORY></TALLYMESSAGE>
              <TALLYMESSAGE><COSTCENTRE NAME="North Region"><NAME>North Region</NAME><CATEGORY>Branch Category</CATEGORY><PARENT>Primary</PARENT></COSTCENTRE></TALLYMESSAGE>
              <TALLYMESSAGE><COSTCENTRE NAME="Delhi Hub"><NAME>Delhi Hub</NAME><CATEGORY>Branch Category</CATEGORY><PARENT>North Region</PARENT></COSTCENTRE></TALLYMESSAGE>
              <TALLYMESSAGE><COSTCENTRE NAME="ERP Rollout"><NAME>ERP Rollout</NAME><CATEGORY>Project Category</CATEGORY><PARENT>Primary</PARENT></COSTCENTRE></TALLYMESSAGE>
            </REQUESTDATA>
          </IMPORTDATA>
        </BODY>
      </ENVELOPE>
    `;
    const imp = await importTallyCostCentresXml(scopeB, tallyXml);
    expect(imp.categoriesCreated).toBe(2);
    expect(imp.costCentresCreated).toBe(3);

    const bCentres = await listCostCentres(scopeB);
    const delhi = bCentres.find((c) => c.name === "Delhi Hub")!;
    expect(delhi.fullPathLabel).toBe("North Region › Delhi Hub");
    expect(delhi.categoryName).toBe("Branch Category");

    const exportedXml = await exportTallyCostCentresXml(scopeB);
    expect(exportedXml).toContain("Delhi Hub");
    expect(exportedXml).toContain("Branch Category");

    // CSV formula-injection guard + dry-run validation
    const dangerousPc = await createProfitCentre(scopeB, {
      code: "FORM",
      name: "=SUM(A1:A2)",
    });
    expect(dangerousPc.name).toBe("=SUM(A1:A2)");
    const csvExport = await exportCpcMastersCsv(scopeB, "profit_centre");
    expect(csvExport).toContain("'=SUM(A1:A2)");

    const badDryRun = await dryRunImportCpcMastersCsv(
      scopeB,
      "cost_centre",
      "code,name,type,status\n,Missing Code,production,active",
    );
    expect(badDryRun.errorCount).toBe(1);

    const goodCommit = await commitImportCpcMastersCsv(
      scopeB,
      "cost_centre",
      "code,name,category,parent_code,type,status\nRND,R&D Lab,Primary Cost Category,,production,active",
    );
    expect(goodCommit.created).toBe(1);
    expect(goodCommit.errors).toHaveLength(0);
  });
});
