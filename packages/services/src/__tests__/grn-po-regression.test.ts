import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as drizzleSql } from "drizzle-orm";
import { createSql, ensureCompanyMasters, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import {
  approvePurchaseOrder,
  createGrn,
  createPurchaseOrder,
  createTransactionService,
  getGrn,
  getPurchaseOrder,
  listGrns,
  listPurchaseOrders,
  listReceivablePurchaseOrderSources,
} from "../index";
import { createStockMasters } from "../stock";

const sql = createSql();
const txService = createTransactionService();
const stockMasters = createStockMasters();

describe("Regression: GRN creation with Purchase Order selected under FORCE RLS", () => {
  let companyId: string;
  let companyBId: string;
  const ownerId = `user_grn_reg_${randomUUID().slice(0, 8)}`;
  const ownerBId = `user_grn_reg_b_${randomUUID().slice(0, 8)}`;
  let supplierId: string;
  let itemId: string;
  let godownId: string;

  const ownerScope = (): ReportScope => ({
    companyId,
    userId: ownerId,
    period: {
      key: "fy",
      from: "2026-04-01" as IsoDate,
      to: "2027-03-31" as IsoDate,
    },
  });

  beforeAll(async () => {
    const [co] = await sql`
      INSERT INTO company (
        legal_name, owner_user_id, state_code, books_begin_date,
        po_approval_enabled, po_approval_threshold, grn_accrual_enabled
      )
      VALUES (
        'GRN PO Regression Co', ${ownerId}, '27', '2026-04-01',
        false, '0.00', true
      )
      RETURNING id
    `;
    companyId = co!.id;

    const [coB] = await sql`
      INSERT INTO company (
        legal_name, owner_user_id, state_code, books_begin_date
      )
      VALUES ('GRN PO Foreign Co', ${ownerBId}, '29', '2026-04-01')
      RETURNING id
    `;
    companyBId = coB!.id;

    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyId}, ${ownerId}, 'owner', true)`;
    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyBId}, ${ownerBId}, 'owner', true)`;

    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId, userId: ownerId });
    });

    const supplier = await txService.createParty(ownerScope(), {
      name: "Apex Industrial Supplies",
      partyType: "creditor",
      stateCode: "27",
      creditPeriodDays: 30,
    });
    supplierId = supplier.id;

    const godowns = await stockMasters.listGodowns(ownerScope());
    godownId = godowns[0]!.id;

    const units = await stockMasters.listUnits(ownerScope());
    const nosUnit = units.find((u) => u.symbol === "Nos") ?? units[0]!;

    const item = await stockMasters.createItem(ownerScope(), {
      name: "Industrial Valve 25mm",
      unitId: nosUnit.id,
      hsnSac: "84818030",
      gstRate: "18.00",
      buyingPrice: "250.00",
      sellingPrice: "400.00",
    });
    itemId = item.id;
  });

  afterAll(async () => {
    const ids = [companyId, companyBId].filter(Boolean);
    if (ids.length > 0) {
      await sql`DELETE FROM company WHERE id IN ${sql(ids)}`;
    }
    await sql.end();
  });

  it("allows inserting and reading grn_purchase_order under non-BYPASSRLS app role with tenant context and isolates foreign tenants", async () => {
    const po = await createPurchaseOrder(ownerScope(), {
      poDate: "2026-11-10" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: godownId,
      lines: [
        {
          stockItemId: itemId,
          itemName: "Industrial Valve 25mm",
          orderedQty: "5",
          rate: "250.00",
          gstRate: "18.00",
        },
      ],
    });
    const approvedPo =
      po.status === "approved"
        ? po
        : await approvePurchaseOrder(ownerScope(), po.id);

    const grn = await createGrn(ownerScope(), {
      grnDate: "2026-11-12" as IsoDate,
      purchaseOrderId: approvedPo.id,
      supplierAccountId: supplierId,
      godownId,
      lines: [
        {
          purchaseOrderId: approvedPo.id,
          purchaseOrderLineId: approvedPo.lines[0]!.id,
          stockItemId: itemId,
          itemName: "Industrial Valve 25mm",
          receivedQty: "5",
          acceptedQty: "5",
          rate: "250.00",
        },
      ],
    });

    // Simulate non-BYPASSRLS `app` role writing to and reading from grn_purchase_order inside withTenantTx
    const ownRows = await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await tx.execute(drizzleSql`SET LOCAL ROLE app`);
      await tx.execute(drizzleSql`
        INSERT INTO grn_purchase_order (company_id, grn_id, purchase_order_id)
        VALUES (${companyId}::uuid, ${grn.id}::uuid, ${approvedPo.id}::uuid)
        ON CONFLICT (company_id, grn_id, purchase_order_id) DO NOTHING
      `);
      return tx.execute<{ id: string }>(drizzleSql`
        SELECT id::text FROM grn_purchase_order WHERE grn_id = ${grn.id}::uuid
      `);
    });
    expect(ownRows.length).toBe(1);

    const foreignRows = await withTenantTx(
      sql,
      companyBId,
      ownerBId,
      async (tx) => {
        await tx.execute(drizzleSql`SET LOCAL ROLE app`);
        return tx.execute<{ id: string }>(drizzleSql`
        SELECT id::text FROM grn_purchase_order WHERE grn_id = ${grn.id}::uuid
      `);
      },
    );
    expect(foreignRows).toHaveLength(0);
  });

  it("links multi-PO GRNs cleanly across accrual voucher, getGrn, listGrns, and getPurchaseOrder", async () => {
    const po1 = await createPurchaseOrder(ownerScope(), {
      poDate: "2026-11-11" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: godownId,
      lines: [
        {
          stockItemId: itemId,
          itemName: "Industrial Valve 25mm",
          orderedQty: "3",
          rate: "250.00",
          gstRate: "18.00",
        },
      ],
    });
    const po2 = await createPurchaseOrder(ownerScope(), {
      poDate: "2026-11-11" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: godownId,
      lines: [
        {
          stockItemId: itemId,
          itemName: "Industrial Valve 25mm",
          orderedQty: "4",
          rate: "250.00",
          gstRate: "18.00",
        },
      ],
    });

    const grn = await createGrn(ownerScope(), {
      grnDate: "2026-11-13" as IsoDate,
      purchaseOrderIds: [po1.id, po2.id],
      supplierAccountId: supplierId,
      godownId,
      lines: [
        {
          purchaseOrderId: po1.id,
          purchaseOrderLineId: po1.lines[0]!.id,
          stockItemId: itemId,
          itemName: "Industrial Valve 25mm",
          receivedQty: "3",
          acceptedQty: "3",
          rate: "250.00",
        },
        {
          purchaseOrderId: po2.id,
          purchaseOrderLineId: po2.lines[0]!.id,
          stockItemId: itemId,
          itemName: "Industrial Valve 25mm",
          receivedQty: "4",
          acceptedQty: "4",
          rate: "250.00",
        },
      ],
    });

    expect(grn.purchaseOrderId).toBe(po1.id);
    expect(grn.linkedPos?.map((p) => p.id)).toEqual(
      expect.arrayContaining([po1.id, po2.id]),
    );
    expect(grn.voucherId).toBeTruthy();

    const [voucherRow] = await sql<{ purchase_order_id: string | null }[]>`
      SELECT purchase_order_id::text FROM voucher WHERE id = ${grn.voucherId}::uuid
    `;
    expect(voucherRow?.purchase_order_id).toBe(po1.id);

    const po2Detail = await getPurchaseOrder(ownerScope(), po2.id);
    expect(po2Detail?.status).toBe("fully_received");
    expect(po2Detail?.linkedGrns.some((g) => g.id === grn.id)).toBe(true);

    const poSummaries = await listPurchaseOrders(ownerScope(), {
      supplierAccountId: supplierId,
    });
    const po2Summary = poSummaries.find((p) => p.id === po2.id);
    expect(po2Summary?.grnCount).toBe(1);

    const grnSummaries = await listGrns(ownerScope(), {
      supplierAccountId: supplierId,
    });
    const grnSummary = grnSummaries.find((g) => g.id === grn.id);
    expect(grnSummary?.poNumbers).toEqual(
      expect.arrayContaining([po1.poNumber, po2.poNumber]),
    );

    const fetchedGrn = await getGrn(ownerScope(), grn.id);
    expect(fetchedGrn?.poNumbers).toEqual(
      expect.arrayContaining([po1.poNumber, po2.poNumber]),
    );

    // Fully received POs should NOT appear in receivable sources, while open POs SHOULD appear
    const receivableBefore = await listReceivablePurchaseOrderSources(
      ownerScope(),
      supplierId,
    );
    expect(
      receivableBefore.some((s) => s.id === po1.id || s.id === po2.id),
    ).toBe(false);

    const openPo = await createPurchaseOrder(ownerScope(), {
      poDate: "2026-11-14" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: godownId,
      lines: [
        {
          stockItemId: itemId,
          itemName: "Industrial Valve 25mm",
          orderedQty: "6",
          rate: "250.00",
          gstRate: "18.00",
        },
      ],
    });
    const receivableAfter = await listReceivablePurchaseOrderSources(
      ownerScope(),
      supplierId,
    );
    const foundOpen = receivableAfter.find((s) => s.id === openPo.id);
    expect(foundOpen).toBeDefined();
    expect(foundOpen?.sourceType).toBe("po");
    expect(foundOpen?.totalBillableQty).toBe("6.0000");
    expect(foundOpen?.lines[0]?.remainingBillableQty).toBe("6.0000");
  });
});
