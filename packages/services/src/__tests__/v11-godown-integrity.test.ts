import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as drizzleSql } from "drizzle-orm";
import { createSql, ensureCompanyMasters, withTenantTx } from "@indisoftpro/db";
import type { IsoDate, ReportScope } from "@indisoftpro/contracts";
import {
  createGrn,
  createPurchaseOrder,
  createTransactionService,
  ENTRY_FLOWS,
  updateProcurementSettings,
} from "../index";
import { createStockMasters, createStockValuation } from "../stock";

const sql = createSql();
const txService = createTransactionService();
const stockMasters = createStockMasters();
const stockValuation = createStockValuation();

describe("v11 Phase 1: Multi-Godown Integrity (PO -> GRN -> Bill -> Stock) & Opening Stock by Godown", () => {
  let companyId: string;
  const ownerId = `user_v11_gd_${randomUUID().slice(0, 8)}`;
  let supplierId: string;
  let mainGodownId: string;
  let sector10GodownId: string;
  let newDelhiGodownId: string;
  let itemId: string;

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
        multi_godown_enabled, po_approval_enabled, grn_accrual_enabled
      )
      VALUES (
        'v11 Godown Test Co', ${ownerId}, '06', '2026-04-01',
        true, false, false
      )
      RETURNING id
    `;
    companyId = co!.id;
    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyId}, ${ownerId}, 'owner', true)`;

    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId, userId: ownerId });
    });

    const existingGodowns = await stockMasters.listGodowns(ownerScope());
    mainGodownId = existingGodowns[0]!.id;
    const s10 = await stockMasters.createGodown(ownerScope(), {
      name: "Sector 10 Godown",
    });
    const nd = await stockMasters.createGodown(ownerScope(), {
      name: "New Delhi Godown",
    });
    sector10GodownId = s10.id;
    newDelhiGodownId = nd.id;

    const party = await txService.createParty(ownerScope(), {
      name: "Transglobal Odyssey Private Limited",
      partyType: "creditor",
      gstin: "06AAJCT1081G1ZF",
      stateCode: "06",
      creditPeriodDays: 30,
    });
    supplierId = party.id;

    const units = await stockMasters.listUnits(ownerScope());
    const nosUnit = units.find((u) => u.symbol === "Nos") ?? units[0]!;

    // Test multi-godown opening stock validation: missing godown must be rejected
    await expect(
      stockMasters.createItem(ownerScope(), {
        name: "Invalid Missing Godown Item",
        unitId: nosUnit.id,
        openingBalances: [{ godownId: null, quantity: "5", rate: "100.00" }],
      }),
    ).rejects.toThrow(/Select a godown/i);

    const item = await stockMasters.createItem(ownerScope(), {
      name: "Macbook Laptop",
      unitId: nosUnit.id,
      hsnSac: "8471",
      gstRate: "18.00",
      buyingPrice: "75000.00",
      sellingPrice: "90000.00",
      openingBalances: [
        { godownId: sector10GodownId, quantity: "10", rate: "75000.00" },
      ],
    });
    itemId = item.id;
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await sql.end();
  });

  it("persists opening stock in Sector 10, allows editing to split 6/4 across two godowns, and keeps Trial Balance balanced", async () => {
    const opening = await stockMasters.getItemOpeningBalances(
      ownerScope(),
      itemId,
    );
    expect(opening.length).toBe(1);
    expect(opening[0]?.godownId).toBe(sector10GodownId);
    expect(opening[0]?.quantity).toBe("10.0000");

    // Edit opening stock to split 6 in Sector 10 + 4 in New Delhi
    await stockMasters.updateItem(ownerScope(), itemId, {
      name: "Macbook Laptop",
      buyingPrice: "75000.00",
      sellingPrice: "90000.00",
      openingBalances: [
        { godownId: sector10GodownId, quantity: "6", rate: "75000.00" },
        { godownId: newDelhiGodownId, quantity: "4", rate: "75000.00" },
      ],
    });

    const levels = await stockValuation.getLevels(ownerScope(), {
      asOf: "2026-11-30" as IsoDate,
      splitByGodown: true,
    });
    const byGd = new Map(
      levels
        .filter((l) => l.stockItemId === itemId)
        .map((l) => [l.godownId, l.quantity]),
    );
    expect(byGd.get(sector10GodownId)).toBe("6.0000");
    expect(byGd.get(newDelhiGodownId)).toBe("4.0000");
    expect(byGd.get(mainGodownId)).toBeUndefined();

    const reconcile = await stockValuation.reconcile(ownerScope(), {
      asOf: "2026-11-30" as IsoDate,
    });
    expect(reconcile.isBalanced).toBe(true);
  });

  it("routes PO-A (Sector 10, 5) + PO-B (New Delhi, 1) through 1 GRN -> Purchase Bill with zero stock in Main Location and no double-counting", async () => {
    await updateProcurementSettings(ownerScope(), {
      poApprovalEnabled: false,
      grnAccrualEnabled: false,
    });

    // Multi-godown PO without deliveryGodownId must fail
    await expect(
      createPurchaseOrder(ownerScope(), {
        poDate: "2026-11-18" as IsoDate,
        supplierAccountId: supplierId,
        deliveryGodownId: null,
        lines: [
          {
            stockItemId: itemId,
            itemName: "Macbook Laptop",
            orderedQty: "5",
            rate: "75000.00",
            gstRate: "18.00",
          },
        ],
      }),
    ).rejects.toThrow(/Select a delivery godown/i);

    const poA = await createPurchaseOrder(ownerScope(), {
      poDate: "2026-11-18" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: sector10GodownId,
      paymentTerms: "Net 7 days",
      lines: [
        {
          stockItemId: itemId,
          itemName: "Macbook Laptop",
          orderedQty: "5",
          rate: "75000.00",
          gstRate: "18.00",
        },
      ],
    });
    const poB = await createPurchaseOrder(ownerScope(), {
      poDate: "2026-11-18" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: newDelhiGodownId,
      paymentTerms: "Net 7 days",
      lines: [
        {
          stockItemId: itemId,
          itemName: "Macbook Laptop",
          orderedQty: "1",
          rate: "75000.00",
          gstRate: "18.00",
        },
      ],
    });

    // Standalone manual GRN line without godown must fail in multi-godown mode
    await expect(
      createGrn(ownerScope(), {
        grnDate: "2026-11-19" as IsoDate,
        supplierAccountId: supplierId,
        lines: [
          {
            stockItemId: itemId,
            itemName: "Macbook Laptop",
            receivedQty: "1",
            acceptedQty: "1",
            rate: "75000.00",
          },
        ],
      }),
    ).rejects.toThrow(/Select a godown/i);

    // 1 GRN linking BOTH POs -> each line inherits its PO's godown (Sector 10 vs New Delhi)
    const grn = await createGrn(ownerScope(), {
      grnDate: "2026-11-19" as IsoDate,
      purchaseOrderIds: [poA.id, poB.id],
      supplierAccountId: supplierId,
      godownId: newDelhiGodownId, // header must NOT override PO-A's Sector 10 godown!
      lines: [
        {
          purchaseOrderId: poA.id,
          purchaseOrderLineId: poA.lines[0]!.id,
          stockItemId: itemId,
          itemName: "Macbook Laptop",
          receivedQty: "5",
          acceptedQty: "5",
          rate: "75000.00",
        },
        {
          purchaseOrderId: poB.id,
          purchaseOrderLineId: poB.lines[0]!.id,
          stockItemId: itemId,
          itemName: "Macbook Laptop",
          receivedQty: "1",
          acceptedQty: "1",
          rate: "75000.00",
        },
      ],
    });

    expect(grn.lines[0]?.godownId).toBe(sector10GodownId);
    expect(grn.lines[1]?.godownId).toBe(newDelhiGodownId);

    // Verify human-readable movement labels
    const history = await stockValuation.getItemMovements(
      ownerScope(),
      itemId,
      {
        to: "2026-11-30" as IsoDate,
      },
    );
    expect(
      history.some((h) =>
        h.displayLabel?.includes(
          `${grn.grnNumber} · IN 5.0000 · Sector 10 Godown`,
        ),
      ),
    ).toBe(true);
    expect(
      history.some((h) =>
        h.displayLabel?.includes(
          `${grn.grnNumber} · IN 1.0000 · New Delhi Godown`,
        ),
      ),
    ).toBe(true);

    // Post Purchase Bill against GRN -> stock must NOT double-count, and bill lines inherit real godowns
    const purchaseFlow = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
    const accounts = await txService.listAccounts(ownerScope());
    const purchaseAcc = accounts.find((a) => a.name === "Purchase Account")!;
    const rateRows = await withTenantTx(sql, companyId, ownerId, (tx) =>
      tx.execute<{ id: string }>(
        drizzleSql`SELECT id::text FROM tax_rate WHERE company_id = ${companyId}::uuid AND rate = 18 LIMIT 1`,
      ),
    );
    const rate18 = rateRows[0]!;

    await txService.postFlow(ownerScope(), {
      flow: purchaseFlow,
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-11-19" as IsoDate,
      narration: "Purchase against multi-PO GRN",
      reference: "001",
      dueDate: "2026-11-26" as IsoDate,
      creditPeriodDays: 7,
      items: [
        {
          key: "line-1",
          description: "Macbook Laptop",
          stockItemId: itemId,
          taxRateId: rate18.id,
          quantity: "5",
          rate: "75000.00",
          discount: "0",
          accountId: purchaseAcc.id,
        },
        {
          key: "line-2",
          description: "Macbook Laptop",
          stockItemId: itemId,
          taxRateId: rate18.id,
          quantity: "1",
          rate: "75000.00",
          discount: "0",
          accountId: purchaseAcc.id,
        },
      ],
      journal: [],
      amount: "531000.00",
      allocations: [],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "Macbook Laptop",
          godownId: null, // must inherit Sector 10 from grn.lines[0]!
          godownName: null,
          quantity: "5",
          unitSymbol: "Nos",
          rate: "75000.00",
          amount: "375000.00",
          direction: "in",
        },
        {
          stockItemId: itemId,
          stockItemName: "Macbook Laptop",
          godownId: null, // must inherit New Delhi from grn.lines[1]!
          godownName: null,
          quantity: "1",
          unitSymbol: "Nos",
          rate: "75000.00",
          amount: "75000.00",
          direction: "in",
        },
      ],
      procurement: {
        purchaseOrderId: poA.id,
        grnIds: [grn.id],
        lines: [
          {
            stockItemId: itemId,
            itemName: "Macbook Laptop",
            purchaseOrderLineId: poA.lines[0]!.id,
            grnLineId: grn.lines[0]!.id,
            billedQty: "5",
            billedRate: "75000.00",
          },
          {
            stockItemId: itemId,
            itemName: "Macbook Laptop",
            purchaseOrderLineId: poB.lines[0]!.id,
            grnLineId: grn.lines[1]!.id,
            billedQty: "1",
            billedRate: "75000.00",
          },
        ],
      },
    });

    // Final stock levels: Sector 10 = 6 (opening) + 5 (GRN) = 11; New Delhi = 4 (opening) + 1 (GRN) = 5; Main Location = 0!
    const finalLevels = await stockValuation.getLevels(ownerScope(), {
      asOf: "2026-11-30" as IsoDate,
      splitByGodown: true,
    });
    const finalMap = new Map(
      finalLevels
        .filter((l) => l.stockItemId === itemId)
        .map((l) => [l.godownId, l.quantity]),
    );
    expect(finalMap.get(sector10GodownId)).toBe("11.0000");
    expect(finalMap.get(newDelhiGodownId)).toBe("5.0000");
    expect(finalMap.get(mainGodownId)).toBeUndefined();
  });
});
