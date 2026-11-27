import Decimal from "decimal.js";
import type { IsoDate } from "@indisoftpro/contracts";
import type {
  ProcurementAllocationEntry,
  PurchaseOrderDetail,
} from "@indisoftpro/services/procurement";
import {
  parseCalendarDate,
  toIsoDateLocal,
} from "@indisoftpro/ui/components/patterns/date-field";

export interface SupplierAutofillCandidate {
  id: string;
  name: string;
  gstin?: string | null;
  stateCode?: string | null;
  creditPeriodDays?: number | null;
  address?: string | null;
}

export interface ItemAutofillCandidate {
  id: string;
  name: string;
  unitSymbol?: string | null;
  hsnSac?: string | null;
  gstRate?: string | null;
  buyingPrice?: string | null;
  sellingPrice?: string | null;
  isBatchWise?: boolean;
  isSerialWise?: boolean;
  trackExpiry?: boolean;
  shelfLifeDays?: number | null;
  defaultGodownId?: string | null;
}

export interface SupplierAutofillResult {
  isInterstate: boolean;
  taxMode: "igst" | "cgst_sgst";
  paymentTerms: string | null;
  suggestedExpectedDeliveryDate: IsoDate | null;
}

/**
 * Single source of truth for supplier selection autofill:
 * - Determines IGST vs CGST+SGST from supplier state vs company state
 * - Derives payment terms & suggested due/expected date from creditPeriodDays
 */
export function autofillSupplierTerms(
  supplier: SupplierAutofillCandidate | null | undefined,
  companyStateCode: string | null | undefined,
  orderDateIso: string,
): SupplierAutofillResult {
  const supState = (supplier?.stateCode ?? "").trim();
  const compState = (companyStateCode ?? "").trim();
  const isInterstate = Boolean(supState && compState && supState !== compState);

  const creditDays =
    typeof supplier?.creditPeriodDays === "number" &&
    supplier.creditPeriodDays > 0
      ? supplier.creditPeriodDays
      : null;

  let suggestedExpectedDeliveryDate: IsoDate | null = null;
  if (creditDays && orderDateIso) {
    const base = parseCalendarDate(orderDateIso);
    if (base) {
      const target = new Date(
        base.getFullYear(),
        base.getMonth(),
        base.getDate() + Math.min(creditDays, 14),
        12,
        0,
        0,
      );
      suggestedExpectedDeliveryDate = toIsoDateLocal(target) as IsoDate;
    }
  }

  return {
    isInterstate,
    taxMode: isInterstate ? "igst" : "cgst_sgst",
    paymentTerms: creditDays ? `Net ${creditDays} days` : null,
    suggestedExpectedDeliveryDate,
  };
}

export interface ItemAutofillResult {
  stockItemId: string;
  itemName: string;
  hsnSac: string;
  unitSymbol: string;
  rate: string;
  gstRate: string;
  isBatchWise: boolean;
  isSerialWise: boolean;
  trackExpiry: boolean;
  shelfLifeDays: number | null;
  autofilledFields: string[];
}

/**
 * Single source of truth for item selection autofill across PO, GRN, and vouchers.
 * Decimal-safe; returns the list of fields populated from Item Master so UI can
 * render a subtle "from item master" indicator + reset control.
 */
export function autofillItemLine(
  item: ItemAutofillCandidate,
  context: "purchase" | "sale" | "grn",
  fallbackRate = "0.00",
): ItemAutofillResult {
  const autofilledFields: string[] = [];
  const hsnSac = (item.hsnSac ?? "").trim();
  if (hsnSac) autofilledFields.push("hsnSac");

  const unitSymbol = (item.unitSymbol ?? "").trim() || "Nos";
  if (item.unitSymbol) autofilledFields.push("unitSymbol");

  const preferredRate =
    context === "sale" ? item.sellingPrice : item.buyingPrice;
  const rate =
    preferredRate && preferredRate.trim() !== ""
      ? new Decimal(preferredRate).toFixed(2)
      : fallbackRate;
  if (preferredRate && preferredRate.trim() !== "") {
    autofilledFields.push("rate");
  }

  const gstRate =
    item.gstRate && item.gstRate.trim() !== ""
      ? new Decimal(item.gstRate).toFixed(2)
      : "0.00";
  if (item.gstRate && item.gstRate.trim() !== "") {
    autofilledFields.push("gstRate");
  }

  return {
    stockItemId: item.id,
    itemName: item.name,
    hsnSac,
    unitSymbol,
    rate,
    gstRate,
    isBatchWise: Boolean(item.isBatchWise || item.trackExpiry),
    isSerialWise: Boolean(item.isSerialWise),
    trackExpiry: Boolean(item.trackExpiry),
    shelfLifeDays: item.shelfLifeDays ?? null,
    autofilledFields,
  };
}

export interface PoTotalsSummary {
  subtotal: string;
  discountTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  taxTotal: string;
  roundOff: string;
  grandTotal: string;
}

function safeDecimal(v: string | undefined): Decimal {
  try {
    return new Decimal((v ?? "").trim() || "0");
  } catch {
    return new Decimal(0);
  }
}

