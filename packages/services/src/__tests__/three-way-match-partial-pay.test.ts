import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Period, ReportScope } from "@coridawn/contracts";
import {
  createSql,
  schema,
  seedCompanyMasters,
  withTenantTx,
} from "@coridawn/db";
import {
  listOpenBills,
  listOpenCredits,
  reverseBillAllocationsInTx,
  settleBills,
} from "../billwise/engine";
import {
  approvePurchaseOrder,
  createGrn,
  createPurchaseOrder,
} from "../procurement";
import {
  cancelSalesOrder,
  createDeliveryNote,
  createInvoiceFromSalesOrders,
  createSalesOrder,
  getSalesOrderDetails,
  submitSalesOrder,
} from "../sales-order";
import { ENTRY_FLOWS, type EntryFlow } from "../transactions/flows";
import {
  createTransactionService,
  type FlowSubmission,
} from "../transactions/index";

const client = createSql();
const service = createTransactionService();
const userId = `wave1b_proc_${randomUUID().slice(0, 8)}`;
const period: Period = { key: "custom", from: "2026-04-01", to: "2026-04-30" };

function flowOf(id: string): EntryFlow {
  const f = ENTRY_FLOWS.find((x) => x.id === id);
  if (!f) throw new Error(`Missing ENTRY_FLOW ${id}`);
  return f;
}

