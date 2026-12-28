import { randomUUID } from "node:crypto";
import { sql as drizzleSql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSql, ensureCompanyMasters, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import { createStockMasters } from "../masters";
import { createStockValuation } from "../valuation";
import { syncAutoTasksForCompany } from "../../work-hub/auto-tasks";

const sql = createSql();
const masters = createStockMasters();
const valuation = createStockValuation();

describe("M8 DB Integration: Hydration Parity, Opening Distribution, Batch/Expiry FEFO, Reorder & Work Hub", () => {
  let companyA: string;
  let companyB: string;
  const userA = `m8_user_a_${randomUUID().slice(0, 8)}`;
  const userB = `m8_user_b_${randomUUID().slice(0, 8)}`;
  let groupAId: string;
  let unitAId: string;
  let containerGodownId: string;
  let godown1Id: string;
  let godown2Id: string;

  const scopeA = (): ReportScope => ({
    companyId: companyA,
    userId: userA,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  const scopeB = (): ReportScope => ({
    companyId: companyB,
    userId: userB,
    period: {
      key: "this_fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [coA] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, multi_godown_enabled)
      VALUES ('M8 Sync Test Co A', ${userA}, '27', '2026-04-01', true)
      RETURNING id
    `;
    const [coB] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, multi_godown_enabled)
      VALUES ('M8 Sync Test Co B', ${userB}, '29', '2026-04-01', true)
      RETURNING id
    `;
    companyA = coA!.id;
    companyB = coB!.id;
    await sql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyA}, ${userA}, 'owner', true), (${companyB}, ${userB}, 'owner', true)
    `;

    await withTenantTx(sql, companyA, userA, (tx) =>
      ensureCompanyMasters({ tx, companyId: companyA, userId: userA }),
    );
    await withTenantTx(sql, companyB, userB, (tx) =>
      ensureCompanyMasters({ tx, companyId: companyB, userId: userB }),
    );

    const group = await masters.createStockGroup(scopeA(), {
      name: "M8 Pharmaceuticals",
    });
    groupAId = group.id;

    const unit = await masters.createUnit(scopeA(), {
      name: "StripM8",
      symbol: "STR8",
      uqc: "PAC",
      isSimple: true,
      decimalPlaces: 2,
    });
    unitAId = unit.id;

    const branchGodown = await masters.createGodown(scopeA(), {
      name: "Maharashtra Branch",
      godownType: "sub_godown_group",
      allowDirectStock: false,
      branchGstin: "27AAACM8888F1Z5",
      stateCode: "27",
      city: "Mumbai",
    });
    containerGodownId = branchGodown.id;

    const gd1 = await masters.createGodown(scopeA(), {
      name: "Andheri Cold Store",
      parentId: branchGodown.id,
      godownType: "standard",
      allowDirectStock: true,
      branchGstin: "27AAACM8888F1Z5",
      stateCode: "27",
      city: "Mumbai",
    });
    godown1Id = gd1.id;

    const gd2 = await masters.createGodown(scopeA(), {
      name: "Bhiwandi Depot",
      parentId: branchGodown.id,
      godownType: "standard",
      allowDirectStock: true,
      branchGstin: "27AAACM8888F1Z5",
      stateCode: "27",
      city: "Thane",
    });
    godown2Id = gd2.id;
  });

  afterAll(async () => {
    await sql`DELETE FROM company WHERE id IN (${companyA}::uuid, ${companyB}::uuid)`;
  });

  it("preserves all fields across create -> get -> partial update & reconciles multi-godown batch openings", async () => {
    const created = await masters.createItem(scopeA(), {
      name: "M8 Cefixime 200mg",
      sku: "CEF-200",
      alias: "CEF200",
      description: "Blister pack of 10",
      stockGroupId: groupAId,
      unitId: unitAId,
      defaultGodownId: godown1Id,
      hsnSac: "300490",
      gstRate: "12.00",
      taxability: "taxable",
      sellingPrice: "120.00",
      buyingPrice: "80.00",
      mrp: "135.00",
      reorderLevel: "50.0000",
      reorderMinOrderQty: "20.0000",
      reorderMaxOrderQty: "40.0000",
      isBatchWise: true,
      trackExpiry: true,
      shelfLifeDays: 180,
      expiryAlertDays: 60,
      openingDate: "2026-04-01",
      openingBalances: [
        {
          godownId: godown1Id,
          batchName: "LOT-LATER",
          manufacturingDate: "2026-03-01",
          expiryDate: "2026-09-01",
          quantity: "10.0000",
          rate: "70.00",
        },
        {
          godownId: godown2Id,
          batchName: "LOT-FEFO-1ST",
          manufacturingDate: "2026-01-01",
          expiryDate: "2026-05-01",
          quantity: "15.0000",
          rate: "90.00",
        },
      ],
    });

    expect(created.sku).toBe("CEF-200");
    expect(created.defaultGodownId).toBe(godown1Id);
    expect(created.openingQuantity).toBe("25.000000");
    expect(created.openingValue).toBe("2050.00"); // 700 + 1350
    expect(created.openingRate).toBe("82.000000"); // 2050 / 25
    expect(created.openingDate).toBe("2026-04-01");
    expect(created.isBatchWise).toBe(true);
    expect(created.trackExpiry).toBe(true);
    expect(created.shelfLifeDays).toBe(180);
    expect(created.expiryAlertDays).toBe(60);
    expect(created.reorderLevel).toBe("50.000000");
    expect(created.reorderMinOrderQty).toBe("20.000000");
    expect(created.reorderMaxOrderQty).toBe("40.000000");

    // Partial update: rename only — must NOT clobber SKU, reorder, batch/expiry, or prices
    const updated = await masters.updateItem(scopeA(), created.id, {
      name: "M8 Cefixime 200mg DT",
      version: created.version,
    });
    expect(updated.name).toBe("M8 Cefixime 200mg DT");
    expect(updated.sku).toBe("CEF-200");
    expect(updated.defaultGodownId).toBe(godown1Id);
    expect(updated.reorderMaxOrderQty).toBe("40.000000");
    expect(updated.shelfLifeDays).toBe(180);
    expect(updated.trackExpiry).toBe(true);
    expect(updated.gstRate).toBe("12.00");
    expect(updated.sellingPrice).toBe("120.000000");

    // Opening balances hydrate back with branch, mfg, and expiry
    const openings = await masters.getItemOpeningBalances(scopeA(), created.id);
    expect(openings).toHaveLength(2);
    expect(openings.some((o) => o.batchName === "LOT-FEFO-1ST")).toBe(true);
    expect(openings[0]?.branchLabel).toBe("27AAACM8888F1Z5");
    expect(openings[0]?.occurredOn).toBe("2026-04-01");

    // Batch/Expiry FEFO order: May expiry first, Sep expiry second
    const batches = await valuation.listBatchExpirySummary(scopeA(), {
      asOf: "2026-04-15",
      stockItemId: created.id,
    });
    expect(batches).toHaveLength(2);
    expect(batches[0]?.batchName).toBe("LOT-FEFO-1ST");
    expect(batches[0]?.manufacturingDate).toBe("2026-01-01");
    expect(batches[0]?.status).toBe("expiring_soon"); // 16 days <= 60d alert window
    expect(batches[1]?.batchName).toBe("LOT-LATER");
    expect(batches[1]?.status).toBe("active");

    // Accounting reconciliation invariant: Stock-to-GL diff = 0.00
    const recon = await valuation.reconcile(scopeA(), { asOf: "2026-04-15" });
    expect(recon.isBalanced).toBe(true);
    expect(recon.difference).toBe("0.00");

    // Reorder suggested order & Work Hub auto-task check
    // Current stock = 25, Reorder = 50 -> shortfall = 25, MOQ = 20, Max cap = 40 -> Suggested = 25.0000
    const lowStock = await valuation.getLowStock(scopeA(), {
      asOf: "2026-04-15",
    });
    const row = lowStock.find((r) => r.stockItemId === created.id);
    expect(row?.suggestedOrderQty).toBe("25.0000");
    expect(row?.capExceeded).toBe(false);

    // Raise reorderLevel to 80 -> shortfall = 55 -> capped at 40 with capExceeded = true
    await masters.updateItemReorderPolicy(scopeA(), created.id, {
      reorderLevel: "80",
      reorderMinOrderQty: "20",
      reorderMaxOrderQty: "40",
    });
    const lowStockAfter = await valuation.getLowStock(scopeA(), {
      asOf: "2026-04-15",
    });
    const rowAfter = lowStockAfter.find((r) => r.stockItemId === created.id);
    expect(rowAfter?.suggestedOrderQty).toBe("40.0000");
    expect(rowAfter?.capExceeded).toBe(true);

    // Work Hub auto-task generation (zero financial amounts in source_ref)
    const syncRes = await syncAutoTasksForCompany(sql, scopeA(), "owner", {
      now: new Date("2026-04-15T10:00:00Z"),
    });
    expect(syncRes.createdCount).toBeGreaterThanOrEqual(1);
    const taskRows = await withTenantTx(sql, companyA, userA, (tx) =>
      tx.execute<{
        description: string;
        source_ref: Record<string, unknown>;
      }>(drizzleSql`
        SELECT description, source_ref
        FROM work_task
        WHERE company_id = ${companyA}::uuid
          AND source_key LIKE ${`low_stock_item:${created.id}:%`}
      `),
    );
    expect(taskRows).toHaveLength(1);
    expect(taskRows[0]?.description).toContain("40.0000");
    expect(taskRows[0]?.source_ref).not.toHaveProperty("amount");
    expect(taskRows[0]?.source_ref).not.toHaveProperty("stockValue");

    // Cross-tenant IDOR check under `app` role
    await expect(
      masters.updateItemReorderPolicy(scopeB(), created.id, {
        reorderLevel: "1",
      }),
    ).rejects.toThrow(/not found/i);
    const crossRead = await masters.getItemOpeningBalances(
      scopeB(),
      created.id,
    );
    expect(crossRead).toHaveLength(0);
  });

  it("rejects container godown, expiry < mfgDate, and reorderMax < reorderMin", async () => {
    await expect(
      masters.createItem(scopeA(), {
        name: "M8 Invalid Container Opening",
        stockGroupId: groupAId,
        unitId: unitAId,
        openingQuantity: "5",
        openingRate: "10",
        openingBalances: [
          { godownId: containerGodownId, quantity: "5", rate: "10" },
        ],
      }),
    ).rejects.toThrow(/container|allow_direct_stock/i);

    await expect(
      masters.createItem(scopeA(), {
        name: "M8 Bad Expiry Dates",
        stockGroupId: groupAId,
        unitId: unitAId,
        isBatchWise: true,
        trackExpiry: true,
        openingBalances: [
          {
            godownId: godown1Id,
            batchName: "BAD-EXP",
            manufacturingDate: "2026-08-01",
            expiryDate: "2026-07-01",
            quantity: "5",
            rate: "10",
          },
        ],
      }),
    ).rejects.toThrow(/earlier than manufacturing/i);

    await expect(
      masters.createItem(scopeA(), {
        name: "M8 Bad Reorder Cap",
        stockGroupId: groupAId,
        unitId: unitAId,
        reorderLevel: "50",
        reorderMinOrderQty: "60",
        reorderMaxOrderQty: "30",
      }),
    ).rejects.toThrow(/greater than or equal to min order/i);
  });

  it("persists alternate unit roles, default transaction units, and converts alt-unit opening allocations atomically", async () => {
    const boxUnit = await masters.createUnit(scopeA(), {
      name: "BoxM8",
      symbol: "BX8",
      uqc: "BOX",
      isSimple: true,
      decimalPlaces: 0,
    });
    const packUnit = await masters.createUnit(scopeA(), {
      name: "PackM8",
      symbol: "PK8",
      uqc: "PAC",
      isSimple: true,
      decimalPlaces: 0,
    });

    const item = await masters.createItem(scopeA(), {
      name: "M8 Dual Role Valve",
      stockGroupId: groupAId,
      unitId: unitAId,
      defaultPurchaseUnitId: boxUnit.id,
      defaultSalesUnitId: packUnit.id,
      unitConversions: [
        { altUnitId: boxUnit.id, factor: "10", role: "purchase" },
        { altUnitId: packUnit.id, factor: "2", role: "sales" },
      ],
      openingBalances: [
        {
          godownId: godown1Id,
          unitId: boxUnit.id,
          batchName: "LOT-BX",
          quantity: "3",
          rate: "1000.00",
        },
        {
          godownId: godown2Id,
          unitId: unitAId,
          batchName: "LOT-STR",
          quantity: "10",
          rate: "120.00",
        },
      ],
    });

    expect(item.defaultPurchaseUnitId).toBe(boxUnit.id);
    expect(item.defaultSalesUnitId).toBe(packUnit.id);
    expect(item.openingQuantity).toBe("40.000000"); // 3*10 + 10
    expect(item.openingRate).toBe("105.000000"); // (3000 + 1200) / 40
    expect((item.unitConversions ?? []).map((c) => c.role)).toEqual([
      "purchase",
      "sales",
    ]);

    // Reject incompatible default purchase unit against sales-only role
    await expect(
      masters.updateItem(scopeA(), item.id, {
        name: item.name,
        stockGroupId: groupAId,
        unitId: unitAId,
        unitConversions: (item.unitConversions ?? []).map((c) => ({
          altUnitId: c.altUnitId,
          factor: c.factor,
          role: c.role,
          sortOrder: c.sortOrder,
        })),
        defaultPurchaseUnitId: packUnit.id,
      }),
    ).rejects.toThrow(/restricted/i);

    // Reject service item holding opening stock allocations
    await expect(
      masters.createItem(scopeA(), {
        name: "M8 Service Invalid Opening",
        itemType: "service",
        unitId: unitAId,
        openingBalances: [
          { godownId: godown1Id, quantity: "5", rate: "100.00" },
        ],
      }),
    ).rejects.toThrow(
      /Service and non-stock items cannot hold opening stock allocations\./i,
    );
  });
});
