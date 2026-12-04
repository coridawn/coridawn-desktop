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
  | "originalInvoiceNumber"
  | "originalInvoiceDate"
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
  | "payment.cash_bank_outflow"
  | "contra.cash_bank_transfer"
  | "journal.double_entry"
  | "inventory.stock_movement";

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
    gstr1Section: "B2B" | "B2CL" | "B2CS" | "EXP" | "CDNR" | "CDNUR" | "DOC_ISSUE_ONLY" | "NONE";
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
    allowSuggestTermsAction: boolean;
  };
  /** Template IDs rendered by BooksTab and AccountingImpactSheet (no hardcoded sales copy). */
  effectExplanationTemplateIds: {
    partyCard: DocEffectTemplateId;
    counterCard: DocEffectTemplateId;
    taxCard: DocEffectTemplateId | null;
    accountingStandardRef: string;
  };
}