describe("Wave 1B: Procurement 3-Way Match, O2C DN Reconciliation, CN/DN & Auto-Settled Reversals", () => {
  let companyId: string;
  let scope: ReportScope;
  let godownId: string;
  let itemId: string;
  let supplierId: string;
  let customerId: string;
  let salesId: string;
  let purchaseId: string;
  let cashId: string;

  beforeAll(async () => {
    const [co] = await client<{ id: string }[]>`
      INSERT INTO company (legal_name, owner_user_id, state_code, gstin, books_begin_date, created_at, updated_at)
      VALUES (${`Wave1B Proc Co ${randomUUID().slice(0, 8)}`}, ${userId}, '27', '27ABCDE1234F1Z5', '2026-04-01', NOW(), NOW())
      RETURNING id
    `;
    companyId = co!.id;
    scope = { companyId, userId, period };

    const [scalePlan] = await client<{ id: string }[]>`
      SELECT id::text AS id FROM plan WHERE name = 'scale' LIMIT 1
    `;
    if (scalePlan) {
      await client`
        INSERT INTO subscription (company_id, plan_id, status, current_period_start, current_period_end, created_at, updated_at)
        VALUES (${companyId}::uuid, ${scalePlan.id}::uuid, 'active', NOW() - interval '1 day', NOW() + interval '30 days', NOW(), NOW())
      `;
    }

    await withTenantTx(client, companyId, userId, async (tx) => {
      await seedCompanyMasters({ tx, companyId });
      const grps = await tx.execute<{ id: string; reserved_key: string }>(sql`
        SELECT id::text AS id, reserved_key FROM account_group WHERE company_id = ${companyId}::uuid
      `);
      const grp = Object.fromEntries(grps.map((g) => [g.reserved_key, g.id]));
      await tx.execute(sql`
        INSERT INTO account (company_id, account_group_id, name, is_party, party_type, state_code, bill_wise_enabled)
        VALUES
          (${companyId}::uuid, ${grp["sundry_creditors"]}::uuid, 'Wave1B Supplier', true, 'creditor', '27', true),
          (${companyId}::uuid, ${grp["sundry_debtors"]}::uuid, 'Wave1B Customer', true, 'debtor', '27', true)
      `);
      const [gd] = await tx
        .insert(schema.godown)
        .values({ companyId, name: "Warehouse A" })
        .returning({ id: schema.godown.id });
      godownId = gd!.id;

      const [it] = await tx
        .insert(schema.stockItem)
        .values({
          companyId,
          name: "Industrial Motor",
          hsnSac: "8501",
          gstRate: "18.00",
          standardCost: "100.00",
          valuationMethod: "weighted_average",
        })
        .returning({ id: schema.stockItem.id });
      itemId = it!.id;
    });

    const accounts = await service.listAccounts(scope);
    const byName = Object.fromEntries(accounts.map((a) => [a.name, a.id]));
    supplierId = byName["Wave1B Supplier"]!;
    customerId = byName["Wave1B Customer"]!;
    salesId = byName["Sales Account"]!;
    purchaseId = byName["Purchase Account"]!;
    cashId = byName["Cash"]!;
  });

  afterAll(async () => {
    if (companyId) {
      await client`DELETE FROM subscription WHERE company_id = ${companyId}::uuid`.catch(
        () => undefined,
      );
      await client`DELETE FROM company WHERE id = ${companyId}::uuid`.catch(
        () => undefined,
      );
    }
    await client.end({ timeout: 2 });
  });

  it("caps PO->GRN over-receipt, reverses purchase bill procurement on amend, and recomputes GRN/PO state", async () => {
    const po = await createPurchaseOrder(scope, {
      supplierAccountId: supplierId,
      poDate: "2026-04-02",
      deliveryGodownId: godownId,
      lines: [
        {
          stockItemId: itemId,
          itemName: "Industrial Motor",
          orderedQty: "10",
          rate: "100.00",
          gstRate: "0",
          godownId,
        },
      ],
    });
    if (po.status !== "approved") {
      await approvePurchaseOrder(scope, po.id);
    }

    const poLineId = po.lines[0]!.id;
    await expect(
      createGrn(scope, {
        supplierAccountId: supplierId,
        purchaseOrderId: po.id,
        grnDate: "2026-04-03",
        godownId,
        lines: [
          {
            purchaseOrderId: po.id,
            purchaseOrderLineId: poLineId,
            stockItemId: itemId,
            itemName: "Industrial Motor",
            receivedQty: "12",
            acceptedQty: "12",
            rate: "100.00",
            godownId,
          },
        ],
      }),
    ).rejects.toThrow(/exceeds remaining unreceived PO quantity/i);

    const grn = await createGrn(scope, {
      supplierAccountId: supplierId,
      purchaseOrderId: po.id,
      grnDate: "2026-04-03",
      godownId,
      lines: [
        {
          purchaseOrderId: po.id,
          purchaseOrderLineId: poLineId,
          stockItemId: itemId,
          itemName: "Industrial Motor",
          receivedQty: "6",
          acceptedQty: "6",
          rate: "100.00",
          godownId,
        },
      ],
    });

    const grnLineId = grn.lines[0]!.id;
    const baseBill: FlowSubmission = {
      flow: flowOf("purchase"),
      partyAccountId: supplierId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-04",
      narration: "Bill vs GRN",
      reference: "PB-001",
      dueDate: null,
      creditPeriodDays: 30,
      items: [
        {
          key: "l1",
          accountId: purchaseId,
          description: "Industrial Motor",
          quantity: "6",
          rate: "100.00",
          discount: "0.00",
          stockItemId: itemId,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "600.00",
      allocations: [],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "Industrial Motor",
          godownId,
          godownName: "Warehouse A",
          quantity: "6",
          unitSymbol: "Nos",
          rate: "100.00",
          amount: "600.00",
          direction: "in",
        },
      ],
      procurement: {
        purchaseOrderId: po.id,
        grnIds: [grn.id],
        lines: [
          {
            stockItemId: itemId,
            itemName: "Industrial Motor",
            purchaseOrderLineId: poLineId,
            grnLineId,
            billedQty: "6",
            billedRate: "100.00",
          },
        ],
      },
    };
    const postedBill = await service.postFlow(scope, baseBill);

    // Amend down to qty 4 and verify old match rolled back + GRN became partially_billed
    const amendedBill: FlowSubmission = {
      ...baseBill,
      reference: "PB-001-REV",
      items: [{ ...baseBill.items[0]!, quantity: "4" }],
      amount: "400.00",
      stock: [{ ...baseBill.stock[0]!, quantity: "4", amount: "400.00" }],
      procurement: {
        purchaseOrderId: po.id,
        grnIds: [grn.id],
        lines: [
          {
            stockItemId: itemId,
            itemName: "Industrial Motor",
            purchaseOrderLineId: poLineId,
            grnLineId,
            billedQty: "4",
            billedRate: "100.00",
          },
        ],
      },
    };
    await service.amendFlow(scope, postedBill.voucherId, amendedBill);

    const [grnState] = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ status: string; billed_qty: string }>(sql`
        SELECT g.status, gl.billed_qty::text
        FROM goods_receipt_note g
        JOIN grn_line gl ON gl.grn_id = g.id
        WHERE g.id = ${grn.id}::uuid
      `),
    );
    expect(grnState?.status).toBe("partially_billed");
    expect(Number(grnState?.billed_qty)).toBe(4);
  });

  it("blocks cancelling delivered SO, invoices GST + voucher_stock_line, and reconciles DN stock without double-deduction", async () => {
    const so = await createSalesOrder(scope, {
      customerAccountId: customerId,
      orderDate: "2026-04-05",
      placeOfSupply: "27-Maharashtra",
      deliveryGodownId: godownId,
      lines: [
        {
          stockItemId: itemId,
          description: "Industrial Motor",
          quantity: "6",
          rate: "200.00",
          gstRate: "18.00",
          godownId,
        },
      ],
    });
    await submitSalesOrder(scope, so.id, {
      requireApprovalAbovePaise: 99_999_999,
    });
    const det = await getSalesOrderDetails(scope, so.id);
    const solId = det.lines[0]!.id;

    // Deliver 4 units first
    await createDeliveryNote(scope, {
      customerAccountId: customerId,
      deliveryDate: "2026-04-06",
      godownId,
      lines: [
        {
          salesOrderId: so.id,
          salesOrderLineId: solId,
          quantity: "4",
          godownId,
        },
      ],
    });

    await expect(
      cancelSalesOrder(scope, { orderId: so.id, reason: "Too late" }),
    ).rejects.toThrow(/already has deliveries or invoices/i);

    const stockBeforeInv = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ qty: string }>(sql`
        SELECT COALESCE(SUM(CASE WHEN direction='in' THEN quantity ELSE -quantity END), 0)::text AS qty
        FROM stock_movement
        WHERE company_id = ${companyId}::uuid AND stock_item_id = ${itemId}::uuid
      `),
    );

    // Invoice 5 units: 4 already delivered via DN, so only 1 undelivered unit deducted from stock
    const inv = await createInvoiceFromSalesOrders(scope, {
      customerAccountId: customerId,
      invoiceDate: "2026-04-07",
      salesAccountId: salesId,
      lines: [{ salesOrderId: so.id, salesOrderLineId: solId, quantity: "5" }],
    });

    const [stockAfterInv, vslRows, dnlRow, gstDoc] = await withTenantTx(
      client,
      companyId,
      userId,
      async (tx) => [
        await tx.execute<{ qty: string }>(sql`
          SELECT COALESCE(SUM(CASE WHEN direction='in' THEN quantity ELSE -quantity END), 0)::text AS qty
          FROM stock_movement
          WHERE company_id = ${companyId}::uuid AND stock_item_id = ${itemId}::uuid
        `),
        await tx.execute<{ qty: string }>(sql`
          SELECT quantity::text AS qty FROM voucher_stock_line WHERE voucher_id = ${inv.id}::uuid
        `),
        await tx.execute<{ invoiced_qty: string }>(sql`
          SELECT invoiced_qty::text FROM delivery_note_line WHERE sales_order_line_id = ${solId}::uuid
        `),
        await tx.execute<{ cgst: string; sgst: string }>(sql`
          SELECT cgst::text, sgst::text FROM gst_document WHERE voucher_id = ${inv.id}::uuid
        `),
      ],
    );

    expect(Number(stockBeforeInv[0]?.qty) - Number(stockAfterInv[0]?.qty)).toBe(
      1,
    );
    expect(Number(vslRows[0]?.qty)).toBe(5);
    expect(Number(dnlRow[0]?.invoiced_qty)).toBe(4);
    expect(Number(gstDoc[0]?.cgst)).toBe(90);
    expect(Number(gstDoc[0]?.sgst)).toBe(90);

    // Not yet allDelivered & allInvoiced -> must NOT be fulfilled
    const detAfter = await getSalesOrderDetails(scope, so.id);
    expect(detAfter.order.status).toBe("partially_invoiced");
  });

  it("supports against_ref on Credit Notes, sale-return cost valuation, mixed settleBills, and paid_full auto-reversal without deadlock", async () => {
    // Post a paid_full cash sale and amend it cleanly (linked auto-settlement receipt auto-reverses)
    const cashSale = await service.postFlow(scope, {
      flow: flowOf("sale"),
      partyAccountId: customerId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-10",
      narration: "Paid full sale",
      reference: "INV-PF-1",
      dueDate: null,
      creditPeriodDays: 30,
      items: [
        {
          key: "l1",
          accountId: salesId,
          description: "Industrial Motor",
          quantity: "1",
          rate: "500.00",
          discount: "0.00",
          stockItemId: itemId,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "500.00",
      allocations: [],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "Industrial Motor",
          godownId,
          godownName: "Warehouse A",
          quantity: "1",
          unitSymbol: "Nos",
          rate: "100.00",
          amount: "100.00",
          direction: "out",
        },
      ],
      settlement: {
        mode: "paid_full",
        cashOrBankAccountId: cashId,
      },
    });
    expect(cashSale.receiptVoucherId).toBeTruthy();

    await expect(
      service.amendFlow(scope, cashSale.voucherId, {
        flow: flowOf("sale"),
        partyAccountId: customerId,
        cashAccountId: "",
        toAccountId: "",
        date: "2026-04-10",
        narration: "Amended paid full sale",
        reference: "INV-PF-1A",
        dueDate: null,
        creditPeriodDays: 30,
        items: [
          {
            key: "l1",
            accountId: salesId,
            description: "Industrial Motor",
            quantity: "1",
            rate: "600.00",
            discount: "0.00",
            stockItemId: itemId,
            taxRateId: null,
          },
        ],
        journal: [],
        amount: "600.00",
        allocations: [],
        stock: [
          {
            stockItemId: itemId,
            stockItemName: "Industrial Motor",
            godownId,
            godownName: "Warehouse A",
            quantity: "1",
            unitSymbol: "Nos",
            rate: "100.00",
            amount: "100.00",
            direction: "out",
          },
        ],
      }),
    ).resolves.toMatchObject({ total: "600.00" });

    // Credit sale settled against_ref by sale-return Credit Note + sale-return priced at cost (100.00 instead of 250.00)
    const creditSale = await service.postFlow(scope, {
      flow: flowOf("sale"),
      partyAccountId: customerId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-12",
      narration: "Credit sale",
      reference: "INV-CN-1",
      dueDate: null,
      creditPeriodDays: 30,
      items: [
        {
          key: "l1",
          accountId: salesId,
          description: "Industrial Motor",
          quantity: "2",
          rate: "250.00",
          discount: "0.00",
          stockItemId: itemId,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "500.00",
      allocations: [],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "Industrial Motor",
          godownId,
          godownName: "Warehouse A",
          quantity: "2",
          unitSymbol: "Nos",
          rate: "100.00",
          amount: "200.00",
          direction: "out",
        },
      ],
    });

    await service.postFlow(scope, {
      flow: flowOf("sale-return"),
      partyAccountId: customerId,
      cashAccountId: "",
      toAccountId: "",
      date: "2026-04-13",
      narration: "Return against INV-CN-1",
      reference: "CRN-1",
      dueDate: null,
      creditPeriodDays: 30,
      items: [
        {
          key: "l1",
          accountId: salesId,
          description: "Industrial Motor",
          quantity: "1",
          rate: "250.00",
          discount: "0.00",
          stockItemId: itemId,
          taxRateId: null,
        },
      ],
      journal: [],
      amount: "250.00",
      allocations: [
        {
          billType: "against_ref",
          billName: "INV-CN-1",
          amount: "250.00",
        },
      ],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "Industrial Motor",
          godownId,
          godownName: "Warehouse A",
          quantity: "1",
          unitSymbol: "Nos",
          rate: "250.00",
          amount: "250.00",
          direction: "in",
        },
      ],
    });

    const openAfterCn = await listOpenBills(scope, customerId);
    const invCn = openAfterCn.find((b) => b.refNo === "INV-CN-1");
    expect(invCn?.outstandingPaise).toBe(25_000);

    // Reversing INV-CN-1 must fail because external CRN-1 settled against it
    await expect(
      withTenantTx(client, companyId, userId, (tx) =>
        reverseBillAllocationsInTx(tx, companyId, creditSale.voucherId, userId),
      ),
    ).rejects.toThrow(/active settlement/i);

    // Sale-return stock movement must be valued at cost (~100.00), not selling price (250.00)
    const srMoves = await withTenantTx(client, companyId, userId, (tx) =>
      tx.execute<{ rate: string; value: string }>(sql`
        SELECT m.rate::text, m.value::text
        FROM stock_movement m
        JOIN voucher v ON v.id = m.voucher_id
        WHERE m.company_id = ${companyId}::uuid
          AND v.voucher_type = 'credit_note'
          AND m.direction = 'in'
      `),
    );
    expect(Number(srMoves[0]?.value)).toBe(100);

    // Mixed settleBills: advance + on_account together consume BOTH credits!
    const advReceipt = await service.postFlow(scope, {
      flow: flowOf("money-in"),
      partyAccountId: customerId,
      cashAccountId: cashId,
      toAccountId: "",
      date: "2026-04-14",
      narration: "Mixed credit receipt",
      reference: "RCPT-MIX",
      dueDate: null,
      creditPeriodDays: null,
      items: [],
      journal: [],
      amount: "250.00",
      allocations: [
        { billType: "advance", billName: "ADV-MIX", amount: "150.00" },
        { billType: "on_account", billName: "OA-MIX", amount: "100.00" },
      ],
      stock: [],
    });
    expect(advReceipt.voucherId).toBeTruthy();

    const creditsBefore = await listOpenCredits(scope, customerId);
    const advItem = creditsBefore.find(
      (c) => c.kind === "advance" && c.refNo === "ADV-MIX",
    )!;
    const oaItem = creditsBefore.find((c) => c.kind === "on_account")!;

    await settleBills(scope, {
      ledgerId: customerId,
      billAllocations: [{ billRefId: invCn!.billRefId, amountPaise: 25_000 }],
      creditItems: [
        {
          kind: "advance",
          id: advItem.id,
          billRefId: advItem.billRefId,
          amountPaise: 15_000,
        },
        {
          kind: "on_account",
          id: oaItem.id,
          billRefId: null,
          amountPaise: 10_000,
        },
      ],
      date: "2026-04-15",
    });

    const openFinal = await listOpenBills(scope, customerId);
    expect(openFinal.find((b) => b.refNo === "INV-CN-1")).toBeUndefined();
    const creditsAfter = await listOpenCredits(scope, customerId);
    expect(creditsAfter.some((c) => c.refNo === "ADV-MIX")).toBe(false);
    expect(creditsAfter.some((c) => c.kind === "on_account")).toBe(false);
  });
});
