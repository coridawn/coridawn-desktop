import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql as drizzleSql } from "drizzle-orm";
import Decimal from "decimal.js";
import { createSql, ensureCompanyMasters, withTenantTx } from "@coridawn/db";
import type { IsoDate, ReportScope } from "@coridawn/contracts";
import {
  approvePurchaseOrder,
  cancelGrn,
  closeOrCancelPurchaseOrder,
  createGrn,
  createPurchaseOrder,
  createTransactionService,
  ENTRY_FLOWS,
  evaluateThreeWayMatch,
  getGrn,
  getPendingGrnsReport,
  getPendingPurchaseOrdersReport,
  getProcurementSettings,
  getPurchaseOrder,
  getSupplierDeliveryPerformanceReport,
  getThreeWayMatchVarianceReport,
  listBillableProcurementSources,
  updateProcurementSettings,
} from "../index";
import { createStockMasters, createStockValuation } from "../stock";

const sql = createSql();
const txService = createTransactionService();
const stockMasters = createStockMasters();
const stockValuation = createStockValuation();

describe("Procurement: PO -> GRN -> Purchase Bill 3-Way Match", () => {
  let companyId: string;
  const ownerId = `user_proc_owner_${randomUUID().slice(0, 8)}`;
  const accountantId = `user_proc_acct_${randomUUID().slice(0, 8)}`;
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

  const accountantScope = (): ReportScope => ({
    companyId,
    userId: accountantId,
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
        po_approval_enabled, po_approval_threshold, grn_accrual_enabled,
        three_way_match_qty_tolerance_pct, three_way_match_rate_tolerance_pct
      )
      VALUES (
        'Procurement Test Co', ${ownerId}, '27', '2026-04-01',
        true, '10000.00', false,
        '0.00', '5.00'
      )
      RETURNING id
    `;
    companyId = co!.id;

    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyId}, ${ownerId}, 'owner', true)`;
    await sql`INSERT INTO membership (company_id, user_id, role, is_active) VALUES (${companyId}, ${accountantId}, 'accountant', true)`;

    await withTenantTx(sql, companyId, ownerId, async (tx) => {
      await ensureCompanyMasters({ tx, companyId, userId: ownerId });
    });

    const party = await txService.createParty(ownerScope(), {
      name: "Bharat Steel Traders",
      partyType: "creditor",
      gstin: "27AABCB1234F1Z8",
      stateCode: "27",
      creditPeriodDays: 30,
    });
    supplierId = party.id;

    const godowns = await stockMasters.listGodowns(ownerScope());
    godownId = godowns[0]!.id;

    const units = await stockMasters.listUnits(ownerScope());
    const nosUnit = units.find((u) => u.symbol === "Nos") ?? units[0]!;

    const item = await stockMasters.createItem(ownerScope(), {
      name: "CNC Spindle Bearing",
      unitId: nosUnit.id,
      hsnSac: "84821010",
      gstRate: "18.00",
      buyingPrice: "1000.00",
      sellingPrice: "1450.00",
      isBatchWise: true,
    });
    itemId = item.id;
  });

  afterAll(async () => {
    if (companyId) {
      await sql`DELETE FROM company WHERE id = ${companyId}::uuid`;
    }
    await sql.end();
  });

  it("enforces PO approval threshold, receives partial & final GRNs without double-counting stock, and checks 3-way tolerances", async () => {
    // 1. Accountant creates PO > ₹10,000 threshold -> status = pending_approval
    const po = await createPurchaseOrder(accountantScope(), {
      poDate: "2026-11-10" as IsoDate,
      expectedDeliveryDate: "2026-11-15" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: godownId,
      paymentTerms: "Net 30",
      lines: [
        {
          stockItemId: itemId,
          itemName: "CNC Spindle Bearing",
          hsnSac: "84821010",
          unitSymbol: "Nos",
          orderedQty: "10",
          rate: "1000.00",
          gstRate: "18.00",
        },
      ],
    });
    expect(po.status).toBe("pending_approval");
    expect(po.totalAmount).toBe("11800.00");

    // 2. Owner approves PO
    const approvedPo = await approvePurchaseOrder(ownerScope(), po.id);
    expect(approvedPo.status).toBe("approved");

    // 3. Cannot create GRN with rejected qty unless rejectionReason is given
    await expect(
      createGrn(ownerScope(), {
        grnDate: "2026-11-12" as IsoDate,
        purchaseOrderId: po.id,
        supplierAccountId: supplierId,
        godownId,
        supplierChallanNo: "DC-101",
        lines: [
          {
            purchaseOrderLineId: po.lines[0]!.id,
            stockItemId: itemId,
            itemName: "CNC Spindle Bearing",
            unitSymbol: "Nos",
            receivedQty: "6",
            acceptedQty: "5",
            rejectedQty: "1",
            rate: "1000.00",
          },
        ],
      }),
    ).rejects.toThrow(/rejection reason/i);

    // 4. Receive partial GRN #1 (6 received, 5 accepted, 1 rejected damaged)
    const grn1 = await createGrn(ownerScope(), {
      grnDate: "2026-11-12" as IsoDate,
      purchaseOrderId: po.id,
      supplierAccountId: supplierId,
      godownId,
      supplierChallanNo: "DC-101",
      vehicleNo: "MH12AB1234",
      lines: [
        {
          purchaseOrderLineId: po.lines[0]!.id,
          stockItemId: itemId,
          itemName: "CNC Spindle Bearing",
          unitSymbol: "Nos",
          receivedQty: "6",
          acceptedQty: "5",
          rejectedQty: "1",
          rejectionReason: "Damaged outer seal",
          rate: "1000.00",
          batchName: "B-NOV-01",
        },
      ],
    });
    expect(grn1.status).toBe("posted");
    expect(grn1.acceptedQtyTotal).toBe("5.0000");

    const poAfterGrn1 = await getPurchaseOrder(ownerScope(), po.id);
    expect(poAfterGrn1?.status).toBe("partially_received");
    expect(poAfterGrn1?.lines[0]?.pendingReceiveQty).toBe("5.0000");

    // Wave 1 (wh-u1): enriched BillableProcurementSource totals & godowns
    const billableSources = await listBillableProcurementSources(
      ownerScope(),
      supplierId,
    );
    const grnSrc = billableSources.find(
      (s) => s.sourceType === "grn" && s.id === grn1.id,
    );
    expect(grnSrc).toBeDefined();
    expect(grnSrc?.updatedAt).toBeTruthy();
    expect(grnSrc?.orderedQtyTotal).toBe("10.0000");
    expect(grnSrc?.receivedQtyTotal).toBe("5.0000");
    expect(grnSrc?.billedQtyTotal).toBe("0.0000");
    expect(grnSrc?.totalBillableQty).toBe("5.0000");
    expect(grnSrc?.godownNames.length).toBeGreaterThanOrEqual(1);
    expect(grnSrc?.lines[0]?.batchName).toBe("B-NOV-01");
    expect(grnSrc?.lines[0]?.godownName).toBeTruthy();

    // Stock level is immediately 5.0000 @ 1000.00 = 5000.00
    const levelsAfterGrn1 = await stockValuation.getLevels(ownerScope(), {
      asOf: "2026-11-30" as IsoDate,
    });
    expect(
      levelsAfterGrn1.find((l) => l.stockItemId === itemId)?.quantity,
    ).toBe("5.0000");

    // 5. Evaluate 3-way match within 5% rate tolerance (rate ₹1040 vs PO ₹1000 = +4%)
    const matchWithinTol = await evaluateThreeWayMatch(ownerScope(), [
      {
        stockItemId: itemId,
        itemName: "CNC Spindle Bearing",
        billedQty: "5",
        billedRate: "1040.00",
        purchaseOrderLineId: po.lines[0]!.id,
        grnLineId: grn1.lines[0]!.id,
      },
    ]);
    expect(matchWithinTol.requiresOverride).toBe(false);
    expect(matchWithinTol.overallStatus).toBe("variance_within_tolerance");

    // 6. Rate exceeding 5% tolerance (₹1150) requires overrideReason
    const matchExceedsTol = await evaluateThreeWayMatch(ownerScope(), [
      {
        stockItemId: itemId,
        itemName: "CNC Spindle Bearing",
        billedQty: "5",
        billedRate: "1150.00",
        purchaseOrderLineId: po.lines[0]!.id,
        grnLineId: grn1.lines[0]!.id,
      },
    ]);
    expect(matchExceedsTol.requiresOverride).toBe(true);

    // 7. Post Purchase Bill against GRN #1 @ ₹1040 (within tolerance) -> must NOT double-count stock!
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
      date: "2026-11-13" as IsoDate,
      narration: "Purchase against GRN #1",
      reference: "BST/26-27/001",
      dueDate: "2026-12-13" as IsoDate,
      creditPeriodDays: 30,
      items: [
        {
          key: "line-1",
          description: "CNC Spindle Bearing",
          stockItemId: itemId,
          taxRateId: rate18!.id,
          quantity: "5",
          rate: "1040.00",
          discount: "0",
          accountId: purchaseAcc.id,
        },
      ],
      journal: [],
      amount: "5200.00",
      allocations: [],
      stock: [
        {
          stockItemId: itemId,
          stockItemName: "CNC Spindle Bearing",
          godownId,
          godownName: null,
          quantity: "5",
          unitSymbol: "Nos",
          rate: "1040.00",
          amount: "5200.00",
          direction: "in",
        },
      ],
      procurement: {
        purchaseOrderId: po.id,
        grnIds: [grn1.id],
        lines: [
          {
            stockItemId: itemId,
            itemName: "CNC Spindle Bearing",
            purchaseOrderLineId: po.lines[0]!.id,
            grnLineId: grn1.lines[0]!.id,
            billedQty: "5",
            billedRate: "1040.00",
          },
        ],
      },
    });

    const levelsAfterBill1 = await stockValuation.getLevels(ownerScope(), {
      asOf: "2026-11-30" as IsoDate,
    });
    const bearLevel = levelsAfterBill1.find((l) => l.stockItemId === itemId)!;
    // Quantity must remain 5.0000 (NOT 10.0000!), stock valuation stays at GRN cost 5000.00 (200.00 variance booked to PPV)
    expect(bearLevel.quantity).toBe("5.0000");
    expect(bearLevel.value).toBe("5000.00");

    const reconcileAfterBill1 = await stockValuation.reconcile(ownerScope(), {
      asOf: "2026-11-30" as IsoDate,
    });
    expect(reconcileAfterBill1.isBalanced).toBe(true);

    const grn1AfterBill = await getGrn(ownerScope(), grn1.id);
    expect(grn1AfterBill?.status).toBe("fully_billed");

    // 8. Check reports show PO pending 5 Nos, 0 pending GRNs, variance report, delivery perf
    const pendingPos = await getPendingPurchaseOrdersReport(ownerScope(), {
      asOf: "2026-11-30" as IsoDate,
    });
    expect(
      pendingPos.some((r) => r.poId === po.id && r.pendingQty === "5.0000"),
    ).toBe(true);

    const pendingGrns = await getPendingGrnsReport(ownerScope(), {
      asOf: "2026-11-30" as IsoDate,
    });
    expect(pendingGrns.some((r) => r.grnId === grn1.id)).toBe(false);

    const variances = await getThreeWayMatchVarianceReport(ownerScope());
    expect(
      variances.some(
        (v) => v.poNumber === po.poNumber && v.rateVariance === "40.00",
      ),
    ).toBe(true);

    const perf = await getSupplierDeliveryPerformanceReport(ownerScope());
    expect(perf[0]?.onTimeCount).toBe(1);
    expect(new Decimal(perf[0]?.rejectionRatePct ?? "0").gt(0)).toBe(true);
  });

  it("supports GRN Accrual mode and clean cancellation reversal", async () => {
    const updatedSettings = await updateProcurementSettings(ownerScope(), {
      grnAccrualEnabled: true,
      poApprovalEnabled: false,
    });
    expect(updatedSettings.grnAccrualEnabled).toBe(true);
    const readSettings = await getProcurementSettings(ownerScope());
    expect(readSettings.grnAccrualEnabled).toBe(true);

    const po2 = await createPurchaseOrder(ownerScope(), {
      poDate: "2026-11-16" as IsoDate,
      supplierAccountId: supplierId,
      deliveryGodownId: godownId,
      lines: [
        {
          stockItemId: itemId,
          itemName: "CNC Spindle Bearing",
          orderedQty: "4",
          rate: "1000.00",
          gstRate: "18.00",
        },
      ],
    });
    expect(po2.status).toBe("approved");

    const grn2 = await createGrn(ownerScope(), {
      grnDate: "2026-11-17" as IsoDate,
      purchaseOrderId: po2.id,
      supplierAccountId: supplierId,
      godownId,
      lines: [
        {
          purchaseOrderLineId: po2.lines[0]!.id,
          stockItemId: itemId,
          itemName: "CNC Spindle Bearing",
          receivedQty: "4",
          acceptedQty: "4",
          rate: "1000.00",
        },
      ],
    });
    expect(grn2.voucherId).toBeTruthy();

    // Even BEFORE Purchase Bill posts, GRN Accrual mode keeps StockReconcile balanced!
    const reconcileBeforeBill = await stockValuation.reconcile(ownerScope(), {
      asOf: "2026-11-30" as IsoDate,
    });
    expect(reconcileBeforeBill.isBalanced).toBe(true);

    // Cancel GRN2 cleanly reverses stock + accrual + restores PO pending qty
    const cancelledGrn2 = await cancelGrn(
      ownerScope(),
      grn2.id,
      "Wrong batch delivered",
    );
    expect(cancelledGrn2.status).toBe("cancelled");

    const po2Restored = await getPurchaseOrder(ownerScope(), po2.id);
    expect(po2Restored?.status).toBe("approved");
    expect(po2Restored?.lines[0]?.receivedQty).toBe("0.0000");

    const billableAfterCancel = await listBillableProcurementSources(
      ownerScope(),
      supplierId,
    );
    expect(billableAfterCancel.some((s) => s.id === grn2.id)).toBe(false);

    // Close PO cleanly
    const closedPo = await closeOrCancelPurchaseOrder(
      ownerScope(),
      po2.id,
      "close",
      "No longer needed",
    );
    expect(closedPo.status).toBe("closed");
  });
});
