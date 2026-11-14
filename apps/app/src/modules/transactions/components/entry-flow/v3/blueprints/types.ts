/**
 * Voucher Entry Studio v3 — Blueprint Types
 * Blueprints define the data-driven presentation and behaviour of each voucher type.
 */

import type { FlowId } from "@indisoftpro/services/transactions/flows";

export type SupplyType =
  | "B2B"
  | "B2C"
  | "SEZ_WITH_PAYMENT"
  | "SEZ_WITHOUT_PAYMENT"
  | "DEEMED_EXPORT"
  | "EXPORT_WITH_PAYMENT"
  | "EXPORT_WITHOUT_PAYMENT";

export type PrintCopyLabel =
  | "Original for Recipient"
  | "Duplicate for Transporter"
  | "Triplicate for Supplier"
  | "Duplicate for Supplier"
  | "Original for Supplier"
  | "Duplicate for Records"
  | "Customer Receipt"
  | "Supplier Voucher"
  | "Cashier Copy"
  | "Bank Copy"
  | "Auditor Copy"
  | "Records"
  | "Office Copy";

export interface BlueprintColumn {
  id: string;
  label: string;
  width?: string;
  align?: "left" | "center" | "right";
  isPrimary?: boolean;
}

export interface BlueprintTotalsRow {
  id: string;
  label: string;
  isBold?: boolean;
  isExpandable?: boolean;
}

export interface VoucherBlueprint {
  flowId: FlowId;
  defaultTitle: string;
  alternativeTitles?: string[];
  partyRole: "customer" | "supplier" | "none";
  partyRequired: boolean;
  partyLabel: string;
  hasShipTo: boolean;
  hasItems: boolean;
  hasBillSettlement: boolean;
  hasJournalGrid: boolean;
  hasContraGrid: boolean;
  hasUpiQr: boolean;
  hasBankDetails: boolean;
  hasHsnSummary: boolean;
  hasTransportDetails: boolean;
  hasEInvoiceSlot: boolean;
  copyLabels: PrintCopyLabel[];
  allowedChips: Array<
    | "reference"
    | "poNumber"
    | "shippingAddress"
    | "transportDetails"
    | "discount"
    | "tds"
    | "tcs"
    | "charges"
    | "roundOff"
  >;
  columns: BlueprintColumn[];
}
