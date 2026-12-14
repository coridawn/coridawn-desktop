import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { IsoDate, Money, Quantity } from "@coridawn/contracts";
import type {
  BillableProcurementSource,
  PurchaseOrderDetail,
} from "@coridawn/services/procurement";
import {
  buildGrnLinesFromPo,
  buildGrnLinesFromSources,
} from "../../../lib/procurement/autofill";

const itemsById = new Map([
  [
    "item-1",
    {
      isBatchWise: true,
      isSerialWise: false,
      trackExpiry: true,
      shelfLifeDays: 180,
    },
  ],
]);

const godownNameById = new Map([["gd-1", "Main Warehouse"]]);

describe("GRN PO hydration helpers", () => {
  it("buildGrnLinesFromSources hydrates pending quantities, rates, PO references, and tracking flags", () => {
    const sources: BillableProcurementSource[] = [
      {
        sourceType: "po",
        id: "po-1",
        number: "PO/26-27/0001",
        date: "2026-11-10" as IsoDate,
        status: "partially_received",
        supplierAccountId: "sup-1",
        supplierName: "Apex Supplies",
        purchaseOrderId: "po-1",
        poNumber: "PO/26-27/0001",
        orderedQtyTotal: "10.0000" as Quantity,
        receivedQtyTotal: "4.0000" as Quantity,
        billedQtyTotal: "0.0000" as Quantity,
        totalBillableQty: "6.0000" as Quantity,
        godownNames: ["Main Warehouse"],
        lines: [
          {
            sourceType: "po",
            sourceId: "po-1",
            sourceNumber: "PO/26-27/0001",
            sourceDate: "2026-11-10" as IsoDate,
            purchaseOrderId: "po-1",
            purchaseOrderNumber: "PO/26-27/0001",
            purchaseOrderLineId: "pol-1",
            grnId: null,
            grnNumber: null,
            grnLineId: null,
            stockItemId: "item-1",
            itemName: "Brass Valve",
            hsnSac: "8481",
            unitSymbol: "Nos",
            godownId: "gd-1",
            godownName: "Main Warehouse",
            costCentreId: "cc-1",
            profitCentreId: "pc-1",
            allocationsJson: null,
            orderedQty: "10.0000" as Quantity,
            receivedQty: "4.0000" as Quantity,
            previouslyBilledQty: "0.0000" as Quantity,
            remainingBillableQty: "6.0000" as Quantity,
            rate: "450.00" as Money,
            gstRate: "18.00",
            discount: "0.00" as Money,
          },
          {
            sourceType: "po",
            sourceId: "po-1",
            sourceNumber: "PO/26-27/0001",
            sourceDate: "2026-11-10" as IsoDate,
            purchaseOrderId: "po-1",
            purchaseOrderNumber: "PO/26-27/0001",
            purchaseOrderLineId: "pol-2",
            grnId: null,
            grnNumber: null,
            grnLineId: null,
            stockItemId: "item-2",
            itemName: "Fully Received Gasket",
            hsnSac: "8484",
            unitSymbol: "Nos",
            godownId: null,
            godownName: null,
            costCentreId: null,
            profitCentreId: null,
            allocationsJson: null,
            orderedQty: "5.0000" as Quantity,
            receivedQty: "5.0000" as Quantity,
            previouslyBilledQty: "0.0000" as Quantity,
            remainingBillableQty: "0.0000" as Quantity,
            rate: "50.00" as Money,
            gstRate: "18.00",
            discount: "0.00" as Money,
          },
        ],
      },
    ];

    const lines = buildGrnLinesFromSources(
      sources,
      itemsById,
      "gd-fallback",
      godownNameById,
    );

    assert.equal(lines.length, 1);
    const line = lines[0]!;
    assert.equal(line.purchaseOrderId, "po-1");
    assert.equal(line.poNumber, "PO/26-27/0001");
    assert.equal(line.purchaseOrderLineId, "pol-1");
    assert.equal(line.pendingQty, "6.0000");
    assert.equal(line.receivedQty, "6.0000");
    assert.equal(line.acceptedQty, "6.0000");
    assert.equal(line.rejectedQty, "0");
    assert.equal(line.rate, "450.00");
    assert.equal(line.godownId, "gd-1");
    assert.equal(line.poGodownName, "Main Warehouse");
    assert.equal(line.costCentreId, "cc-1");
    assert.equal(line.profitCentreId, "pc-1");
    assert.equal(line.isBatchWise, true);
    assert.equal(line.trackExpiry, true);
    assert.equal(line.shelfLifeDays, 180);
  });

  it("buildGrnLinesFromPo uses fallback godown when PO line has no godown", () => {
    const po: PurchaseOrderDetail = {
      id: "po-2",
      poNumber: "PO/26-27/0002",
      poDate: "2026-11-11" as IsoDate,
      expectedDeliveryDate: null,
      supplierAccountId: "sup-1",
      supplierName: "Apex Supplies",
      supplierGstin: null,
      status: "approved",
      approvalRequired: false,
      subtotal: "500.00" as Money,
      taxTotal: "90.00" as Money,
      totalAmount: "590.00" as Money,
      orderedQtyTotal: "2.0000" as Quantity,
      receivedQtyTotal: "0.0000" as Quantity,
      billedQtyTotal: "0.0000" as Quantity,
      grnCount: 0,
      createdAt: "2026-11-11T00:00:00Z",
      placeOfSupply: "27",
      referenceNo: null,
      deliveryGodownId: null,
      deliveryGodownName: null,
      costCentreId: null,
      profitCentreId: null,
      paymentTerms: null,
      notes: null,
      approvedBy: null,
      approvedAt: null,
      cancelledBy: null,
      cancelledAt: null,
      cancelReason: null,
      lines: [
        {
          id: "pol-10",
          lineNo: 1,
          stockItemId: "item-1",
          itemName: "Brass Valve",
          hsnSac: "8481",
          unitSymbol: "Nos",
          orderedQty: "2.0000" as Quantity,
          receivedQty: "0.0000" as Quantity,
          billedQty: "0.0000" as Quantity,
          pendingReceiveQty: "2.0000" as Quantity,
          pendingBillQty: "2.0000" as Quantity,
          rate: "250.00" as Money,
          discount: "0.00" as Money,
          gstRate: "18.00",
          taxAmount: "90.00" as Money,
          lineTotal: "590.00" as Money,
          godownId: null,
          godownName: null,
          notes: null,
        },
      ],
      linkedGrns: [],
      linkedBills: [],
    };

    const lines = buildGrnLinesFromPo(
      po,
      itemsById,
      "gd-fallback",
      godownNameById,
    );
    assert.equal(lines.length, 1);
    assert.equal(lines[0]!.godownId, "gd-fallback");
    assert.equal(lines[0]!.receivedQty, "2.0000");
  });
});
