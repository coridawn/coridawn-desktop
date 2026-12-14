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
  ENTRY_FLOWS,
  getGrn,
  listBillableProcurementSources,
} from "../index";
import {
  createStockMasters,
  createStockValuation,
  isExpiryBeforeMfg,
  suggestExpiryFromMfg,
} from "../stock";

const sql = createSql();
const txService = createTransactionService();
const stockMasters = createStockMasters();
const stockValuation = createStockValuation();

describe("Wave 2 (wh-u2): Batch Mfg/Expiry, Shelf-Life FEFO & Per-Line Leaf Godowns", () => {
  let companyId: string;
  const ownerId = `user_u2_owner_${randomUUID().slice(0, 8)}`;
  let supplierId: string;
  let customerId: string;
  let itemId: string;
  let containerGodownId: string;
  let leafGodownAId: string;
  let leafGodownBId: string;
  let taxRate18Id: string;
  let purchaseAccId: string;
  let salesAccId: string;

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
        multi_godown_enabled, po_approval_enabled, po_approval_threshold, grn_accrual_enabled
      )
      VALUES (
        'Wave2 Batch Godown Co', ${ownerId}, '27', '2026-04-01',
        true, false, '0.00', false
      )
      RETURNING id
    `;
    companyId = co!.id;

    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyId}, ${ownerId}, 'owner', true)`;

    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId, userId: ownerId });
    });

    const supplier = await txService.createParty(ownerScope(), {
      name: "Cipla Pharma Distributors",
      partyType: "creditor",
      stateCode: "27",
      creditPeriodDays: 30,
    });
    supplierId = supplier.id;

    const customer = await txService.createParty(ownerScope(), {
      name: "Apollo Retail Chemist",
      partyType: "debtor",
      stateCode: "27",
      creditPeriodDays: 15,
    });
    customerId = customer.id;

    const existingGodowns = await stockMasters.listGodowns(ownerScope());
    leafGodownAId = existingGodowns[0]!.id;

    const containerGd = await stockMasters.createGodown(ownerScope(), {
      name: "Regional Hub Container",
      godownType: "standard",
      allowDirectStock: false,
      includeInStockReports: false,
    });
    containerGodownId = containerGd.id;

    const leafB = await stockMasters.createGodown(ownerScope(), {
      name: "Cold Storage Rack B",
      parentId: containerGodownId,
      allowDirectStock: true,
    });
    leafGodownBId = leafB.id;

    const units = await stockMasters.listUnits(ownerScope());
    const nosUnit = units.find((u) => u.symbol === "Nos") ?? units[0]!;

    const item = await stockMasters.createItem(ownerScope(), {
      name: "Vitamin D3 Sachet 60K",
      unitId: nosUnit.id,
      hsnSac: "30049099",
      gstRate: "18.00",
      buyingPrice: "100.00",
      sellingPrice: "150.00",
      isBatchWise: true,
      trackExpiry: true,
      shelfLifeDays: 180,
      defaultGodownId: leafGodownAId,
    });
    itemId = item.id;

    const accounts = await txService.listAccounts(ownerScope());
    purchaseAccId = accounts.find((a) => a.name === "Purchase Account")!.id;
    salesAccId = accounts.find((a) => a.name === "Sales Account")!.id;

    const rateRows = await withTenantTx(sql, companyId, ownerId, (tx) =>
      tx.execute<{ id: string }>(
        drizzleSql`SELECT id::text FROM tax_rate WHERE company_id = ${companyId}::uuid AND rate = 18 LIMIT 1`,
      ),
    );
    taxRate18Id = rateRows[0]!.id;
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await sql.end();
  });

  it("computes shelfLifeDays expiry cleanly and detects expiryDate < manufacturingDate", () => {
    expect(suggestExpiryFromMfg("2026-01-01", 180)).toBe("2026-06-30");
    expect(suggestExpiryFromMfg("2026-10-01", 365)).toBe("2027-10-01");
    expect(suggestExpiryFromMfg("", 180)).toBeNull();
    expect(isExpiryBeforeMfg("2026-05-10", "2026-05-09")).toBe(true);
    expect(isExpiryBeforeMfg("2026-05-10", "2026-05-10")).toBe(false);
  });

  it("rejects container godowns and expiry < mfg across PO, GRN, and vouchers", async () => {
    await expect(
      createPurchaseOrder(ownerScope(), {
        poDate: "2026-11-10" as IsoDate,
        supplierAccountId: supplierId,
        deliveryGodownId: containerGodownId,
        submitForApproval: true,
        lines: [
          {
            stockItemId: itemId,
            itemName: "Vitamin D3 Sachet 60K",
            orderedQty: "5",
            rate: "100.00",
            gstRate: "18.00",
          },
        ],
      }),
    ).rejects.toThrow(/container\/grouping godown/i);

    await expect(
      createGrn(ownerScope(), {
        grnDate: "2026-11-10" as IsoDate,
        supplierAccountId: supplierId,
        lines: [
          {
            stockItemId: itemId,
            itemName: "Vitamin D3 Sachet 60K",
            godownId: leafGodownAId,
            receivedQty: "5",
            acceptedQty: "5",
            rate: "100.00",
            batchName: "BAD-EXP",
            manufacturingDate: "2026-11-01" as IsoDate,
            expiryDate: "2026-10-15" as IsoDate,
          },
        ],
      }),
    ).rejects.toThrow(/earlier than manufacturing date/i);

    const purchaseFlow = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
    await expect(
      txService.postFlow(ownerScope(), {
        flow: purchaseFlow,
        partyAccountId: supplierId,
        cashAccountId: "",
        toAccountId: "",
        date: "2026-11-12" as IsoDate,
        narration: "Bad container godown test",
        reference: "ERR-001",
        items: [
          {
            key: "err-1",
            description: "Vitamin D3 Sachet 60K",
            stockItemId: itemId,
            taxRateId: taxRate18Id,
            quantity: "2",
            rate: "100.00",
            discount: "0",
            accountId: purchaseAccId,
          },
        ],
        journal: [],
        amount: "236.00",
        allocations: [],
        stock: [
          {
            stockItemId: itemId,
            stockItemName: "Vitamin D3 Sachet 60K",
            godownId: containerGodownId,
            godownName: "Regional Hub Container",
            quantity: "2",
            unitSymbol: "Nos",
            rate: "100.00",
            amount: "200.00",
            direction: "in",
            batchName: "BATCH-X",
            manufacturingDate: "2026-11-01",
            expiryDate: "2027-04-30",
          },
        ],
      }),
    ).rejects.toThrow(/container\/grouping godown/i);
  });

  it("carries batch, mfgDate, expiryDate and per-line leaf godowns end-to-end PO -> GRN -> Purchase -> FEFO Sale", async () => {
    // 1. Create PO with 2 lines targeting distinct leaf godowns
    const po = await createPurchaseOrder(ownerScope(), {
      poDate: "2026-11-10" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: leafGodownAId,
      submitForApproval: true,
      lines: [
        {
          stockItemId: itemId,
          itemName: "Vitamin D3 Sachet 60K",
          hsnSac: "30049099",
          unitSymbol: "Nos",
          orderedQty: "10",
          rate: "100.00",
          gstRate: "18.00",
          godownId: leafGodownAId,
        },
        {
          stockItemId: itemId,
          itemName: "Vitamin D3 Sachet 60K",
          hsnSac: "30049099",
          unitSymbol: "Nos",
          orderedQty: "6",
          rate: "100.00",
          gstRate: "18.00",
          godownId: leafGodownBId,
        },
      ],
    });
    const approvedPo =
      po.status === "approved"
        ? po
        : await approvePurchaseOrder(ownerScope(), po.id);
    expect(approvedPo.lines[0]!.godownId).toBe(leafGodownAId);
    expect(approvedPo.lines[1]!.godownId).toBe(leafGodownBId);

    // 2. Receive GRN with later expiry in Godown A and earlier expiry in Godown B
    const grn = await createGrn(ownerScope(), {
      grnDate: "2026-11-12" as IsoDate,
      purchaseOrderId: po.id,
      supplierAccountId: supplierId,
      lines: [
        {
          purchaseOrderId: po.id,
          purchaseOrderLineId: approvedPo.lines[0]!.id,
          stockItemId: itemId,
          itemName: "Vitamin D3 Sachet 60K",
          unitSymbol: "Nos",
          godownId: leafGodownAId,
          receivedQty: "10",
          acceptedQty: "10",
          rate: "100.00",
          batchName: "LOT-LATER",
          manufacturingDate: "2026-09-01" as IsoDate,
          expiryDate: "2027-06-30" as IsoDate,
        },
        {
          purchaseOrderId: po.id,
          purchaseOrderLineId: approvedPo.lines[1]!.id,
          stockItemId: itemId,
          itemName: "Vitamin D3 Sachet 60K",
          unitSymbol: "Nos",
          godownId: leafGodownBId,
          receivedQty: "6",
          acceptedQty: "6",
          rate: "100.00",
          batchName: "LOT-SOONER",
          manufacturingDate: "2026-08-01" as IsoDate,
          expiryDate: "2027-01-15" as IsoDate,
        },
      ],
    });

    const fetchedGrn = await getGrn(ownerScope(), grn.id);
    expect(fetchedGrn?.lines[0]?.manufacturingDate).toBe("2026-09-01");
    expect(fetchedGrn?.lines[1]?.manufacturingDate).toBe("2026-08-01");
    expect(fetchedGrn?.lines[1]?.godownId).toBe(leafGodownBId);

    const sources = await listBillableProcurementSources(
      ownerScope(),
      supplierId,
    );
    const grnSource = sources.find((s) => s.id === grn.id);
    expect(grnSource).toBeDefined();
    expect(grnSource!.lines[0]!.manufacturingDate).toBe("2026-09-01");
    expect(grnSource!.lines[0]!.expiryDate).toBe("2027-06-30");
    expect(grnSource!.lines[1]!.godownId).toBe(leafGodownBId);

    // 3. Post Purchase Bill carrying batch, mfg, expiry & distinct per-line godowns
    const purchaseFlow = ENTRY_FLOWS.find((f) => f.id === "purchase")!;
    const postedPurchase = await txService.postFlow(ownerScope(), {
      flow: purchaseFlow,
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-11-13" as IsoDate,
      narration: "Multi-godown batch purchase bill",
      reference: "INV-U2-01",
      items: [
        {
          key: "p-1",
          description: "Vitamin D3 Sachet 60K",
          stockItemId: itemId,
          taxRateId: taxRate18Id,
          quantity: "10",
          rate: "100.00",
          discount: "0",
          accountId: purchaseAccId,
          batchName: "LOT-LATER",
          manufacturingDate: "2026-09-01",
          expiryDate: "2027-06-30",
          godownId: leafGodownAId,
        },
        {
          key: "p-2",
          description: "Vitamin D3 Sachet 60K",
          stockItemId: itemId,
          taxRateId: taxRate18Id,
          quantity: "6",
          rate: "100.00",
          discount: "0",
          accountId: purchaseAccId,
          batchName: "LOT-SOONER",
          manufacturingDate: "2026-08-01",
          expiryDate: "2027-01-15",
          godownId: leafGodownBId,
          godownOverridden: true,
        },
      ],
      journal: [],
      amount: "1600.00",
      allocations: [],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "Vitamin D3 Sachet 60K",
          godownId: leafGodownAId,
          godownName: null,
          quantity: "10",
          unitSymbol: "Nos",
          rate: "100.00",
          amount: "1000.00",
          direction: "in",
          batchName: "LOT-LATER",
          manufacturingDate: "2026-09-01",
          expiryDate: "2027-06-30",
        },
        {
          stockItemId: itemId,
          stockItemName: "Vitamin D3 Sachet 60K",
          godownId: leafGodownBId,
          godownName: "Cold Storage Rack B",
          quantity: "6",
          unitSymbol: "Nos",
          rate: "100.00",
          amount: "600.00",
          direction: "in",
          batchName: "LOT-SOONER",
          manufacturingDate: "2026-08-01",
          expiryDate: "2027-01-15",
          godownOverridden: true,
        },
      ],
      procurement: {
        purchaseOrderId: po.id,
        grnIds: [grn.id],
        lines: [
          {
            stockItemId: itemId,
            itemName: "Vitamin D3 Sachet 60K",
            purchaseOrderLineId: approvedPo.lines[0]!.id,
            grnLineId: fetchedGrn!.lines[0]!.id,
            billedQty: "10",
            billedRate: "100.00",
          },
          {
            stockItemId: itemId,
            itemName: "Vitamin D3 Sachet 60K",
            purchaseOrderLineId: approvedPo.lines[1]!.id,
            grnLineId: fetchedGrn!.lines[1]!.id,
            billedQty: "6",
            billedRate: "100.00",
          },
        ],
      },
    });

    const vslRows = await withTenantTx(sql, companyId, ownerId, (tx) =>
      tx.execute<{
        batch_name: string | null;
        manufacturing_date: string | null;
        expiry_date: string | null;
        godown_id: string | null;
      }>(drizzleSql`
        SELECT batch_name, manufacturing_date::text, expiry_date::text, godown_id::text
        FROM voucher_stock_line
        WHERE company_id = ${companyId}::uuid
          AND voucher_id = ${postedPurchase.voucherId}::uuid
        ORDER BY id
      `),
    );
    expect(vslRows).toHaveLength(2);
    const laterRow = vslRows.find((r) => r.batch_name === "LOT-LATER");
    const soonerRow = vslRows.find((r) => r.batch_name === "LOT-SOONER");
    expect(laterRow).toEqual({
      batch_name: "LOT-LATER",
      manufacturing_date: "2026-09-01",
      expiry_date: "2027-06-30",
      godown_id: leafGodownAId,
    });
    expect(soonerRow).toEqual({
      batch_name: "LOT-SOONER",
      manufacturing_date: "2026-08-01",
      expiry_date: "2027-01-15",
      godown_id: leafGodownBId,
    });

    // 4. FEFO list puts LOT-SOONER (2027-01-15) before LOT-LATER (2027-06-30)
    const fefoBatches = await stockValuation.listBatchExpirySummary(
      ownerScope(),
      {
        stockItemId: itemId,
        asOf: "2026-11-20" as IsoDate,
      },
    );
    expect(fefoBatches.map((b) => b.batchName)).toEqual([
      "LOT-SOONER",
      "LOT-LATER",
    ]);
    expect(fefoBatches[0]!.manufacturingDate).toBe("2026-08-01");
    expect(fefoBatches[0]!.godownId).toBe(leafGodownBId);

    // 5. Outward Sales Invoice using first FEFO batch LOT-SOONER from leafGodownB
    const saleFlow = ENTRY_FLOWS.find((f) => f.id === "sale")!;
    const postedSale = await txService.postFlow(ownerScope(), {
      flow: saleFlow,
      partyAccountId: customerId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-11-15" as IsoDate,
      narration: "FEFO batch dispatch",
      reference: "",
      items: [
        {
          key: "s-1",
          description: "Vitamin D3 Sachet 60K",
          stockItemId: itemId,
          taxRateId: taxRate18Id,
          quantity: "4",
          rate: "150.00",
          discount: "0",
          accountId: salesAccId,
          batchName: "LOT-SOONER",
          manufacturingDate: "2026-08-01",
          expiryDate: "2027-01-15",
          godownId: leafGodownBId,
          godownOverridden: true,
        },
      ],
      journal: [],
      amount: "600.00",
      allocations: [],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "Vitamin D3 Sachet 60K",
          godownId: leafGodownBId,
          godownName: "Cold Storage Rack B",
          quantity: "4",
          unitSymbol: "Nos",
          rate: "150.00",
          amount: "600.00",
          direction: "out",
          batchName: "LOT-SOONER",
          manufacturingDate: "2026-08-01",
          expiryDate: "2027-01-15",
          godownOverridden: true,
        },
      ],
    });

    const saleVsl = await withTenantTx(sql, companyId, ownerId, (tx) =>
      tx.execute<{
        batch_name: string | null;
        manufacturing_date: string | null;
        expiry_date: string | null;
        godown_id: string | null;
      }>(drizzleSql`
        SELECT batch_name, manufacturing_date::text, expiry_date::text, godown_id::text
        FROM voucher_stock_line
        WHERE company_id = ${companyId}::uuid
          AND voucher_id = ${postedSale.voucherId}::uuid
      `),
    );
    expect(saleVsl[0]).toEqual({
      batch_name: "LOT-SOONER",
      manufacturing_date: "2026-08-01",
      expiry_date: "2027-01-15",
      godown_id: leafGodownBId,
    });

    const fefoAfterSale = await stockValuation.listBatchExpirySummary(
      ownerScope(),
      {
        stockItemId: itemId,
        asOf: "2026-11-20" as IsoDate,
      },
    );
    expect(fefoAfterSale[0]!.batchName).toBe("LOT-SOONER");
    expect(fefoAfterSale[0]!.quantity).toBe("2.0000");
    expect(fefoAfterSale[1]!.batchName).toBe("LOT-LATER");
    expect(fefoAfterSale[1]!.quantity).toBe("10.0000");

    const reconcile = await stockValuation.reconcile(ownerScope(), {
      asOf: "2026-11-30" as IsoDate,
    });
    expect(reconcile.isBalanced).toBe(true);
  });
});
