import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@indisoftpro/contracts";
import { createSql, seedCompanyMasters, withTenantTx } from "@indisoftpro/db";
import {
  archiveAccountGroup,
  archiveLedger,
  createAccountGroup,
  createLedger,
  deleteLedger,
} from "../accounts";
import { createPurchaseOrder } from "../procurement";
import { createStockMasters } from "../stock/masters";

const client = createSql();
const masters = createStockMasters();
const userId = `wave1b_guards_${randomUUID().slice(0, 8)}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

describe("Wave 1B: Single-Tx FOR UPDATE master delete & archive FK guards", () => {
  let companyId: string;
  let scope: ReportScope;
  let godownId: string;
  let unusedGodownId: string;
  let categoryId: string;
  let stockGroupId: string;
  let unitId: string;
  let itemId: string;
  let supplierId: string;

  beforeAll(async () => {
    const [co] = await client<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, books_begin_date, created_at, updated_at)
      VALUES (${`Wave1B Guards Co ${randomUUID().slice(0, 8)}`}, ${userId}, '27', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = co!.id;
    scope = { companyId, userId, period };

    await withTenantTx(client, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
    });

    const g1 = await masters.createGodown(scope, { name: "Referenced Godown" });
    godownId = g1.id;
    const g2 = await masters.createGodown(scope, { name: "Unused Godown" });
    unusedGodownId = g2.id;

    const cat = await masters.createStockCategory(scope, { name: "Hardware" });
    categoryId = cat.id;

    const sg = await masters.createStockGroup(scope, { name: "Sub Group A" });
    stockGroupId = sg.id;

    const u = await masters.createUnit(scope, {
      name: "Carton",
      symbol: "CTN",
      isSimple: true,
      decimalPlaces: 0,
    });
    unitId = u.id;

    const item = await masters.createItem(scope, {
      name: "Guarded Item",
      itemType: "stock",
      unitId,
      stockGroupId,
      stockCategoryId: categoryId,
      godownId,
    });
    itemId = item.id;

    const groups = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ id: string; reserved_key: string }>(sql`
        SELECT id::text AS id, reserved_key FROM account_group WHERE company_id = ${companyId}::uuid
      `),
    );
    const credGrp = groups.find((g) => g.reserved_key === "sundry_creditors")!;
    const createdSupp = await createLedger(scope, {
      name: "Po Referenced Supplier",
      groupId: credGrp.id,
      ledgerKind: "supplier",
    });
    supplierId = createdSupp.id;

    await createPurchaseOrder(scope, {
      supplierAccountId: supplierId,
      poDate: "2026-04-05",
      deliveryGodownId: godownId,
      lines: [
        {
          stockItemId: itemId,
          itemName: "Guarded Item",
          orderedQty: "5",
          rate: "100.00",
          gstRate: "0",
          godownId,
        },
      ],
    });
  });

  afterAll(async () => {
    if (companyId) {
      await client`DELETE FROM company WHERE id = ${companyId}::uuid`.catch(
        () => undefined,
      );
    }
    await client.end({ timeout: 2 });
  });

  it("blocks deleting referenced items, godowns (PO FK), units, stock groups, and categories", async () => {
    const resItem = await masters.deleteItem(scope, itemId);
    expect(resItem.blocked).toBe(true);

    const resGodown = await masters.deleteGodown(scope, godownId);
    expect(resGodown.blocked).toBe(true);

    const resUnit = await masters.deleteUnit(scope, unitId);
    expect(resUnit.blocked).toBe(true);

    const resGroup = await masters.deleteStockGroup(scope, stockGroupId);
    expect(resGroup.blocked).toBe(true);

    const resCat = await masters.deleteStockCategory(scope, categoryId);
    expect(resCat.blocked).toBe(true);

    // Unused godown deletes cleanly inside single tx
    const resUnused = await masters.deleteGodown(scope, unusedGodownId);
    expect(resUnused.blocked).toBe(false);
  });

  it("blocks archiving system/non-empty account groups and deleting PO-referenced supplier ledgers", async () => {
    const [sundryCred] = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id::text FROM account_group
        WHERE company_id = ${companyId}::uuid AND reserved_key = 'sundry_creditors'
        LIMIT 1
      `),
    );
    await expect(
      archiveAccountGroup(scope, { groupId: sundryCred!.id, archive: true }),
    ).rejects.toThrow(/cannot be archived/i);

    const [indExp] = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ id: string }>(sql`
        SELECT id::text FROM account_group
        WHERE company_id = ${companyId}::uuid AND reserved_key = 'indirect_expenses'
        LIMIT 1
      `),
    );

    const customGroup = await createAccountGroup(scope, {
      name: "Custom Group Guarded",
      parentId: indExp!.id,
    });
    const childLedger = await createLedger(scope, {
      name: "Child Active Ledger",
      groupId: customGroup.id,
      openingBalance: "100.00",
      openingBalanceType: "Dr",
    });

    await expect(
      archiveAccountGroup(scope, { groupId: customGroup.id, archive: true }),
    ).rejects.toThrow(/active ledgers/i);

    await expect(archiveLedger(scope, childLedger.id, true)).rejects.toThrow(
      /closing balance/i,
    );

    await expect(deleteLedger(scope, supplierId)).rejects.toThrow(
      /in use or has a balance/i,
    );
  });

  it("bulkDeleteItems deletes eligible items, deduplicates IDs, and skips protected items cleanly", async () => {
    const deletableA = await masters.createItem(scope, {
      name: "Bulk Deletable Bearing",
      itemType: "stock",
      unitId,
      stockGroupId,
      godownId,
    });
    const deletableB = await masters.createItem(scope, {
      name: "Bulk Deletable Service",
      itemType: "service",
      unitId,
    });

    const result = await masters.bulkDeleteItems(scope, [
      deletableA.id,
      deletableA.id,
      itemId,
      deletableB.id,
    ]);

    expect(result.deletedIds).toEqual([deletableA.id, deletableB.id]);
    expect(result.skipped).toEqual([
      {
        id: itemId,
        name: "Guarded Item",
        reason:
          "This item is used in entries, orders, or price lists. Make it inactive instead.",
      },
    ]);

    const remaining = await masters.listItems(scope);
    expect(remaining.some((it) => it.id === deletableA.id)).toBe(false);
    expect(remaining.some((it) => it.id === deletableB.id)).toBe(false);
    expect(remaining.some((it) => it.id === itemId)).toBe(true);
  });
});