/**
 * Decimal-safe PO totals calculator with CGST+SGST vs IGST split and round-off.
 */
export function computePurchaseOrderTotals(
  lines: ReadonlyArray<{
    orderedQty: string;
    rate: string;
    discount: string;
    gstRate: string;
  }>,
  isInterstate: boolean,
): PoTotalsSummary {
  let subtotal = new Decimal(0);
  let discountTotal = new Decimal(0);
  let taxTotal = new Decimal(0);

  for (const l of lines) {
    const qty = safeDecimal(l.orderedQty);
    const rate = safeDecimal(l.rate);
    const disc = safeDecimal(l.discount);
    const gstPct = safeDecimal(l.gstRate);

    const gross = qty.times(rate);
    const clampedDisc = Decimal.min(gross, Decimal.max(0, disc));
    const taxable = Decimal.max(0, gross.minus(clampedDisc));
    const gst = taxable.times(gstPct).div(100);

    subtotal = subtotal.plus(taxable);
    discountTotal = discountTotal.plus(clampedDisc);
    taxTotal = taxTotal.plus(gst);
  }

  const rawTotal = subtotal.plus(taxTotal);
  const roundedTotal = rawTotal.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  const roundOff = roundedTotal.minus(rawTotal);

  const halfTax = taxTotal.div(2);
  const cgstTotal = isInterstate ? new Decimal(0) : halfTax;
  const sgstTotal = isInterstate ? new Decimal(0) : taxTotal.minus(halfTax);
  const igstTotal = isInterstate ? taxTotal : new Decimal(0);

  return {
    subtotal: subtotal.toFixed(2),
    discountTotal: discountTotal.toFixed(2),
    cgstTotal: cgstTotal.toFixed(2),
    sgstTotal: sgstTotal.toFixed(2),
    igstTotal: igstTotal.toFixed(2),
    taxTotal: taxTotal.toFixed(2),
    roundOff: roundOff.toFixed(2),
    grandTotal: roundedTotal.toFixed(2),
  };
}

export interface PrefilledGrnLine {
  key: string;
  purchaseOrderId: string;
  poNumber: string;
  purchaseOrderLineId: string;
  stockItemId: string;
  itemName: string;
  unitSymbol: string;
  orderedQty: string;
  pendingQty: string;
  receivedQty: string;
  acceptedQty: string;
  rejectedQty: string;
  rejectionReason: string;
  rate: string;
  batchName: string;
  serialNumber: string;
  manufacturingDate: string;
  expiryDate: string;
  godownId: string;
  poGodownId: string;
  poGodownName: string;
  costCentreId: string | null;
  profitCentreId: string | null;
  allocationsJson: ProcurementAllocationEntry[] | null;
  isBatchWise: boolean;
  isSerialWise: boolean;
  trackExpiry?: boolean;
  shelfLifeDays?: number | null;
}

/**
 * Prefills GRN lines from a Purchase Order with pending quantities, PO godown provenance,
 * and item tracking flags. Never invents a fallback godown when `fallbackGodownId` is empty.
 */
export function buildGrnLinesFromPo(
  po: PurchaseOrderDetail,
  itemsById: ReadonlyMap<
    string,
    {
      isBatchWise?: boolean;
      isSerialWise?: boolean;
      trackExpiry?: boolean;
      shelfLifeDays?: number | null;
    }
  >,
  fallbackGodownId: string,
  godownNameById?: ReadonlyMap<string, string>,
): PrefilledGrnLine[] {
  return po.lines
    .filter((l) => new Decimal(l.pendingReceiveQty).gt(0))
    .map((l) => {
      const master = l.stockItemId ? itemsById.get(l.stockItemId) : undefined;
      const poGodownId = l.godownId ?? po.deliveryGodownId ?? "";
      const poGodownName =
        (poGodownId && godownNameById?.get(poGodownId)) ||
        po.deliveryGodownName ||
        "";
      return {
        key: l.id,
        purchaseOrderId: po.id,
        poNumber: po.poNumber,
        purchaseOrderLineId: l.id,
        stockItemId: l.stockItemId ?? "",
        itemName: l.itemName,
        unitSymbol: l.unitSymbol ?? "Nos",
        orderedQty: l.orderedQty,
        pendingQty: l.pendingReceiveQty,
        receivedQty: l.pendingReceiveQty,
        acceptedQty: l.pendingReceiveQty,
        rejectedQty: "0",
        rejectionReason: "",
        rate: l.rate,
        batchName: "",
        serialNumber: "",
        manufacturingDate: "",
        expiryDate: "",
        godownId: poGodownId || fallbackGodownId,
        poGodownId,
        poGodownName,
        costCentreId: l.costCentreId ?? po.costCentreId ?? null,
        profitCentreId: l.profitCentreId ?? po.profitCentreId ?? null,
        allocationsJson: l.allocationsJson ?? null,
        isBatchWise: Boolean(master?.isBatchWise || master?.trackExpiry),
        isSerialWise: Boolean(master?.isSerialWise),
        trackExpiry: Boolean(master?.trackExpiry),
        shelfLifeDays: master?.shelfLifeDays ?? null,
      };
    });
}
