import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { IsoDate, Period, ReportScope } from "@coridawn/contracts";
import {
  createSql,
  schema,
  seedCompanyMasters,
  withTenantTx,
} from "@coridawn/db";
import {
  approvePurchaseOrder,
  createGrn,
  createPurchaseOrder,
  getGrn,
  getPurchaseOrder,
} from "../../procurement";
import { createStockMasters, createStockValuation } from "../../stock";
import { ENTRY_FLOWS, type EntryFlow } from "../../transactions/flows";
import {
  createTransactionService,
  type FlowSubmission,
} from "../../transactions/index";
import {
  computeBaseQuantity,
  computeBaseRateFromUnit,
  computeUnitRateFromBase,
  formatMultiUnitStock,
  getSelectableTransactionUnits,
  resolveChainedFactorsToBase,
  resolveItemUnitHierarchy,
  resolveLineConversionSnapshot,
  resolveUnitRate,
} from "../unit-conversion";

describe("Multi-Unit Conversion Engine (Decimal.js precision 40)", () => {
  it("resolves 1-to-3 level chained units (Nos -> Box -> Carton) without float drift", () => {
    const resolved = resolveChainedFactorsToBase("u-nos", [
      {
        altUnitId: "u-box",
        altUnitSymbol: "Box",
        parentUnitId: "u-nos",
        parentFactor: "12",
        factor: "12",
        sortOrder: 0,
      },
      {
        altUnitId: "u-ctn",
        altUnitSymbol: "Carton",
        parentUnitId: "u-box",
        parentFactor: "10",
        factor: "120",
        sortOrder: 1,
      },
    ]);

    expect(resolved[0]?.resolvedFactorToBase).toBe("12.000000");
    expect(resolved[1]?.resolvedFactorToBase).toBe("120.000000");

    const hierarchy = resolveItemUnitHierarchy({
      unitId: "u-nos",
      unitSymbol: "Nos",
      unitName: "Numbers",
      defaultPurchaseUnitId: "u-ctn",
      defaultSalesUnitId: "u-box",
      standardCost: "100.00",
      standardSellingPrice: "115.00",
      unitConversions: [
        {
          altUnitId: "u-box",
          altUnitSymbol: "Box",
          altUnitName: "Box",
          factor: "12",
          salesRate: "1320.00",
          role: "both",
          sortOrder: 0,
        },
        {
          altUnitId: "u-ctn",
          altUnitSymbol: "Carton",
          altUnitName: "Carton",
          parentUnitId: "u-box",
          parentFactor: "10",
          factor: "120",
          purchaseRate: "11400.00",
          role: "purchase",
          sortOrder: 1,
        },
      ],
    });

    expect(hierarchy.units).toHaveLength(3);
    expect(hierarchy.defaultPurchaseUnitId).toBe("u-ctn");
    expect(hierarchy.defaultSalesUnitId).toBe("u-box");
    expect(hierarchy.units[2]?.equationLabel).toBe(
      "1 Carton = 10 Box (120 Nos)",
    );

    // Role filtering keeps purchase-only Carton out of sales units
    const salesUnits = getSelectableTransactionUnits(hierarchy, "sale");
    expect(salesUnits.map((u) => u.unitSymbol)).toEqual(["Nos", "Box"]);
    const purchaseUnits = getSelectableTransactionUnits(hierarchy, "purchase");
    expect(purchaseUnits.map((u) => u.unitSymbol)).toEqual([
      "Nos",
      "Box",
      "Carton",
    ]);
  });

  it("prefers explicit per-unit rate and otherwise derives exact Decimal baseRate * factor", () => {
    const item = {
      unitId: "u-nos",
      unitSymbol: "Nos",
      standardCost: "100.00",
      standardSellingPrice: "120.00",
      unitConversions: [
        {
          altUnitId: "u-box",
          altUnitSymbol: "Box",
          factor: "12",
          salesRate: "1320.00", // explicit bulk discount vs 12 * 120 = 1440
          purchaseRate: null, // derives 12 * 100 = 1200.00
          role: "both",
        },
      ],
    };

    const saleBox = resolveUnitRate({
      targetUnitId: "u-box",
      transactionKind: "sale",
      item,
    });
    expect(saleBox.usedExplicitRate).toBe(true);
    expect(saleBox.ratePerEnteredUnit).toBe("1320.00");
    expect(saleBox.equivalentBaseRate).toBe("110.000000");

    const buyBox = resolveUnitRate({
      targetUnitId: "u-box",
      transactionKind: "purchase",
      item,
    });
    expect(buyBox.usedExplicitRate).toBe(false);
    expect(buyBox.ratePerEnteredUnit).toBe("1200.00");
    expect(buyBox.equivalentBaseRate).toBe("100.000000");

    // Repeated switch between Base <-> Alt uses Decimal.js cleanly
    expect(computeUnitRateFromBase("33.333333", "12").toFixed(2)).toBe(
      "400.00",
    );
    expect(computeBaseRateFromUnit("400.00", "12").toFixed(6)).toBe(
      "33.333333",
    );
    expect(computeBaseQuantity("5", "12").toString()).toBe("60");
  });

  it("formats compound pack breakdowns safely across 0, negative, multi-level, and fractional metric stock", () => {
    const conversions = [
      { altUnitId: "u-box", altUnitSymbol: "Box", factor: "12", sortOrder: 0 },
      {
        altUnitId: "u-ctn",
        altUnitSymbol: "Carton",
        factor: "120",
        sortOrder: 1,
      },
    ];

    const multi = formatMultiUnitStock({
      baseQty: "245",
      baseUnitSymbol: "Nos",
      conversions,
    });
    expect(multi.baseDisplay).toBe("245 Nos");
    expect(multi.compoundDisplay).toBe("2 Carton · 5 Nos");
    expect(multi.decimalEquivalents.map((e) => e.formatted)).toEqual([
      "2.04 Carton",
      "20.42 Box",
    ]);

    const exactPack = formatMultiUnitStock({
      baseQty: "240",
      baseUnitSymbol: "Nos",
      conversions,
    });
    expect(exactPack.compoundDisplay).toBe("2 Carton");

    const zero = formatMultiUnitStock({
      baseQty: "0",
      baseUnitSymbol: "Nos",
      conversions,
    });
    expect(zero.baseDisplay).toBe("0 Nos");
    expect(zero.compoundDisplay).toBe("0 Nos");

    const negative = formatMultiUnitStock({
      baseQty: "-25",
      baseUnitSymbol: "Nos",
      conversions: [{ altUnitId: "u-box", altUnitSymbol: "Box", factor: "12" }],
    });
    expect(negative.baseDisplay).toBe("-25 Nos");
    expect(negative.compoundDisplay).toBe("-2 Box · 1 Nos");

    // Fractional metric base units
    const kg = formatMultiUnitStock({
      baseQty: "2.5",
      baseUnitSymbol: "Kg",
    });
    expect(kg.compoundDisplay).toBe("2 Kg · 500 g");

    const ltr = formatMultiUnitStock({
      baseQty: "1.25",
      baseUnitSymbol: "Ltr",
    });
    expect(ltr.compoundDisplay).toBe("1 Ltr · 250 ml");

    const subUnit = formatMultiUnitStock({
      baseQty: "0.25",
      baseUnitSymbol: "Kg",
      conversions: [{ altUnitId: "u-g", altUnitSymbol: "g", factor: "0.001" }],
    });
    expect(subUnit.compoundDisplay).toBe("250 g");
  });

  it("computes immutable line conversion snapshots accurately", () => {
    const snap = resolveLineConversionSnapshot({
      enteredQty: "5",
      enteredUnitId: "u-box",
      enteredUnitSymbol: "Box",
      ratePerEnteredUnit: "1200.00",
      item: {
        unitId: "u-nos",
        unitSymbol: "Nos",
        unitConversions: [
          { altUnitId: "u-box", altUnitSymbol: "Box", factor: "12" },
        ],
      },
    });
    expect(snap.enteredQty).toBe("5.000000");
    expect(snap.conversionFactorToBase).toBe("12.000000");
    expect(snap.baseQty).toBe("60.000000");
    expect(snap.ratePerEnteredUnit).toBe("1200.000000");
    expect(snap.baseRate).toBe("100.000000");
  });
});

