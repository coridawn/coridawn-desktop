import { z } from "zod";
import type { IsoDate, Money, Quantity } from "@coridawn/contracts";

export const PO_STATUSES = [
  "draft",
  "pending_approval",
  "approved",
  "partially_received",
  "fully_received",
  "closed",
  "cancelled",
] as const;

export type PoStatus = (typeof PO_STATUSES)[number];

export const GRN_STATUSES = [
  "draft",
  "posted",
  "partially_billed",
  "fully_billed",
  "cancelled",
] as const;

export type GrnStatus = (typeof GRN_STATUSES)[number];

export const MATCH_STATUSES = [
  "matched",
  "variance_within_tolerance",
  "variance_exceeds_tolerance",
  "variance_overridden",
  "unlinked",
] as const;

export type ThreeWayMatchStatus = (typeof MATCH_STATUSES)[number];

export interface ProcurementSettings {
  poApprovalEnabled: boolean;
  poApprovalThreshold: Money;
  grnAccrualEnabled: boolean;
  threeWayMatchQtyTolerancePct: string;
  threeWayMatchRateTolerancePct: string;
}

export interface ProcurementAllocationEntry {
  costCategoryId?: string | null;
  costCentreId: string;
  costCentreName?: string | null;
  percent?: string | null;
  amount?: string | null;
  amountPaise?: number | null;
  shareBasis?: "amount" | "percent" | "equal" | "derived";
}

export interface PurchaseOrderLineInput {
  stockItemId?: string | null;
  itemName: string;
  hsnSac?: string | null;
  unitSymbol?: string | null;
  enteredQty?: string | null;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  conversionFactor?: string | null;
  baseQty?: string | null;
  ratePerEnteredUnit?: string | null;
  orderedQty: string;
  rate: string;
  discount?: string;
  discountType?: "percent" | "flat" | "per_unit" | "free_qty" | null;
  discountValue?: string | null;
  freeQty?: string | null;
  gstRate?: string;
  godownId?: string | null;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  allocationsJson?: ProcurementAllocationEntry[] | null;
  internalOrderId?: string | null;
  notes?: string | null;
}

export interface CreatePurchaseOrderInput {
  poNumber?: string | null;
  poDate: IsoDate;
  expectedDeliveryDate?: IsoDate | null;
  supplierAccountId: string;
  placeOfSupply?: string | null;
  referenceNo?: string | null;
  deliveryGodownId?: string | null;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  internalOrderId?: string | null;
  paymentTerms?: string | null;
  notes?: string | null;
  submitForApproval?: boolean;
  budgetOverrideReason?: string | null;
  lines: PurchaseOrderLineInput[];
}

export interface PurchaseOrderLineRow {
  id: string;
  lineNo: number;
  stockItemId: string | null;
  itemName: string;
  hsnSac: string | null;
  unitSymbol: string | null;
  enteredQty?: string | null;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  conversionFactor?: string | null;
  baseQty?: string | null;
  ratePerEnteredUnit?: string | null;
  orderedQty: Quantity;
  receivedQty: Quantity;
  billedQty: Quantity;
  pendingReceiveQty: Quantity;
  pendingBillQty: Quantity;
  rate: Money;
  discount: Money;
  discountType?: "percent" | "flat" | "per_unit" | "free_qty" | null;
  discountValue?: string | null;
  freeQty?: Quantity | null;
  gstRate: string;
  taxAmount: Money;
  lineTotal: Money;
  godownId: string | null;
  godownName: string | null;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  allocationsJson?: ProcurementAllocationEntry[] | null;
  notes: string | null;
}

export interface PurchaseOrderSummary {
  id: string;
  poNumber: string;
  poDate: IsoDate;
  expectedDeliveryDate: IsoDate | null;
  supplierAccountId: string;
  supplierName: string;
  supplierGstin: string | null;
  status: PoStatus;
  approvalRequired: boolean;
  subtotal: Money;
  taxTotal: Money;
  totalAmount: Money;
  orderedQtyTotal: Quantity;
  receivedQtyTotal: Quantity;
  billedQtyTotal: Quantity;
  grnCount: number;
  createdAt: string;
}

