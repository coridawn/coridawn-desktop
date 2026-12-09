import { beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import type { Period, ReportScope } from "@coridawn/contracts";
import {
  createSql,
  seedCompanyMasters,
  validateDbTarget,
  withTenantTx,
} from "@coridawn/db";
import { createStockMasters, type StockMasters } from "../stock/masters";

const url = process.env.DATABASE_URL;
const owner = createSql(url);
const masters: StockMasters = createStockMasters();
const stamp = Date.now();
const tenant = `roundtrip-${stamp}`;

const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };
let scope: ReportScope;

let unitId = "";
let stockGroupId = "";
let stockCategoryId = "";
let godownId = "";
let incomeAccountId = "";
let expenseAccountId = "";
let assetAccountId = "";
let supplierPartyId = "";
let salespersonId = "";
let componentItemId = "";

async function newCompany(name: string): Promise<string> {
  validateDbTarget(url);
  const created = (await owner`
    INSERT INTO company (legal_name, owner_user_id, books_begin_date, created_at, updated_at)
    VALUES (${`${name} ${stamp}`}, ${tenant}, '2026-04-01', NOW(), NOW())
    RETURNING id`) as { id: string }[];
  const id = created[0]!.id;
  await withTenantTx(owner, id, tenant, (tx) =>
    seedCompanyMasters({ tx, companyId: id }),
  );
  return id;
}

beforeAll(async () => {
  const companyId = await newCompany("Item Roundtrip Co");
  scope = { companyId, userId: tenant, period };

  // Fetch or create master dependencies
  const units = await masters.listUnits(scope);
  unitId = units[0]!.id;

  const groups = await masters.listStockGroups(scope);
  stockGroupId = groups[0]!.id;

  const categories = await masters.listStockCategories(scope);
  stockCategoryId = categories[0]!.id;

  const godowns = await masters.listGodowns(scope);
  godownId = godowns[0]!.id;

  // Create test ledgers (income, expense, asset)
  await withTenantTx(owner, companyId, tenant, async (tx) => {
    const incGroup = await tx.execute<{ id: string }>(sql`
      SELECT id FROM account_group WHERE company_id = ${companyId}::uuid AND nature = 'income' LIMIT 1
    `);
    const expGroup = await tx.execute<{ id: string }>(sql`
      SELECT id FROM account_group WHERE company_id = ${companyId}::uuid AND nature = 'expense' LIMIT 1
    `);
    const assGroup = await tx.execute<{ id: string }>(sql`
      SELECT id FROM account_group WHERE company_id = ${companyId}::uuid AND nature = 'asset' LIMIT 1
    `);

    const incAcc = await tx.execute<{ id: string }>(sql`
      INSERT INTO account (company_id, account_group_id, name)
      VALUES (${companyId}::uuid, ${incGroup[0]!.id}::uuid, 'Test Sales Ledger')
      RETURNING id
    `);
    incomeAccountId = incAcc[0]!.id;

    const expAcc = await tx.execute<{ id: string }>(sql`
      INSERT INTO account (company_id, account_group_id, name)
      VALUES (${companyId}::uuid, ${expGroup[0]!.id}::uuid, 'Test Purchase Ledger')
      RETURNING id
    `);
    expenseAccountId = expAcc[0]!.id;

    const assAcc = await tx.execute<{ id: string }>(sql`
      INSERT INTO account (company_id, account_group_id, name)
      VALUES (${companyId}::uuid, ${assGroup[0]!.id}::uuid, 'Test Inventory Ledger')
      RETURNING id
    `);
    assetAccountId = assAcc[0]!.id;

    // Create supplier (creditor party)
    const credGroup = await tx.execute<{ id: string }>(sql`
      SELECT id FROM account_group WHERE company_id = ${companyId}::uuid AND reserved_key = 'sundry_creditors' LIMIT 1
    `);
    const sup = await tx.execute<{ id: string }>(sql`
      INSERT INTO account (company_id, account_group_id, name, is_party, party_type)
      VALUES (${companyId}::uuid, ${credGroup[0]!.id}::uuid, 'Acme Test Supplier', true, 'creditor')
      RETURNING id
    `);
    supplierPartyId = sup[0]!.id;

    // Create salesperson membership
    const spUser = await tx.execute<{ id: string }>(sql`
      INSERT INTO "user" (id, name, email)
      VALUES (${`sp-user-${stamp}`}, 'Ravi Kumar', ${`ravi-${stamp}@example.com`})
      ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name
      RETURNING id
    `);
    const mem = await tx.execute<{ id: string }>(sql`
      INSERT INTO membership (company_id, user_id, role, is_active)
      VALUES (${companyId}::uuid, ${spUser[0]!.id}, 'member', true)
      RETURNING id
    `);
    salespersonId = mem[0]!.id;
  });

  // Create component item for BOM testing
  const comp = await masters.createItem(scope, {
    name: "Sub-assembly Gear",
    stockGroupId,
    unitId,
    sellingPrice: "150.00",
    buyingPrice: "80.00",
  });
  componentItemId = comp.id;
});

