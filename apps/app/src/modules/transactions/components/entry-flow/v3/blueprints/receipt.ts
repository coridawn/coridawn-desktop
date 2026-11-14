import type { VoucherBlueprint } from "./types";

export const receiptBlueprint: VoucherBlueprint = {
  flowId: "money-in",
  defaultTitle: "RECEIPT VOUCHER",
  alternativeTitles: ["RECEIPT VOUCHER", "PAYMENT RECEIPT"],
  partyRole: "customer",
  partyRequired: true,
  partyLabel: "Received From",
  hasShipTo: false,
  hasItems: false,
  hasBillSettlement: true,
  hasJournalGrid: false,
  hasContraGrid: false,
  hasUpiQr: false,
  hasBankDetails: true,
  hasHsnSummary: false,
  hasTransportDetails: false,
  hasEInvoiceSlot: false,
  copyLabels: ["Customer Receipt", "Office Copy"],
  allowedChips: ["reference", "tds"],
  columns: [
    { id: "billNo", label: "Invoice No.", width: "25%", align: "left", isPrimary: true },
    { id: "billDate", label: "Date", width: "15%", align: "left" },
    { id: "dueAmount", label: "Pending (₹)", width: "20%", align: "right" },
    { id: "allocated", label: "Settlement (₹)", width: "20%", align: "right" },
    { id: "balance", label: "Balance (₹)", width: "20%", align: "right" },
  ],
};