export interface PurchaseOrderDetail extends PurchaseOrderSummary {
  placeOfSupply: string | null;
  referenceNo: string | null;
  deliveryGodownId: string | null;
  deliveryGodownName: string | null;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  paymentTerms: string | null;
  notes: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  budgetWarnings?: string[];
  lines: PurchaseOrderLineRow[];
  linkedGrns: Array<{
    id: string;
    grnNumber: string;
    grnDate: IsoDate;
    status: GrnStatus;
    acceptedQtyTotal: Quantity;
    rejectedQtyTotal: Quantity;
  }>;
  linkedBills: Array<{
    voucherId: string;
    voucherNumber: string;
    date: IsoDate;
    totalAmount: Money;
  }>;
}

export interface GrnLineInput {
  purchaseOrderId?: string | null;
  purchaseOrderLineId?: string | null;
  stockItemId?: string | null;
  itemName: string;
  unitSymbol?: string | null;
  enteredQty?: string | null;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  conversionFactor?: string | null;
  baseQty?: string | null;
  ratePerEnteredUnit?: string | null;
  godownId?: string | null;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  allocationsJson?: ProcurementAllocationEntry[] | null;
  internalOrderId?: string | null;
  receivedQty: string;
  acceptedQty: string;
  rejectedQty?: string;
  rejectionReason?: string | null;
  rate?: string;
  batchName?: string | null;
  serialNumber?: string | null;
  manufacturingDate?: IsoDate | null;
  expiryDate?: IsoDate | null;
  notes?: string | null;
}

export interface CreateGrnInput {
  grnNumber?: string | null;
  grnDate: IsoDate;
  purchaseOrderId?: string | null;
  purchaseOrderIds?: string[];
  idempotencyKey?: string | null;
  supplierAccountId: string;
  godownId?: string | null;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  internalOrderId?: string | null;
  supplierChallanNo?: string | null;
  supplierChallanDate?: IsoDate | null;
  ewayBillNo?: string | null;
  vehicleNo?: string | null;
  transporterName?: string | null;
  notes?: string | null;
  saveAsDraft?: boolean;
  lines: GrnLineInput[];
}

export interface GrnLineRow {
  id: string;
  lineNo: number;
  purchaseOrderId?: string | null;
  poNumber?: string | null;
  purchaseOrderLineId: string | null;
  stockItemId: string | null;
  itemName: string;
  unitSymbol: string | null;
  enteredQty?: string | null;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  conversionFactor?: string | null;
  baseQty?: string | null;
  ratePerEnteredUnit?: string | null;
  godownId: string | null;
  godownName: string | null;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  allocationsJson?: ProcurementAllocationEntry[] | null;
  receivedQty: Quantity;
  acceptedQty: Quantity;
  rejectedQty: Quantity;
  rejectionReason: string | null;
  billedQty: Quantity;
  pendingBillQty: Quantity;
  rate: Money;
  batchName: string | null;
  serialNumber: string | null;
  manufacturingDate: IsoDate | null;
  expiryDate: IsoDate | null;
  notes: string | null;
}

export interface GrnSummary {
  id: string;
  grnNumber: string;
  grnDate: IsoDate;
  purchaseOrderId: string | null;
  poNumber: string | null;
  linkedPos?: Array<{ id: string; poNumber: string }>;
  poNumbers?: string[];
  supplierAccountId: string;
  supplierName: string;
  godownId: string | null;
  godownName: string | null;
  supplierChallanNo: string | null;
  status: GrnStatus;
  subtotal: Money;
  receivedQtyTotal: Quantity;
  acceptedQtyTotal: Quantity;
  rejectedQtyTotal: Quantity;
  billedQtyTotal: Quantity;
  createdAt: string;
}

export interface GrnDetail extends GrnSummary {
  costCentreId?: string | null;
  profitCentreId?: string | null;
  supplierChallanDate: IsoDate | null;
  ewayBillNo: string | null;
  vehicleNo: string | null;
  transporterName: string | null;
  notes: string | null;
  voucherId: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  lines: GrnLineRow[];
  linkedBills: Array<{
    voucherId: string;
    voucherNumber: string;
    date: IsoDate;
    totalAmount: Money;
  }>;
}

