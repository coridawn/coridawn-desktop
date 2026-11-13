import type { VoucherBlueprint } from "./types";

export const paymentBlueprint: VoucherBlueprint = {
  flowId: "money-out",
  defaultTitle: "PAYMENT VOUCHER",
  alternativeTitles: ["PAYMENT VOUCHER", "DISBURSEMENT VOUCHER"],
  partyRole: "supplier",
  partyRequired: true,
  partyLabel: "Paid To",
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
  copyLabels: ["Supplier Voucher", "Office Copy"],
  allowedChips: ["reference", "tds"],
  columns: [
    { id: "billNo", label: "Supplier Bill No.", width: "25%", align: "left", isPrimary: true },
    { id: "billDate", label: "Bill Date", width: "15%", align: "left" },
    { id: "dueAmount", label: "Pending (₹)", width: "20%", align: "right" },
    { id: "allocated", label: "Paid Now (₹)", width: "20%", align: "right" },
    { id: "balance", label: "Balance (₹)", width: "20%", align: "right" },
  ],
};
