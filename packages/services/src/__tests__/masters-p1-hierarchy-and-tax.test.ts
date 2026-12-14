import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as drizzleSql } from "drizzle-orm";
import { createSql, ensureCompanyMasters, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import {
  assertNoHierarchyCycleAndDepth,
  computeGodownRollupTotals,
  convertAltQtyToPrimary,
  createStockMasters,
  createStockValuation,
  resolveInheritedGroupDefaults,
  resolveRateSlabForUnitPrice,
  validateCompoundUnitGraph,
} from "../stock";
import { computeDocument } from "../transactions/document-engine";

const sql = createSql();
const stockMasters = createStockMasters();
const stockValuation = createStockValuation();

describe("Phase 1 Pure Hierarchy, Unit Math & Tax Slab Engine", () => {
  it("rejects self-parenting, ancestor/descendant cycles, and depth > 6", () => {
    const nodes = [
      { id: "n1", name: "Root", parentId: null },
      { id: "n2", name: "L2", parentId: "n1" },
      { id: "n3", name: "L3", parentId: "n2" },
      { id: "n4", name: "L4", parentId: "n3" },
      { id: "n5", name: "L5", parentId: "n4" },
      { id: "n6", name: "L6", parentId: "n5" },
    ];

    expect(() => assertNoHierarchyCycleAndDepth(nodes, "n1", "n1")).toThrow(
      /own parent/i,
    );

    expect(() => assertNoHierarchyCycleAndDepth(nodes, "n1", "n3")).toThrow(
      /circular/i,
    );

    expect(() => assertNoHierarchyCycleAndDepth(nodes, "n7", "n6", 6)).toThrow(
      /maximum.*6/i,
    );

    const deepUnbounded = assertNoHierarchyCycleAndDepth(nodes, "n7", "n6");
    expect(deepUnbounded.depth).toBe(7);

    const ok = assertNoHierarchyCycleAndDepth(nodes, "n7", "n5");
    expect(ok.depth).toBe(6);
    expect(ok.hierarchyPath).toBe("n1/n2/n3/n4/n5/n7");
  });

  it("rolls up child godown stock into parents only when rollupToParentReports=true", () => {
    const totals = computeGodownRollupTotals([
      {
        id: "parent",
        parentId: null,
        rollupToParentReports: true,
        directQty: "0",
        directValue: "0",
      },
      {
        id: "child-ok",
        parentId: "parent",
        rollupToParentReports: true,
        directQty: "10",
        directValue: "1000",
      },
      {
        id: "child-excluded",
        parentId: "parent",
        rollupToParentReports: false,
        directQty: "5",
        directValue: "500",
      },
    ]);
    expect(totals.get("parent")?.totalQty).toBe("10.0000");
    expect(totals.get("parent")?.totalValue).toBe("1000.00");
  });

  it("validates compound units and rejects nested compound-of-compound ambiguity", () => {
    const units = [
      {
        id: "pcs",
        name: "Pieces",
        symbol: "PCS",
        isSimple: true,
        baseUnitId: null,
        secondaryUnitId: null,
        conversion: null,
      },
      {
        id: "box",
        name: "Box of 12 Pcs",
        symbol: "BOX",
        isSimple: false,
        baseUnitId: "pcs",
        secondaryUnitId: "pcs",
        conversion: "12",
      },
    ];
    expect(() =>
      validateCompoundUnitGraph(units, {
        baseUnitId: "pcs",
        secondaryUnitId: "pcs",
        conversion: "10",
      }),
    ).toThrow(/cannot be the same/i);

    expect(() =>
      validateCompoundUnitGraph(units, {
        baseUnitId: "box",
        secondaryUnitId: "pcs",
        conversion: "10",
      }),
    ).toThrow(/must be a simple unit/i);

    expect(convertAltQtyToPrimary("3", "12", "1")).toBe("36.0000");
  });

  it("inherits Stock Group tax defaults up the hierarchy and resolves value-based slabs", () => {
    const groups = [
      {
        id: "g1",
        name: "Apparel",
        parentId: null,
        defaultHsnSac: "6205",
        defaultGstTaxability: "taxable",
        defaultGstRate: "5.00",
        defaultValuationMethod: "fifo",
      },
      {
        id: "g2",
        name: "Mens Shirts",
        parentId: "g1",
        defaultHsnSac: null,
        defaultGstTaxability: null,
        defaultGstRate: null,
        defaultValuationMethod: null,
      },
    ];
    const resolved = resolveInheritedGroupDefaults(groups, "g2");
    expect(resolved.hsnSac).toBe("6205");
    expect(resolved.defaultGstRate ?? resolved.gstRate).toBe("5.00");
    expect(resolved.valuationMethod).toBe("fifo");

    const slabs = [
      {
        minRatePaise: 0,
        maxRatePaise: 100000,
        gstRate: "5.00",
        cessRate: "0.00",
      },
      {
        minRatePaise: 100001,
        maxRatePaise: null,
        gstRate: "12.00",
        cessRate: "0.00",
      },
    ];
    expect(resolveRateSlabForUnitPrice(slabs, 95000)?.gstRate).toBe("5.00");
    expect(resolveRateSlabForUnitPrice(slabs, 120000)?.gstRate).toBe("12.00");
  });

  it("computes per-unit cess + slab GST cleanly in document-engine", () => {
    const out = computeDocument({
      documentType: "sale",
      supplierStateCode: "27",
      placeOfSupplyStateCode: "27",
      lines: [
        {
          key: "l1",
          description: "Aerated Beverage Bottle",
          hsnSac: "22021010",
          qty: "10",
          rate: "100",
          taxRatePct: "28",
          cessRatePct: "12",
          cessPerUnitPaise: 500, // ₹5/unit => ₹50 for 10 units
        },
        {
          key: "l2",
          description: "Cotton Shirt",
          hsnSac: "6205",
          qty: "2",
          rate: "1500",
          taxCalculationType: "on_item_rate_slab",
          rateSlabs: [
            {
              minRatePaise: 0,
              maxRatePaise: 100000,
              gstRate: "5.00",
              cessRate: "0.00",
            },
            {
              minRatePaise: 100001,
              maxRatePaise: null,
              gstRate: "12.00",
              cessRate: "0.00",
            },
          ],
        },
      ],
    });

    // l1: taxable 1000, CGST 140, SGST 140, cess = 120 + 50 = 170
    expect(out.lines[0]?.cgstAmount).toBe("140.00");
    expect(out.lines[0]?.cessAmount).toBe("170.00");
    // l2: unit rate 1500 => 12% slab => taxable 3000, CGST 180, SGST 180
    expect(out.lines[1]?.taxRatePct).toBe("12.00");
    expect(out.lines[1]?.cgstAmount).toBe("180.00");
  });
});

describe("Phase 1 DB Integration: Godown Hierarchy, Container Blocks, Report Visibility & RLS", () => {
  let companyA: string;
  let companyB: string;
  const userA = `user_p1_a_${randomUUID().slice(0, 8)}`;
  const userB = `user_p1_b_${randomUUID().slice(0, 8)}`;

  const scopeA = (): ReportScope => ({
    companyId: companyA,
    userId: userA,
    period: {
      key: "fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  const scopeB = (): ReportScope => ({
    companyId: companyB,
    userId: userB,
    period: {
      key: "fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [coA] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, multi_godown_enabled)
      VALUES ('Masters P1 Co A', ${userA}, '27', '2026-04-01', true)
      RETURNING id
    `;
    const [coB] = await sql`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, multi_godown_enabled)
      VALUES ('Masters P1 Co B', ${userB}, '29', '2026-04-01', true)
      RETURNING id
    `;
    companyA = coA!.id;
    companyB = coB!.id;
    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyA}, ${userA}, 'owner', true), (${companyB}, ${userB}, 'owner', true)`;

    await withTenantTx(sql, companyA, userA, (tx) =>
      ensureCompanyMasters({ tx, companyId: companyA, userId: userA }),
    );
    await withTenantTx(sql, companyB, userB, (tx) =>
      ensureCompanyMasters({ tx, companyId: companyB, userId: userB }),
    );
  });

  afterAll(async () => {
    await sql`DELETE FROM company WHERE id IN (${companyA}::uuid, ${companyB}::uuid)`;
  });

  it("enforces godown container rules, cycle guard, and report/availability filtering", async () => {
    const godowns = await stockMasters.listGodowns(scopeA());
    const defaultGd = godowns.find((g) => g.isDefault) ?? godowns[0]!;
    expect(defaultGd).toBeDefined();

    // Create container parent godown (allowDirectStock = false)
    const hub = await stockMasters.createGodown(scopeA(), {
      name: "West Zone Hub",
      godownType: "sub_godown_group",
      allowDirectStock: false,
    });
    expect(hub.allowDirectStock).toBe(false);

    // Create sub-godown under container
    const childGd = await stockMasters.createGodown(scopeA(), {
      name: "Bhiwandi Bay 1",
      parentId: hub.id,
      godownType: "standard",
      stateCode: "27",
      pincode: "421302",
    });
    expect(childGd.depth).toBe(2);
    expect(childGd.hierarchyPath).toBe(`${hub.id}/${childGd.id}`);

    // Cycle check: setting hub's parent to childGd must fail
    await expect(
      stockMasters.updateGodown(scopeA(), hub.id, { parentId: childGd.id }),
    ).rejects.toThrow(/circular/i);

    // Deleting container with child must be blocked
    const delHub = await stockMasters.deleteGodown(scopeA(), hub.id);
    expect(delHub.blocked).toBe(true);

    // Create third-party & quarantine godowns
    const thirdPartyGd = await stockMasters.createGodown(scopeA(), {
      name: "Client Consignment Bay",
      godownType: "third_party_with_us",
    });
    const quarantineGd = await stockMasters.createGodown(scopeA(), {
      name: "Damaged Quarantine",
      godownType: "damaged_quarantine",
    });

    const units = await stockMasters.listUnits(scopeA());
    const pcs = units[0]!;

    // Blocking opening stock into container-only godown
    await expect(
      stockMasters.createItem(scopeA(), {
        name: "Blocked Container Item",
        unitId: pcs.id,
        openingBalances: [{ godownId: hub.id, quantity: "5", rate: "100.00" }],
      }),
    ).rejects.toThrow(/container/i);

    // Valid item across standard + third-party + quarantine godowns
    const item = await stockMasters.createItem(scopeA(), {
      name: "Steel Coil",
      unitId: pcs.id,
      hsnSac: "7208",
      gstRate: "18.00",
      reorderLevel: "12.0000",
      taxCalculationType: "on_item_rate_slab",
      taxSlabs: [
        {
          minRatePaise: 0,
          maxRatePaise: 50000,
          gstRate: "12.00",
          cessRate: "0.00",
        },
        {
          minRatePaise: 50001,
          maxRatePaise: null,
          gstRate: "18.00",
          cessRate: "0.00",
        },
      ],
      openingBalances: [
        { godownId: childGd.id, quantity: "10", rate: "100.00" },
        { godownId: quarantineGd.id, quantity: "5", rate: "100.00" },
        { godownId: thirdPartyGd.id, quantity: "8", rate: "100.00" },
      ],
    });
    expect(item.taxSlabs?.length).toBe(2);

    // Standard Stock Summary excludes third_party_with_us (8 qty) => 10 + 5 = 15
    const stdLevels = await stockValuation.getLevels(scopeA(), {
      stockItemIds: [item.id],
    });
    expect(stdLevels[0]?.quantity).toBe("15.0000");

    // Available-only excludes quarantine (5) & third-party (8) => 10 (<= reorderLevel 12 -> low stock!)
    const lowStock = await stockValuation.getLowStock(scopeA());
    expect(lowStock.some((r) => r.stockItemId === item.id)).toBe(true);
    const availLevels = await stockValuation.getLevels(scopeA(), {
      stockItemIds: [item.id],
      availableOnly: true,
    });
    expect(availLevels[0]?.quantity).toBe("10.0000");

    // Including excluded godowns shows all 23
    const allLevels = await stockValuation.getLevels(scopeA(), {
      stockItemIds: [item.id],
      includeExcludedGodowns: true,
    });
    expect(allLevels[0]?.quantity).toBe("23.0000");

    // Cross-tenant RLS on item_tax_slab as the non-BYPASSRLS `app` role: companyB cannot see companyA's slabs
    const foreignSlabs = await withTenantTx(
      sql,
      companyB,
      userB,
      async (tx) => {
        await tx.execute(drizzleSql`SET LOCAL ROLE app`);
        return tx.execute(
          drizzleSql`SELECT id FROM item_tax_slab WHERE stock_item_id = ${item.id}::uuid`,
        );
      },
    );
    expect(foreignSlabs.length).toBe(0);

    // Same-tenant `app` role CAN read its own 2 slabs
    const ownSlabs = await withTenantTx(sql, companyA, userA, async (tx) => {
      await tx.execute(drizzleSql`SET LOCAL ROLE app`);
      return tx.execute(
        drizzleSql`SELECT id FROM item_tax_slab WHERE stock_item_id = ${item.id}::uuid`,
      );
    });
    expect(ownSlabs.length).toBe(2);
  });

  it("enforces compound unit graph & usage protection and stock group/category hierarchy", async () => {
    const units = await stockMasters.listUnits(scopeA());
    const base = units.find((u) => u.isSimple) ?? units[0]!;

    const box = await stockMasters
      .createUnit(scopeA(), {
        name: "Box 12",
        symbol: "BOX12",
        uqc: "BOX",
        isSimple: false,
        decimalPlaces: 2,
        baseUnitId: base.id,
        secondaryUnitId: base.id, // Wait: must reject same unit!
        conversion: "12",
      })
      .catch((err: unknown) => err);
    expect(box).toBeInstanceOf(Error);

    const pcs2 = await stockMasters.createUnit(scopeA(), {
      name: "Dozen Piece",
      symbol: "DPC",
      uqc: "PCS",
      isSimple: true,
      decimalPlaces: 2,
    });
    const carton = await stockMasters.createUnit(scopeA(), {
      name: "Carton of 12",
      symbol: "CTN12",
      uqc: "CTN",
      isSimple: false,
      decimalPlaces: 2,
      baseUnitId: base.id,
      secondaryUnitId: pcs2.id,
      conversion: "12",
    });
    expect(carton.baseUnitId).toBe(base.id);
    expect(carton.secondaryUnitId).toBe(pcs2.id);

    // Deleting base/secondary unit referenced by carton must be blocked
    const delSec = await stockMasters.deleteUnit(scopeA(), pcs2.id);
    expect(delSec.blocked).toBe(true);

    // Stock group & category cycles
    const gRoot = await stockMasters.createStockGroup(scopeA(), {
      name: "Electronics",
      shouldQuantitiesBeAdded: false,
      defaultHsnSac: "8517",
      defaultGstRate: "18.00",
    });
    const gSub = await stockMasters.createStockGroup(scopeA(), {
      name: "Mobiles",
      parentId: gRoot.id,
    });
    expect(gSub.depth).toBe(2);
    await expect(
      stockMasters.updateStockGroup(scopeA(), gRoot.id, { parentId: gSub.id }),
    ).rejects.toThrow(/circular/i);

    const cat1 = await stockMasters.createStockCategory(scopeA(), {
      name: "Premium Brand",
      description: "Flagship line",
    });
    const cat2 = await stockMasters.createStockCategory(scopeA(), {
      name: "Pro Series",
      parentId: cat1.id,
    });
    expect(cat2.depth).toBe(2);
    const delCat1 = await stockMasters.deleteStockCategory(scopeA(), cat1.id);
    expect(delCat1.blocked).toBe(true);

    // Tenant isolation via service API
    const groupsInCoB = await stockMasters.listStockGroups(scopeB());
    expect(groupsInCoB.some((g) => g.id === gRoot.id || g.id === gSub.id)).toBe(
      false,
    );

    // Unfiltered parity for > 12 stock groups (root + nested child groups immediately listed)
    const createdExtra: string[] = [];
    for (let i = 1; i <= 12; i++) {
      const created = await stockMasters.createStockGroup(scopeA(), {
        name: `BatchGroup-${String(i).padStart(2, "0")}`,
        parentId: i % 2 === 0 ? gRoot.id : null,
      });
      createdExtra.push(created.id);
    }
    const allCoAGroups = await stockMasters.listStockGroups(scopeA());
    for (const id of createdExtra) {
      expect(allCoAGroups.some((g) => g.id === id)).toBe(true);
    }
    expect(allCoAGroups.length).toBeGreaterThanOrEqual(14);
  });
});