export interface BillableProcurementLine {
  sourceType: "po" | "grn";
  sourceId: string;
  sourceNumber: string;
  sourceDate: IsoDate;
  purchaseOrderId: string | null;
  purchaseOrderNumber: string | null;
  purchaseOrderLineId: string | null;
  grnId: string | null;
  grnNumber: string | null;
  grnLineId: string | null;
  stockItemId: string | null;
  itemName: string;
  hsnSac: string | null;
  unitSymbol: string | null;
  enteredQty?: string | null;
  enteredUnitId?: string | null;
  enteredUnitSymbol?: string | null;
  conversionFactor?: string | null;
  baseQty?: string | null;
  ratePerEnteredUnit?: string | null;
  godownId: string | null;
  godownName?: string | null;
  batchName?: string | null;
  manufacturingDate?: IsoDate | null;
  expiryDate?: IsoDate | null;
  costCentreId?: string | null;
  profitCentreId?: string | null;
  allocationsJson?: ProcurementAllocationEntry[] | null;
  internalOrderId?: string | null;
  itemType?: "stock" | "service" | "non-stock" | null;
  expenseAccountId?: string | null;
  ccApplicability?: string | null;
  orderedQty: Quantity;
  receivedQty: Quantity;
  previouslyBilledQty: Quantity;
  remainingBillableQty: Quantity;
  rate: Money;
  gstRate: string;
  discount: Money;
}

export interface BillableProcurementSource {
  sourceType: "po" | "grn";
  id: string;
  number: string;
  date: IsoDate;
  updatedAt?: string;
  status: string;
  supplierAccountId: string;
  supplierName: string;
  purchaseOrderId: string | null;
  poNumber: string | null;
  linkedPos?: Array<{ id: string; poNumber: string }>;
  poNumbers?: string[];
  orderedQtyTotal: Quantity;
  receivedQtyTotal: Quantity;
  billedQtyTotal: Quantity;
  totalBillableQty: Quantity;
  godownNames: string[];
  lines: BillableProcurementLine[];
}

export interface ThreeWayMatchLineInput {
  stockItemId?: string | null;
  itemName: string;
  billedQty: string;
  billedRate: string;
  purchaseOrderLineId?: string | null;
  grnLineId?: string | null;
}

export interface ThreeWayMatchLineEvaluation {
  itemName: string;
  stockItemId: string | null;
  purchaseOrderLineId: string | null;
  grnLineId: string | null;
  orderedQty: Quantity;
  receivedQty: Quantity;
  previouslyBilledQty: Quantity;
  currentBilledQty: Quantity;
  totalBilledQtyAfter: Quantity;
  poRate: Money;
  billedRate: Money;
  qtyVariance: Quantity;
  rateVariance: Money;
  status: ThreeWayMatchStatus;
  reasons: string[];
}

export interface ThreeWayMatchEvaluation {
  overallStatus: ThreeWayMatchStatus;
  requiresOverride: boolean;
  qtyTolerancePct: string;
  rateTolerancePct: string;
  lines: ThreeWayMatchLineEvaluation[];
}

export const procurementSettingsSchema = z.object({
  poApprovalEnabled: z.boolean().optional(),
  poApprovalThreshold: z
    .string()
    .regex(/^\d{1,15}(\.\d{1,2})?$/)
    .optional(),
  grnAccrualEnabled: z.boolean().optional(),
  threeWayMatchQtyTolerancePct: z
    .string()
    .regex(/^\d{1,3}(\.\d{1,2})?$/)
    .optional(),
  threeWayMatchRateTolerancePct: z
    .string()
    .regex(/^\d{1,3}(\.\d{1,2})?$/)
    .optional(),
});

export interface PurchaseBillProcurementLink {
  purchaseOrderId?: string | null;
  grnIds?: string[];
  overrideReason?: string | null;
  lines: Array<{
    itemKey?: string;
    stockItemId?: string | null;
    itemName?: string;
    purchaseOrderLineId?: string | null;
    grnLineId?: string | null;
    billedQty: string;
    billedRate: string;
  }>;
}