describe("Multi-Unit End-to-End DB Lifecycle & Historical Immutability", () => {
  const client = createSql();
  const stockMasters = createStockMasters();
  const stockValuation = createStockValuation();
  const txService = createTransactionService();
  const userId = `mu_test_${randomUUID().slice(0, 8)}`;
  const period: Period = {
    key: "custom",
    from: "2026-04-01",
    to: "2026-04-30",
  };

  let companyId: string;
  let scope: ReportScope;
  let godownId: string;
  let unitNosId: string;
  let unitBoxId: string;
  let unitCartonId: string;
  let itemId: string;
  let supplierId: string;
  let customerId: string;
  let salesAccId: string;
  let purchaseAccId: string;

  function flowOf(id: string): EntryFlow {
    const f = ENTRY_FLOWS.find((x) => x.id === id);
    if (!f) throw new Error(`Missing ENTRY_FLOW ${id}`);
    return f;
  }

  beforeAll(async () => {
    const [co] = await client<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, gstin, books_begin_date, created_at, updated_at)
      VALUES (${`MultiUnit Test Co ${randomUUID().slice(0, 8)}`}, ${userId}, '27', '27ABCDE1234F1Z5', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = co!.id;
    scope = { companyId, userId, period };

    await withTenantTx(client, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
      const grps = await tx.execute<{ id: string; reserved_key: string }>(sql`
        SELECT id::text AS id, reserved_key FROM account_group WHERE company_id = ${companyId}::uuid
      `);
      const grp = Object.fromEntries(grps.map((g) => [g.reserved_key, g.id]));
      await tx.execute(sql`
        INSERT INTO account (company_id, account_group_id, name, is_party, party_type, state_code, bill_wise_enabled)
        VALUES
          (${companyId}::uuid, ${grp["sundry_creditors"]}::uuid, 'MultiUnit Supplier', true, 'creditor', '27', true),
          (${companyId}::uuid, ${grp["sundry_debtors"]}::uuid, 'MultiUnit Customer', true, 'debtor', '27', true)
      `);
      const [gd] = await tx
        .insert(schema.godown)
        .values({ companyId, name: "Primary Depot" })
        .returning({ id: schema.godown.id });
      godownId = gd!.id;

      const ensureUnit = async (
        name: string,
        symbol: string,
        uqc: string,
      ): Promise<string> => {
        const existing = await tx.execute<{ id: string }>(sql`
          SELECT id::text AS id
          FROM unit
          WHERE company_id = ${companyId}::uuid
            AND (LOWER(COALESCE(symbol, '')) = LOWER(${symbol}) OR LOWER(name) = LOWER(${name}))
          LIMIT 1
        `);
        if (existing[0]?.id) return existing[0].id;
        const [ins] = await tx
          .insert(schema.unit)
          .values({ companyId, name, symbol, uqc, decimalPlaces: 0 })
          .returning({ id: schema.unit.id });
        return ins!.id;
      };
      unitNosId = await ensureUnit("Numbers", "Nos", "NOS");
      unitBoxId = await ensureUnit("Box", "Box", "BOX");
      unitCartonId = await ensureUnit("Carton", "Carton", "CTN");
    });

    const accounts = await txService.listAccounts(scope);
    const byName = Object.fromEntries(accounts.map((a) => [a.name, a.id]));
    supplierId = byName["MultiUnit Supplier"]!;
    customerId = byName["MultiUnit Customer"]!;
    salesAccId = byName["Sales Account"]!;
    purchaseAccId = byName["Purchase Account"]!;

    const createdItem = await stockMasters.createItem(scope, {
      name: "Industrial Bolt M12",
      itemType: "stock",
      unitId: unitNosId,
      defaultPurchaseUnitId: unitBoxId,
      defaultSalesUnitId: unitBoxId,
      sellingPrice: "125.00",
      buyingPrice: "100.00",
      hsnSac: "7318",
      gstRate: "18.00",
      valuationMethod: "weighted_average",
      unitConversions: [
        {
          altUnitId: unitBoxId,
          baseUnitId: unitNosId,
          factor: "12.000000",
          purchaseRate: "1200.00",
          salesRate: "1440.00",
          role: "both",
          sortOrder: 0,
        },
        {
          altUnitId: unitCartonId,
          baseUnitId: unitNosId,
          parentUnitId: unitBoxId,
          parentFactor: "10.000000",
          factor: "120.000000",
          purchaseRate: "11400.00",
          role: "purchase",
          sortOrder: 1,
        },
      ],
    });
    itemId = createdItem.id;
  });

  afterAll(async () => {
    if (companyId) {
      await client`DELETE FROM company WHERE id = ${companyId}::uuid`.catch(
        () => undefined,
      );
    }
    await client.end({ timeout: 2 });
  });

  it("posts PO -> GRN -> Sales Invoice in alternate units, keeps stock_movement in base units, and preserves snapshots after conversion edit", async () => {
    // 1. Purchase Order: 5 Box @ ₹1,200/Box (60 Nos @ ₹100/Nos)
    const po = await createPurchaseOrder(scope, {
      supplierAccountId: supplierId,
      poDate: "2026-04-02" as IsoDate,
      deliveryGodownId: godownId,
      lines: [
        {
          stockItemId: itemId,
          itemName: "Industrial Bolt M12",
          enteredUnitId: unitBoxId,
          unitSymbol: "Box",
          orderedQty: "5",
          rate: "1200.00",
          gstRate: "18.00",
        },
      ],
    });
    if (po.status !== "approved") {
      await approvePurchaseOrder(scope, po.id);
    }

    const fetchedPo = await getPurchaseOrder(scope, po.id);
    expect(fetchedPo?.lines[0]?.conversionFactor).toBe("12.000000");
    expect(Number(fetchedPo?.lines[0]?.baseQty)).toBe(60);

    // 2. Receive 5 Box via GRN -> inward stock_movement must be 60 Nos @ ₹100/Nos
    const grn = await createGrn(scope, {
      supplierAccountId: supplierId,
      grnDate: "2026-04-03" as IsoDate,
      purchaseOrderId: po.id,
      godownId,
      lines: [
        {
          purchaseOrderLineId: fetchedPo!.lines[0]!.id,
          stockItemId: itemId,
          itemName: "Industrial Bolt M12",
          enteredUnitId: unitBoxId,
          unitSymbol: "Box",
          receivedQty: "5",
          acceptedQty: "5",
          rejectedQty: "0",
          rate: "1200.00",
        },
      ],
    });
    const fetchedGrn = await getGrn(scope, grn.id);
    expect(fetchedGrn?.lines[0]?.conversionFactor).toBe("12.000000");
    expect(Number(fetchedGrn?.lines[0]?.baseQty)).toBe(60);

    // 3. Sales Invoice: sell 2 Box @ ₹1,440/Box (= 24 Nos out -> 36 Nos remaining)
    const saleSubmission: FlowSubmission = {
      flow: flowOf("sale"),
      partyAccountId: customerId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-05" as IsoDate,
      narration: null,
      reference: "INV-MU-001",
      dueDate: null,
      creditPeriodDays: 30,
      items: [
        {
          key: "l1",
          accountId: salesAccId,
          stockItemId: itemId,
          description: "Industrial Bolt M12",
          quantity: "2",
          rate: "1440.00",
          discount: "0.00",
          taxRateId: null,
          hsnSac: "7318",
          gstRate: "18.00",
          godownId,
          uomId: unitBoxId,
          unitSymbol: "Box",
          conversionFactor: "12.000000",
        },
      ],
      journal: [],
      amount: "2880.00",
      allocations: [],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "Industrial Bolt M12",
          godownId,
          godownName: "Primary Depot",
          quantity: "2.0000",
          enteredQty: "2.000000",
          enteredUnitId: unitBoxId,
          enteredUnitSymbol: "Box",
          conversionFactor: "12.000000",
          ratePerEnteredUnit: "1440.00",
          unitSymbol: "Box",
          rate: "1440.00",
          amount: "2880.00",
          direction: "out",
        },
      ],
    };

    const saleRes = await txService.postFlow(scope, saleSubmission);

    // Check stock value & remaining stock in Base Unit (= 36 Nos) and multi-unit conversions
    const stockValues = await stockValuation.listStockValues(scope, {
      asOf: "2026-04-30" as IsoDate,
    });
    const row = stockValues.find((v) => v.stockItemId === itemId);
    expect(Number(row?.quantity)).toBe(36);
    expect(Number(row?.value)).toBe(3600); // 36 * 100
    expect(row?.conversions?.length).toBe(2);

    const formattedRemaining = formatMultiUnitStock({
      baseQty: row!.quantity,
      baseUnitSymbol: "Nos",
      conversions: row!.conversions,
    });
    expect(formattedRemaining.compoundDisplay).toBe("3 Box");

    // 4. MUTATION TEST: Change item conversion to 1 Box = 24 Nos; historical snapshots MUST stay immutable!
    await stockMasters.updateItem(scope, itemId, {
      name: "Industrial Bolt M12",
      itemType: "stock",
      unitId: unitNosId,
      unitConversions: [
        {
          altUnitId: unitBoxId,
          baseUnitId: unitNosId,
          factor: "24.000000",
          purchaseRate: "2400.00",
          salesRate: "2880.00",
          role: "both",
          sortOrder: 0,
        },
      ],
    });

    const movementsAfterEdit = await stockValuation.getItemMovements(
      scope,
      itemId,
    );
    expect(movementsAfterEdit).toHaveLength(2);
    const inMv = movementsAfterEdit.find((m) => m.direction === "in")!;
    const outMv = movementsAfterEdit.find((m) => m.direction === "out")!;

    // Inward GRN: still 5 Box * 12 = 60 Nos @ 100/Nos
    expect(Number(inMv.quantity)).toBe(60);
    expect(Number(inMv.enteredQty)).toBe(5);
    expect(inMv.enteredUnitSymbol).toBe("Box");
    expect(Number(inMv.conversionFactor)).toBe(12);
    expect(Number(inMv.ratePerEnteredUnit)).toBe(1200);

    // Outward Invoice: still 2 Box * 12 = 24 Nos
    expect(Number(outMv.quantity)).toBe(24);
    expect(Number(outMv.enteredQty)).toBe(2);
    expect(outMv.enteredUnitSymbol).toBe("Box");
    expect(Number(outMv.conversionFactor)).toBe(12);

    // Voucher stock line snapshot preserved
    const vslRows = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{
        conversion_factor: string;
        base_qty: string;
        entered_qty: string;
        entered_unit_symbol: string | null;
      }>(sql`
        SELECT conversion_factor::text, base_qty::text, entered_qty::text, entered_unit_symbol
        FROM voucher_stock_line
        WHERE company_id = ${companyId}::uuid AND voucher_id = ${saleRes.voucherId}::uuid
        LIMIT 1
      `),
    );
    expect(vslRows[0]?.conversion_factor).toBe("12.000000");
    expect(Number(vslRows[0]?.base_qty)).toBe(24);
    expect(Number(vslRows[0]?.entered_qty)).toBe(2);
    expect(vslRows[0]?.entered_unit_symbol).toBe("Box");
    expect(purchaseAccId).toBeTruthy();
  });
});
