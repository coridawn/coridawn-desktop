/**
 * Single Document-Type Capabilities Contract (Invariant I20).
 *
 * Replaces ad-hoc blueprint flags and copy-pasted inspector text across voucher entry,
 * PDF/print viewmodels, BooksTab, AccountingImpactSheet, and GST validation.
 */

export type DocVoucherType =
  | "sales"
  | "purchase"
  | "receipt"
  | "payment"
  | "journal"
  | "contra"
  | "credit_note"
  | "debit_note"
  | "delivery_note"
  | "receipt_note"
  | "purchase_order"
  | "stock_journal"
  | "memorandum";

export type DocFieldKey =
  | "party"
  | "issueDate"
  | "dueDate"
  | "reference"
  | "supplierInvoiceNumber"
  | "supplierInvoiceDate"
  | "originalInvoiceNumber"
  | "originalInvoiceDate"
  | "originalInvoiceValue"
  | "reasonCode"
  | "poNumber"
  | "ewayBill"
  | "vehicleNumber"
  | "dispatchDetails"
  | "shippingAddress"
  | "placeOfSupply"
  | "reverseCharge"
  | "taxInclusive"
  | "lineItems"
  | "godown"
  | "discount"
  | "charges"
  | "tds"
  | "tcs"
  | "roundOff"
  | "billAllocations"
  | "cpcAllocations"
  | "bankDetails"
  | "upiQr"
  | "termsAndConditions"
  | "declaration";

export type DocGstDocumentKind =
  | "none"
  | "tax_invoice"
  | "bill_of_supply"
  | "credit_note"
  | "debit_note"
  | "self_invoice_rcm"
  | "delivery_challan"
  | "receipt_voucher";

export type DocEffectTemplateId =
  | "sales.party_receivable"
  | "sales.revenue_income"
  | "sales.output_gst"
  | "purchase.party_payable"
  | "purchase.expense_asset"
  | "purchase.input_gst"
  | "purchase.rcm_liability"
  | "credit_note.receivable_reduction"
  | "credit_note.revenue_reversal"
  | "credit_note.output_gst_adjustment"
  | "debit_note.payable_reduction"
  | "debit_note.purchase_return"
  | "debit_note.input_gst_reversal"
  | "receipt.cash_bank_inflow"
  | "receipt.party_or_income_credit"
  | "payment.cash_bank_outflow"
  | "payment.party_or_expense_debit"
  | "contra.cash_bank_transfer"
  | "journal.double_entry"
  | "delivery_note.dispatch_memorandum"
  | "receipt_note.grn_accrual"
  | "purchase_order.commitment_only"
  | "inventory.stock_movement"
  | "memorandum.non_posting";

export type CreditDebitNoteReasonCode =
  | "sales_return"
  | "purchase_return"
  | "post_sale_discount"
  | "consolidated_post_sale_discount"
  | "rate_difference"
  | "invoice_correction"
  | "deficiency_in_service"
  | "unlinked_legacy";

export interface OriginalInvoiceLink {
  voucherId?: string | null;
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  invoiceValue: string; // decimal string
}

export interface Sec34DeadlineEvaluation {
  treatment: "gst_adjusted" | "commercial_only";
  statutoryDeadline: string | null; // YYYY-MM-DD
  gstr9OverrideDate: string | null;
  effectiveDeadline: string | null;
  expired: boolean;
  warning: string | null;
  recipientMustReverseItc: boolean;
}

export interface DocCapabilitiesFieldConfig {
  visible: boolean;
  required: boolean;
}

export interface DocTypeCapabilities {
  voucherType: DocVoucherType;
  displayTitle: string;
  alternativeTitles: readonly string[];
  /** Controls which ledger party side the document acts on. */
  partyRole: "customer" | "supplier" | "none";
  /** Controls stock direction when inventory lines are present. */
  stockDirection: "in" | "out" | "both" | "none";
  /** Explicit per-field visibility & requirement rules. */
  fields: Record<DocFieldKey, DocCapabilitiesFieldConfig>;
  /** GST return / portal / IRP compliance capabilities. */
  gst: {
    createsGstDocument: boolean;
    documentKinds: readonly DocGstDocumentKind[];
    eInvoiceEligible: boolean;
    gstr1Section:
      | "B2B"
      | "B2CL"
      | "B2CS"
      | "EXP"
      | "CDNR"
      | "CDNUR"
      | "DOC_ISSUE_ONLY"
      | "NONE";
    originalInvoiceLinkRequired: boolean;
    enforceSec34TimeLimit: boolean;
  };
  /** Due date & settlement controls. */
  dueDate: {
    enabled: boolean;
    required: boolean;
    autoPopulateFromCreditPeriod: boolean;
  };
  /** Transport & E-Way Bill slot. */
  eWay: {
    enabled: boolean;
    autoPromptAboveThreshold: boolean;
  };
  /** Bank account & UPI payment QR block on paper/PDF. */
  bankAndUpiBlock: {
    showBankDetails: boolean;
    showUpiQr: boolean;
  };
  /** Default Terms & Conditions preset (null disables "Suggest B2B Payment Terms"). */
  defaultTerms: {
    templateId: string | null;
    defaultTermsText: string | null;
    allowSuggestTermsAction: boolean;
  };
  /** Template IDs rendered by BooksTab and AccountingImpactSheet (no hardcoded sales copy). */
  effectExplanationTemplateIds: {
    partyCard: DocEffectTemplateId;
    counterCard: DocEffectTemplateId;
    taxCard: DocEffectTemplateId | null;
    accountingStandardRef: string | null;
  };
}

export type AccountNature =
  | "asset"
  | "liability"
  | "equity"
  | "income"
  | "expense";

export interface EffectExplanationInputLine {
  accountName: string;
  nature: AccountNature;
  debit: string;
  credit: string;
  isParty?: boolean;
  isTax?: boolean;
  isStock?: boolean;
}

export interface GeneratedVoucherEffectEntry {
  accountName: string;
  nature: AccountNature;
  direction: "Dr" | "Cr";
  effect: "increases" | "decreases";
  amount: string;
  sentence: string;
}

export interface GeneratedVoucherEffectCard {
  role: "party" | "counter" | "tax" | "stock" | "other";
  templateId: DocEffectTemplateId | null;
  title: string;
  subtitle: string;
  direction: "Dr" | "Cr" | "none";
  effect: "increases" | "decreases" | "neutral";
  amount: string;
  explanation: string;
}

export interface GeneratedVoucherEffectSummary {
  voucherType: DocVoucherType;
  displayTitle: string;
  accountingStandardRef: string | null;
  headline: string;
  cards: GeneratedVoucherEffectCard[];
  lines: GeneratedVoucherEffectEntry[];
}
