/**
 * Plain-language microcopy dictionary for Indisoftpro Invoice & Voucher Studio.
 * Enforces Indian business terminology (INR, Lakhs/Crores, GST, MSME)
 * and accessible accounting translations.
 */
import type { EntryFlow } from "@indisoftpro/services/transactions/flows";

export interface FlowCopyConfig {
  defaultTitle: string;
  partyLabel: string;
  partyPlaceholder: string;
  amountLabel: string;
  dateLabel: string;
  dueLabel: string;
  booksSummaryParty: string;
}

export const FLOW_TITLES: Record<EntryFlow["id"], FlowCopyConfig> = {
  sale: {
    defaultTitle: "Tax Invoice",
    partyLabel: "Billed To (Customer)",
    partyPlaceholder: "Add or choose a client",
    amountLabel: "Amount Due",
    dateLabel: "Date of Issue",
    dueLabel: "Due Date",
    booksSummaryParty: "Customer owes you",
  },
  purchase: {
    defaultTitle: "Purchase Bill",
    partyLabel: "Vendor / Supplier",
    partyPlaceholder: "Add or choose a supplier",
    amountLabel: "Amount Payable",
    dateLabel: "Bill Date",
    dueLabel: "Payment Due Date",
    booksSummaryParty: "You owe vendor",
  },
  "sale-return": {
    defaultTitle: "Credit Note",
    partyLabel: "Customer",
    partyPlaceholder: "Choose customer",
    amountLabel: "Credit Amount",
    dateLabel: "Note Date",
    dueLabel: "Adjust Against",
    booksSummaryParty: "Credit balance to customer",
  },
  "purchase-return": {
    defaultTitle: "Debit Note",
    partyLabel: "Supplier",
    partyPlaceholder: "Choose supplier",
    amountLabel: "Debit Amount",
    dateLabel: "Note Date",
    dueLabel: "Adjust Against",
    booksSummaryParty: "Debit balance against supplier",
  },
  "money-in": {
    defaultTitle: "Payment Receipt",
    partyLabel: "Received From",
    partyPlaceholder: "Choose client or source",
    amountLabel: "Amount Received",
    dateLabel: "Receipt Date",
    dueLabel: "Deposit Account",
    booksSummaryParty: "Bank balance increases",
  },
  "money-out": {
    defaultTitle: "Payment Voucher",
    partyLabel: "Paid To",
    partyPlaceholder: "Choose recipient",
    amountLabel: "Amount Paid",
    dateLabel: "Payment Date",
    dueLabel: "Source Account",
    booksSummaryParty: "Bank balance decreases",
  },
  transfer: {
    defaultTitle: "Bank / Cash Transfer",
    partyLabel: "Contra Accounts",
    partyPlaceholder: "From / To Accounts",
    amountLabel: "Transfer Amount",
    dateLabel: "Transfer Date",
    dueLabel: "Destination Account",
    booksSummaryParty: "Internal cash transfer between accounts",
  },
  adjustment: {
    defaultTitle: "Journal Voucher",
    partyLabel: "Journal Ledger",
    partyPlaceholder: "Select debit/credit accounts",
    amountLabel: "Journal Value",
    dateLabel: "Voucher Date",
    dueLabel: "Reference",
    booksSummaryParty: "Direct debit and credit ledger adjustments",
  },
};

export const STUDIO_TOOLTIPS = {
  hsn: "Harmonised System of Nomenclature (4 or 6-digit statutory code for GST)",
  sac: "Services Accounting Code for service GST compliance",
  lut: "Letter of Undertaking for zero-rated export supplies without GST payment",
  taxInclusive:
    "Back-calculates GST from line totals rather than adding it on top",
  msme: "MSMED Act Section 15 mandates payment within 45 days for registered micro & small enterprises",
} as const;

export function getFlowCopy(flowId: EntryFlow["id"]): FlowCopyConfig {
  return FLOW_TITLES[flowId] || FLOW_TITLES.sale;
}
