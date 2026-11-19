import type { VoucherBlueprint } from "./types";

export const journalBlueprint: VoucherBlueprint = {
  flowId: "adjustment",
  defaultTitle: "JOURNAL VOUCHER",
  alternativeTitles: ["JOURNAL VOUCHER", "ADJUSTMENT NOTE"],
  partyRole: "none",
  partyRequired: false,
  partyLabel: "",
  hasShipTo: false,
  hasItems: false,
  hasBillSettlement: false,
  hasJournalGrid: true,
  hasContraGrid: false,
  hasUpiQr: false,
  hasBankDetails: false,
  hasHsnSummary: false,
  hasTransportDetails: false,
  hasEInvoiceSlot: false,
  copyLabels: ["Auditor Copy", "Office Copy"],
  allowedChips: ["reference"],
  columns: [
    {
      id: "account",
      label: "Ledger Account",
      width: "50%",
      align: "left",
      isPrimary: true,
    },
    { id: "debit", label: "Debit (₹)", width: "25%", align: "right" },
    { id: "credit", label: "Credit (₹)", width: "25%", align: "right" },
  ],
};
