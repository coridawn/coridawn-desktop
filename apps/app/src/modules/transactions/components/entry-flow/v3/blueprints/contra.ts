import type { VoucherBlueprint } from "./types";

export const contraBlueprint: VoucherBlueprint = {
  flowId: "transfer",
  defaultTitle: "CONTRA VOUCHER",
  alternativeTitles: ["CONTRA VOUCHER", "BANK TRANSFER SLIP"],
  partyRole: "none",
  partyRequired: false,
  partyLabel: "",
  hasShipTo: false,
  hasItems: false,
  hasBillSettlement: false,
  hasJournalGrid: false,
  hasContraGrid: true,
  hasUpiQr: false,
  hasBankDetails: true,
  hasHsnSummary: false,
  hasTransportDetails: false,
  hasEInvoiceSlot: false,
  copyLabels: ["Cashier Copy", "Bank Copy", "Records"],
  allowedChips: ["reference"],
  columns: [],
};