describe("Item Persistence Round-Trip & Invariants", () => {
  it("persists all scalar, enum, and ledger fields with 100% fidelity", async () => {
    const input = {
      name: "Industrial Ball Bearing Pro",
      alias: "IBB-6204-ZZ",
      description: "High-precision chrome steel deep groove ball bearing.",
      stockGroupId,
      stockCategoryId,
      unitId,
      altUnit: "Box",
      altConversion: "10.000000",
      hsnSac: "84821010",
      sellingPrice: "450.000000",
      buyingPrice: "280.500000",
      mrp: "550.00",
      reorderLevel: "50.000000",
      minimumOrderQty: "10.000000",
      openingQuantity: "100.000000",
      openingRate: "280.500000",
      godownId,
      gstRate: "18.00",
      gstSupplyType: "goods",
      taxInclusive: false,
      isNonGst: false,
      isNilRated: false,
      isExempt: false,
      taxability: "taxable" as const,
      reverseCharge: false,
      itcEligibility: "eligible",
      cessRate: "0.00",
      status: "active",
      itemType: "stock",
      preferredSupplierId: supplierPartyId,
      supplierPartNumber: "ACME-BRG-6204",
      salespersonId,
      attachments: ["https://cdn.example.com/spec-sheet.pdf"],
      invoiceTemplate: "detailed_gst",
      tags: ["industrial", "bearings", "fast-moving"],
      media: ["https://cdn.example.com/bearing.jpg"],
      barcode: "8901234567890",
      mpn: "6204ZZ-SKF",
      brand: "SKF Industrial",
      countryOfOrigin: "IN",
      valuationMethod: "fifo",
      incomeAccountId,
      expenseAccountId,
      assetAccountId,
      allowNegativeStock: true,
      sellOutOfStock: true,
      isBatchWise: true,
      isSerialWise: true,
      minSalesQty: "5.000000",
      maxSalesQty: "500.000000",
      salesDescription: "Premium grade bearing for industrial electric motors.",
      purchaseDescription: "Vendor standard packaging: 10 units per box.",
      leadTimeDays: 14,
      defaultSalesUnit: "Pcs",
      defaultPurchaseUnit: "Box",
      customFields: JSON.stringify([
        { key: "Material", value: "AISI 52100 Chrome Steel" },
      ]),
      notes: "Strict temperature rating -20C to +120C.",
    };

    const created = await masters.createItem(scope, input);
    expect(created.id).toBeDefined();

    const retrieved = await masters.getItem(scope, created.id);
    expect(retrieved).not.toBeNull();
    if (!retrieved) return;

    // Field-by-field verification
    expect(retrieved.name).toBe(input.name);
    expect(retrieved.alias).toBe(input.alias);
    expect(retrieved.description).toBe(input.description);
    expect(retrieved.stockGroupId).toBe(input.stockGroupId);
    expect(retrieved.stockCategoryId).toBe(input.stockCategoryId);
    expect(retrieved.unitId).toBe(input.unitId);
    expect(retrieved.altUnit).toBe(input.altUnit);
    expect(retrieved.altConversion).toBe(input.altConversion);
    expect(retrieved.hsnSac).toBe(input.hsnSac);
    expect(retrieved.sellingPrice).toBe(input.sellingPrice);
    expect(retrieved.buyingPrice).toBe(input.buyingPrice);
    expect(retrieved.mrp).toBe(input.mrp);
    expect(retrieved.reorderLevel).toBe(input.reorderLevel);
    expect(retrieved.minimumOrderQty).toBe(input.minimumOrderQty);
    expect(retrieved.openingQuantity).toBe(input.openingQuantity);
    expect(retrieved.openingRate).toBe(input.openingRate);
    expect(retrieved.openingValue).toBe("28050.00");
    expect(retrieved.gstRate).toBe(input.gstRate);
    expect(retrieved.gstSupplyType).toBe(input.gstSupplyType);
    expect(retrieved.taxInclusive).toBe(input.taxInclusive);
    expect(retrieved.taxability).toBe("taxable");
    expect(retrieved.preferredSupplierId).toBe(input.preferredSupplierId);
    expect(retrieved.supplierPartNumber).toBe(input.supplierPartNumber);
    expect(retrieved.salespersonId).toBe(input.salespersonId);
    expect(retrieved.attachments).toEqual(input.attachments);
    expect(retrieved.invoiceTemplate).toBe(input.invoiceTemplate);
    expect(retrieved.tags).toEqual(input.tags);
    expect(retrieved.media).toEqual(input.media);
    expect(retrieved.barcode).toBe(input.barcode);
    expect(retrieved.mpn).toBe(input.mpn);
    expect(retrieved.brand).toBe(input.brand);
    expect(retrieved.countryOfOrigin).toBe(input.countryOfOrigin);
    expect(retrieved.incomeAccountId).toBe(input.incomeAccountId);
    expect(retrieved.expenseAccountId).toBe(input.expenseAccountId);
    expect(retrieved.assetAccountId).toBe(input.assetAccountId);
    expect(retrieved.allowNegativeStock).toBe(true);
    expect(retrieved.sellOutOfStock).toBe(true);
    expect(retrieved.isBatchWise).toBe(true);
    expect(retrieved.isSerialWise).toBe(true);
    expect(retrieved.minSalesQty).toBe(input.minSalesQty);
    expect(retrieved.maxSalesQty).toBe(input.maxSalesQty);
    expect(retrieved.salesDescription).toBe(input.salesDescription);
    expect(retrieved.purchaseDescription).toBe(input.purchaseDescription);
    expect(retrieved.leadTimeDays).toBe(14);
    expect(retrieved.defaultSalesUnit).toBe(input.defaultSalesUnit);
    expect(retrieved.defaultPurchaseUnit).toBe(input.defaultPurchaseUnit);
    expect(retrieved.customFields).toBe(input.customFields);
    expect(retrieved.notes).toBe(input.notes);
    // createItem with openingQuantity > 0 syncs opening stock, which bumps version to 2.
    expect(retrieved.version).toBe(2);
  });

  it("persists and synchronizes child tables: variants, BOM components, and suppliers", async () => {
    const item = await masters.createItem(scope, {
      name: "Precision Motor Housing",
      stockGroupId,
      unitId,
      sellingPrice: "1200.00",
      buyingPrice: "750.00",
      variants: [
        {
          title: "Black / Small",
          optionValues: { Color: "Black", Size: "Small" },
          sku: "PMH-BLK-S",
          barcode: "890999001",
          sellingPrice: "1200.00",
          buyingPrice: "750.00",
          openingQuantity: "10.0000",
          isActive: true,
        },
        {
          title: "Silver / Large",
          optionValues: { Color: "Silver", Size: "Large" },
          sku: "PMH-SLV-L",
          barcode: "890999002",
          sellingPrice: "1400.00",
          buyingPrice: "850.00",
          openingQuantity: "5.0000",
          isActive: true,
        },
      ],
      bomComponents: [
        {
          componentItemId,
          quantity: "2.0000",
          scrapPercent: "1.50",
          unitName: "Nos",
          notes: "Primary drive gear pair",
        },
      ],
      suppliers: [
        {
          supplierPartyId,
          supplierPartNumber: "SUP-PART-99",
          leadTimeDays: 7,
          purchaseCost: "720.00",
          isPreferred: true,
        },
      ],
    });

    const retrieved = await masters.getItem(scope, item.id);
    expect(retrieved).not.toBeNull();
    if (!retrieved) return;

    // Variants verification
    expect(retrieved.variants).toHaveLength(2);
    expect(retrieved.variants![0]!.title).toBe("Black / Small");
    expect(retrieved.variants![0]!.sku).toBe("PMH-BLK-S");
    expect(retrieved.variants![0]!.optionValues).toEqual({
      Color: "Black",
      Size: "Small",
    });
    expect(retrieved.variants![1]!.title).toBe("Silver / Large");

    // BOM line verification
    expect(retrieved.bomComponents).toHaveLength(1);
    expect(retrieved.bomComponents![0]!.componentItemId).toBe(componentItemId);
    expect(retrieved.bomComponents![0]!.componentItemName).toBe(
      "Sub-assembly Gear",
    );
    expect(retrieved.bomComponents![0]!.quantity).toBe("2.0000");
    expect(retrieved.bomComponents![0]!.scrapPercent).toBe("1.50");

    // Supplier verification
    expect(retrieved.suppliers).toHaveLength(1);
    expect(retrieved.suppliers![0]!.supplierPartyId).toBe(supplierPartyId);
    expect(retrieved.suppliers![0]!.supplierName).toBe("Acme Test Supplier");
    expect(retrieved.suppliers![0]!.supplierPartNumber).toBe("SUP-PART-99");
    expect(retrieved.suppliers![0]!.purchaseCost).toBe("720.00");
    expect(retrieved.suppliers![0]!.isPreferred).toBe(true);

    // Update child rows: change variant, add another supplier
    const updated = await masters.updateItem(scope, item.id, {
      name: "Precision Motor Housing (Updated)",
      version: retrieved.version,
      variants: [
        {
          title: "Black / Small Modified",
          optionValues: { Color: "Black", Size: "Small" },
          sku: "PMH-BLK-S2",
          sellingPrice: "1250.00",
          buyingPrice: "770.00",
          openingQuantity: "15.0000",
          isActive: true,
        },
      ],
      bomComponents: retrieved.bomComponents,
      suppliers: [
        {
          supplierPartyId,
          supplierPartNumber: "SUP-PART-100",
          leadTimeDays: 10,
          purchaseCost: "710.00",
          isPreferred: true,
        },
      ],
    });

    expect(updated.version).toBe(2);
    expect(updated.variants).toHaveLength(1);
    expect(updated.variants![0]!.title).toBe("Black / Small Modified");
    expect(updated.variants![0]!.sku).toBe("PMH-BLK-S2");
    expect(updated.suppliers![0]!.supplierPartNumber).toBe("SUP-PART-100");
  });

  it("allows only one concurrent item create for a SKU, ignoring case and whitespace", async () => {
    const alias = `RACE-SKU-${stamp}`;
    const input = {
      name: "Concurrent SKU candidate",
      alias,
      stockGroupId,
      unitId,
    };

    const results = await Promise.allSettled([
      masters.createItem(scope, input),
      masters.createItem(scope, {
        ...input,
        name: "Duplicate SKU candidate",
        alias: ` ${alias.toLowerCase()} `,
      }),
    ]);

    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    const rejected = results.find((result) => result.status === "rejected");
    expect(rejected?.status).toBe("rejected");
    if (rejected?.status === "rejected") {
      expect(rejected.reason).toBeInstanceOf(Error);
      expect(rejected.reason.message).toMatch(/SKU \/ alias .* already used/);
    }

    const matches = (await masters.listItems(scope)).filter(
      (item) => item.alias?.toLowerCase() === alias.toLowerCase(),
    );
    expect(matches).toHaveLength(1);
  });

  it("enforces optimistic concurrency control (STALE_DATA rejection)", async () => {
    const item = await masters.createItem(scope, {
      name: "Concurrent Test Widget",
      stockGroupId,
      unitId,
    });
    expect(item.version).toBe(1);

    // Update 1: version 1 -> 2
    const v2 = await masters.updateItem(scope, item.id, {
      name: "Concurrent Test Widget (v2)",
      version: 1,
    });
    expect(v2.version).toBe(2);

    // Update 2 with stale version 1 -> must throw STALE_DATA
    await expect(
      masters.updateItem(scope, item.id, {
        name: "Concurrent Test Widget (stale v1)",
        version: 1,
      }),
    ).rejects.toThrow(/STALE_DATA/);

    // Update 3 with correct version 2 -> succeeds
    const v3 = await masters.updateItem(scope, item.id, {
      name: "Concurrent Test Widget (v3)",
      version: 2,
    });
    expect(v3.version).toBe(3);
  });

  it("rejects BOM self-reference cycles", async () => {
    const parent = await masters.createItem(scope, {
      name: "Recursive Gearbox Assembly",
      stockGroupId,
      unitId,
    });

    await expect(
      masters.updateItem(scope, parent.id, {
        name: parent.name,
        bomComponents: [
          {
            componentItemId: parent.id, // Self-reference!
            quantity: "1.0000",
            scrapPercent: "0.00",
          },
        ],
      }),
    ).rejects.toThrow(/cannot reference the parent item itself/);
  });

  it("manages stock categories independently from stock groups", async () => {
    const newCat = await masters.createStockCategory(scope, {
      name: "Electrical Components",
    });
    expect(newCat.id).toBeDefined();
    expect(newCat.name).toBe("Electrical Components");

    const categories = await masters.listStockCategories(scope);
    expect(categories.some((c) => c.name === "Electrical Components")).toBe(
      true,
    );

    const deleted = await masters.deleteStockCategory(scope, newCat.id);
    expect(deleted.blocked).toBe(false);

    const afterDelete = await masters.listStockCategories(scope);
    expect(afterDelete.some((c) => c.id === newCat.id)).toBe(false);
  });

  it("blocks deletion of items used as BOM components", async () => {
    const parent = await masters.createItem(scope, {
      name: "Complex Machine Engine",
      stockGroupId,
      unitId,
      bomComponents: [
        {
          componentItemId,
          quantity: "4.0000",
          scrapPercent: "0.00",
        },
      ],
    });
    expect(parent.id).toBeDefined();

    // Trying to delete componentItemId should be blocked
    const result = await masters.deleteItem(scope, componentItemId);
    expect(result.blocked).toBe(true);
    if (result.blocked) {
      expect(result.reason).toContain("Bill of Materials");
    }
  });
});
