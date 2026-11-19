/**
 * Voucher Entry Studio v3 — Copy & Plain Language Dictionary
 * Translates double-entry jargon into intuitive business concepts.
 */

export interface FlowCopyDefinition {
  partyLabel: string;
  partyPickerPlaceholder: string;
  partyTooltip: string;
  placeOfSupplyLabel: string;
  placeOfSupplyTooltip: string;
  referenceLabel: string;
  referenceTooltip: string;
  notesLabel: string;
  notesTooltip: string;
  termsLabel: string;
  termsTooltip: string;
  accountingImpactLabel: string;
  accountingImpactTooltip: string;
  addLineActionLabel: string;
}

export const DEFAULT_FLOW_COPY: Record<string, FlowCopyDefinition> = {
  sale: {
    partyLabel: "Customer",
    partyPickerPlaceholder: "Choose or type customer name...",
    partyTooltip: "Who did you sell to? They owe you this total until payment.",
    placeOfSupplyLabel: "Where you're selling to",
    placeOfSupplyTooltip:
      "Place of Supply determines whether CGST+SGST (intra-state) or IGST (inter-state) applies.",
    referenceLabel: "Reference / PO",
    referenceTooltip:
      "Customer Purchase Order (PO) or internal sales quote reference.",
    notesLabel: "Notes",
    notesTooltip:
      "Shown on customer invoice: bank instructions, delivery terms, or thank-you message.",
    termsLabel: "Terms & Conditions",
    termsTooltip:
      "Payment timeframe, late interest terms, and statutory MSME declarations.",
    accountingImpactLabel: "How this affects your books",
    accountingImpactTooltip:
      "Debits customer balance (receivable) and credits revenue and tax liability ledgers.",
    addLineActionLabel: "Add a line",
  },
  purchase: {
    partyLabel: "Supplier",
    partyPickerPlaceholder: "Choose or type supplier name...",
    partyTooltip:
      "Who did you buy from? You owe them this total until payment.",
    placeOfSupplyLabel: "Supplier location & dispatch",
    placeOfSupplyTooltip:
      "Determines input tax credit (ITC) eligibility and reverse charge rules.",
    referenceLabel: "Supplier Bill No.",
    referenceTooltip: "Original invoice number printed on the supplier's bill.",
    notesLabel: "Private Notes",
    notesTooltip:
      "Internal procurement notes, goods receipt numbers, or inspection notes.",
    termsLabel: "Payment Terms",
    termsTooltip: "Supplier credit terms agreed upon purchase.",
    accountingImpactLabel: "How this affects your books",
    accountingImpactTooltip:
      "Credits supplier balance (payable) and debits purchase expense and tax credit ledgers.",
    addLineActionLabel: "Add an item or service",
  },
  "money-in": {
    partyLabel: "Received from",
    partyPickerPlaceholder: "Select customer who paid...",
    partyTooltip: "Customer who paid into your cash or bank account.",
    placeOfSupplyLabel: "Payment mode & destination",
    placeOfSupplyTooltip: "Cash or Bank account receiving the deposit.",
    referenceLabel: "UTR / Cheque No.",
    referenceTooltip: "Bank transaction reference, UTR, or cheque number.",
    notesLabel: "Receipt Notes",
    notesTooltip: "Payment reference or remarks for customer.",
    termsLabel: "Receipt acknowledgment",
    termsTooltip: "Official receipt acknowledgment terms.",
    accountingImpactLabel: "How this affects your books",
    accountingImpactTooltip:
      "Debits cash/bank and credits customer receivable (settling open bills).",
    addLineActionLabel: "Add bill allocation",
  },
  "money-out": {
    partyLabel: "Paid to",
    partyPickerPlaceholder: "Select supplier being paid...",
    partyTooltip: "Supplier or vendor receiving payment.",
    placeOfSupplyLabel: "Paid from account",
    placeOfSupplyTooltip: "Bank or cash ledger used for the disbursement.",
    referenceLabel: "Cheque / UTR Ref",
    referenceTooltip: "Banking payout reference or cheque number.",
    notesLabel: "Payment Remarks",
    notesTooltip: "Internal payout voucher remarks.",
    termsLabel: "Payment clauses",
    termsTooltip: "TDS deduction and remittance clauses.",
    accountingImpactLabel: "How this affects your books",
    accountingImpactTooltip:
      "Debits supplier payable (closing their bill) and credits cash/bank.",
    addLineActionLabel: "Add bill allocation",
  },
  adjustment: {
    partyLabel: "Ledger",
    partyPickerPlaceholder: "Select account...",
    partyTooltip: "General ledger account to debit or credit.",
    placeOfSupplyLabel: "Voucher category",
    placeOfSupplyTooltip: "Classification of journal adjustment.",
    referenceLabel: "Adjustment Ref",
    referenceTooltip:
      "Audit voucher, board resolution, or working paper reference.",
    notesLabel: "Narration",
    notesTooltip:
      "Detailed statutory narration explaining the double-entry adjustment.",
    termsLabel: "Audit trail",
    termsTooltip: "Prepared by, checked by, and approved by references.",
    accountingImpactLabel: "Balanced journal entry",
    accountingImpactTooltip:
      "Direct double-entry ledger impact. Debits must equal credits to post.",
    addLineActionLabel: "Add debit/credit line",
  },
  transfer: {
    partyLabel: "Transfer direction",
    partyPickerPlaceholder: "From and To accounts...",
    partyTooltip: "Internal movement between your own bank and cash accounts.",
    placeOfSupplyLabel: "Transfer mode",
    placeOfSupplyTooltip:
      "ATM withdrawal, cash deposit, or inter-bank NEFT/RTGS.",
    referenceLabel: "Bank deposit slip / Ref",
    referenceTooltip: "Deposit slip number or bank transfer reference.",
    notesLabel: "Transfer Purpose",
    notesTooltip: "Internal purpose for cash/bank transfer.",
    termsLabel: "Transfer acknowledgment",
    termsTooltip: "Cashier or bank verification signature note.",
    accountingImpactLabel: "How this affects your books",
    accountingImpactTooltip:
      "Debits receiving account and credits source account. No income or expense touched.",
    addLineActionLabel: "Add transfer line",
  },
  "sale-return": {
    partyLabel: "Customer returning goods",
    partyPickerPlaceholder: "Select customer...",
    partyTooltip: "Customer returning goods or receiving post-sale discount.",
    placeOfSupplyLabel: "Original supply state",
    placeOfSupplyTooltip: "State of original supply to reverse output GST.",
    referenceLabel: "Original Invoice No.",
    referenceTooltip: "Number and date of original tax invoice being credited.",
    notesLabel: "Reason for Return",
    notesTooltip:
      "Deficiency in goods/service, damaged shipment, or post-sale discount.",
    termsLabel: "Credit note terms",
    termsTooltip: "Adjustment against next invoice or refund policy.",
    accountingImpactLabel: "How this affects your books",
    accountingImpactTooltip:
      "Credits customer balance (reducing receivable) and debits sales return / output GST.",
    addLineActionLabel: "Add returned item",
  },
  "purchase-return": {
    partyLabel: "Supplier returned to",
    partyPickerPlaceholder: "Select supplier...",
    partyTooltip: "Supplier receiving returned goods or issuing debit note.",
    placeOfSupplyLabel: "Original supply state",
    placeOfSupplyTooltip:
      "State of original purchase to reverse input tax credit.",
    referenceLabel: "Original Bill No.",
    referenceTooltip: "Supplier's original invoice number being debited.",
    notesLabel: "Reason for Debit Note",
    notesTooltip: "Rejected goods, defective batch, or price correction.",
    termsLabel: "Debit note terms",
    termsTooltip: "Recovery against pending supplier payables.",
    accountingImpactLabel: "How this affects your books",
    accountingImpactTooltip:
      "Debits supplier balance (reducing debt) and credits purchase return / input GST.",
    addLineActionLabel: "Add returned item",
  },
};

export function getFlowCopy(flowId: string): FlowCopyDefinition {
  return DEFAULT_FLOW_COPY[flowId] ?? DEFAULT_FLOW_COPY["sale"]!;
}
