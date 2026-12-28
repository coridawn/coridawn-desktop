import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as drizzleSql } from "drizzle-orm";
import { createSql, ensureCompanyMasters, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import {
  createPurchaseOrder,
  getPurchaseOrder,
  updatePurchaseOrder,
} from "../index";
import { createTransactionService } from "../../transactions";
import { createStockMasters } from "../../stock";
import { enforceDuplicatesInTx } from "../../duplicates/guard";

const sql = createSql();
const txService = createTransactionService();
const stockMasters = createStockMasters();

describe("PO persistence, multi-godown service lines & duplicate guard savepoint resilience", () => {
  let companyId: string;
  const ownerId = `user_po_persist_${randomUUID().slice(0, 8)}`;
  let supplierId: string;
  let stockItemId: string;
  let serviceItemId: string;
  let primaryGodownId: string;

  const ownerScope = (): ReportScope => ({
    companyId,
    userId: ownerId,
    period: {
      key: "custom",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [co] = await sql`
      INSERT INTO company (
        legal_name, owner_user_id, state_code, books_begin_date,
        multi_godown_enabled, po_approval_enabled, po_approval_threshold
      )
      VALUES (
        'PO Persistence Test Co', ${ownerId}, '27', '2026-04-01',
        true, false, '50000.00'
      )
      RETURNING id
    `;
    companyId = co!.id;

    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyId}, ${ownerId}, 'owner', true)`;

    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId, userId: ownerId });
    });

    const party = await txService.createParty(ownerScope(), {
      name: "Mehta Industrial Supplies",
      partyType: "creditor",
      gstin: "27AABCM1234F1Z2",
      stateCode: "27",
      creditPeriodDays: 30,
    });
    supplierId = party.id;

    const existingGodowns = await stockMasters.listGodowns(ownerScope());
    primaryGodownId = existingGodowns[0]!.id;
    await stockMasters.createGodown(ownerScope(), {
      name: "Secondary Warehouse",
      code: "SEC-WH",
      allowDirectStock: true,
    });

    const units = await stockMasters.listUnits(ownerScope());
    const nosUnit = units.find((u) => u.symbol === "Nos") ?? units[0]!;

    const stockItem = await stockMasters.createItem(ownerScope(), {
      name: "Industrial Valve 25mm",
      itemType: "stock",
      unitId: nosUnit.id,
      hsnSac: "84818090",
      gstRate: "18.00",
      buyingPrice: "500.00",
      sellingPrice: "750.00",
    });
    stockItemId = stockItem.id;

    const serviceItem = await stockMasters.createItem(ownerScope(), {
      name: "Annual Maintenance Service",
      itemType: "service",
      unitId: nosUnit.id,
      hsnSac: "998719",
      gstRate: "18.00",
      buyingPrice: "2000.00",
      sellingPrice: "3500.00",
    });
    serviceItemId = serviceItem.id;
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await sql.end();
  });

  it("persists and hydrates discountType, discountValue, freeQty, and updates creditDays", async () => {
    const created = await createPurchaseOrder(ownerScope(), {
      poDate: "2026-11-12" as IsoDate,
      expectedDeliveryDate: "2026-11-20" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: primaryGodownId,
      paymentTerms: "Net 30 days",
      lines: [
        {
          stockItemId,
          itemName: "Industrial Valve 25mm",
          hsnSac: "84818090",
          unitSymbol: "Nos",
          orderedQty: "10",
          rate: "500.00",
          discountType: "percent",
          discountValue: "10",
          freeQty: "2.0000",
          gstRate: "18.00",
          godownId: primaryGodownId,
        },
      ],
    });

    expect(created.lines[0]?.discountType).toBe("percent");
    expect(created.lines[0]?.discountValue).toBe("10.0000");
    expect(created.lines[0]?.freeQty).toBe("2.0000");

    const fetchedBefore = await getPurchaseOrder(ownerScope(), created.id);
    expect(fetchedBefore?.lines[0]?.discountType).toBe("percent");
    expect(fetchedBefore?.lines[0]?.discountValue).toBe("10.0000");
    expect(fetchedBefore?.lines[0]?.freeQty).toBe("2.0000");

    const [creditBefore] = await sql<{ credit_days: number | null }[]>`
      SELECT credit_days FROM purchase_order WHERE id = ${created.id}::uuid
    `;
    expect(creditBefore?.credit_days).toBe(30);

    const updated = await updatePurchaseOrder(ownerScope(), created.id, {
      poDate: "2026-11-12" as IsoDate,
      expectedDeliveryDate: "2026-11-25" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: primaryGodownId,
      paymentTerms: "Net 45 days",
      lines: [
        {
          stockItemId,
          itemName: "Industrial Valve 25mm",
          hsnSac: "84818090",
          unitSymbol: "Nos",
          orderedQty: "10",
          rate: "500.00",
          discountType: "percent",
          discountValue: "10",
          freeQty: "2.0000",
          gstRate: "18.00",
          godownId: primaryGodownId,
        },
      ],
    });

    expect(updated.lines[0]?.discountType).toBe("percent");
    expect(updated.lines[0]?.discountValue).toBe("10.0000");
    expect(updated.lines[0]?.freeQty).toBe("2.0000");

    const [creditAfter] = await sql<{ credit_days: number | null }[]>`
      SELECT credit_days FROM purchase_order WHERE id = ${created.id}::uuid
    `;
    expect(creditAfter?.credit_days).toBe(45);
  });

  it("allows service lines without a godown under multi-godown while still requiring godown for stock lines", async () => {
    const servicePo = await createPurchaseOrder(ownerScope(), {
      poDate: "2026-11-14" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: null,
      paymentTerms: "Due on receipt",
      lines: [
        {
          stockItemId: serviceItemId,
          itemName: "Annual Maintenance Service",
          hsnSac: "998719",
          unitSymbol: "Nos",
          orderedQty: "1",
          rate: "2000.00",
          gstRate: "18.00",
          godownId: null,
        },
      ],
    });

    expect(servicePo.lines[0]?.godownId).toBeNull();

    const updatedServicePo = await updatePurchaseOrder(
      ownerScope(),
      servicePo.id,
      {
        poDate: "2026-11-14" as IsoDate,
        supplierAccountId: supplierId,
        deliveryGodownId: null,
        paymentTerms: "Net 15 days",
        lines: [
          {
            stockItemId: serviceItemId,
            itemName: "Annual Maintenance Service",
            hsnSac: "998719",
            unitSymbol: "Nos",
            orderedQty: "2",
            rate: "2000.00",
            gstRate: "18.00",
            godownId: null,
          },
        ],
      },
    );

    expect(updatedServicePo.lines[0]?.godownId).toBeNull();
    expect(updatedServicePo.lines[0]?.orderedQty).toBe("2.0000");

    await expect(
      createPurchaseOrder(ownerScope(), {
        poDate: "2026-11-14" as IsoDate,
        supplierAccountId: supplierId,
        deliveryGodownId: null,
        lines: [
          {
            stockItemId,
            itemName: "Industrial Valve 25mm",
            hsnSac: "84818090",
            unitSymbol: "Nos",
            orderedQty: "1",
            rate: "500.00",
            gstRate: "18.00",
            godownId: null,
          },
        ],
      }),
    ).rejects.toThrow(/godown/i);
  });

  it("keeps enclosing transaction healthy after enforceDuplicatesInTx runs", async () => {
    const insertedId = await withTenantTx(
      sql,
      companyId,
      ownerId,
      async (tx) => {
        await enforceDuplicatesInTx(tx, ownerScope(), "godown", {
          name: "Savepoint Verified Depot",
          code: "SP-DEPOT",
        });

        const rows = await tx.execute<{ id: string }>(drizzleSql`
          INSERT INTO godown (company_id, name, code, allow_direct_stock, is_active)
          VALUES (${companyId}::uuid, 'Savepoint Verified Depot', 'SP-DEPOT', true, true)
          RETURNING id::text AS id
        `);
        return rows[0]?.id ?? null;
      },
    );

    expect(insertedId).toBeTruthy();
  });
});
