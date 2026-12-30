import Decimal from "decimal.js";
import type {
  CreditDebitNoteReasonCode,
  DocFieldKey,
  DocTypeCapabilities,
  DocVoucherType,
  OriginalInvoiceLink,
  Sec34DeadlineEvaluation,
} from "./types";

export const ALL_DOC_VOUCHER_TYPES: readonly DocVoucherType[] = [
  "sales",
  "purchase",
  "receipt",
  "payment",
  "journal",
  "contra",
  "credit_note",
  "debit_note",
  "delivery_note",
  "receipt_note",
  "purchase_order",
  "stock_journal",
  "memorandum",
] as const;

export const CONSOLIDATED_POST_SALE_DISCOUNT_EFFECTIVE_DATE = "2026-11-01";

export const CREDIT_DEBIT_NOTE_REASON_CODES: ReadonlyArray<{
  code: CreditDebitNoteReasonCode;
  label: string;
  allowsUnlinkedOriginalInvoice: boolean;
  effectiveFrom?: string;
  recipientMustReverseItc?: boolean;
}> = [
  {
    code: "sales_return",
    label: "Goods returned by customer / deficiency in supply",
    allowsUnlinkedOriginalInvoice: false,
  },
  {
    code: "purchase_return",
    label: "Goods returned to supplier",
    allowsUnlinkedOriginalInvoice: false,
  },
  {
    code: "post_sale_discount",
    label: "Post-sale agreement discount (CGST Sec. 15(3)(b))",
    allowsUnlinkedOriginalInvoice: false,
    recipientMustReverseItc: true,
  },
  {
    code: "consolidated_post_sale_discount",
    label:
      "Consolidated post-sale discount (Sec. 15(3)(b) — recipient must reverse ITC)",
    allowsUnlinkedOriginalInvoice: true,
    effectiveFrom: CONSOLIDATED_POST_SALE_DISCOUNT_EFFECTIVE_DATE,
    recipientMustReverseItc: true,
  },
  {
    code: "rate_difference",
    label: "Rate / price difference on original invoice",
    allowsUnlinkedOriginalInvoice: false,
  },
  {
    code: "invoice_correction",
    label: "Tax / taxable value revision on invoice",
    allowsUnlinkedOriginalInvoice: false,
  },
  {
    code: "deficiency_in_service",
    label: "Deficiency in service supplied",
    allowsUnlinkedOriginalInvoice: false,
  },
  {
    code: "unlinked_legacy",
    label: "Unlinked pre-cutover / legacy balance adjustment",
    allowsUnlinkedOriginalInvoice: true,
  },
] as const;

function makeFields(
  overrides: Partial<
    Record<DocFieldKey, { visible: boolean; required: boolean }>
  >,
): Record<DocFieldKey, { visible: boolean; required: boolean }> {
  return {
    party: { visible: false, required: false },
    issueDate: { visible: true, required: true },
    dueDate: { visible: false, required: false },
    reference: { visible: false, required: false },
    supplierInvoiceNumber: { visible: false, required: false },
    supplierInvoiceDate: { visible: false, required: false },
    originalInvoiceNumber: { visible: false, required: false },
    originalInvoiceDate: { visible: false, required: false },
    originalInvoiceValue: { visible: false, required: false },
    reasonCode: { visible: false, required: false },
    poNumber: { visible: false, required: false },
    ewayBill: { visible: false, required: false },
    vehicleNumber: { visible: false, required: false },
    dispatchDetails: { visible: false, required: false },
    shippingAddress: { visible: false, required: false },
    placeOfSupply: { visible: false, required: false },
    reverseCharge: { visible: false, required: false },
    taxInclusive: { visible: false, required: false },
    lineItems: { visible: false, required: false },
    godown: { visible: false, required: false },
    discount: { visible: false, required: false },
    charges: { visible: false, required: false },
    tds: { visible: false, required: false },
    tcs: { visible: false, required: false },
    roundOff: { visible: false, required: false },
    billAllocations: { visible: false, required: false },
    cpcAllocations: { visible: false, required: false },
    bankDetails: { visible: false, required: false },
    upiQr: { visible: false, required: false },
    termsAndConditions: { visible: false, required: false },
    declaration: { visible: false, required: false },
    ...overrides,
  };
}

export const DOC_TYPE_CAPABILITIES_REGISTRY: Record<
  DocVoucherType,
  DocTypeCapabilities
> = {
  sales: {
    voucherType: "sales",
    displayTitle: "TAX INVOICE",
    alternativeTitles: ["TAX INVOICE", "BILL OF SUPPLY", "RETAIL INVOICE"],
    partyRole: "customer",
    stockDirection: "out",
    fields: makeFields({
      party: { visible: true, required: true },
      dueDate: { visible: true, required: false },
      reference: { visible: true, required: false },
      poNumber: { visible: true, required: false },
      ewayBill: { visible: true, required: false },
      vehicleNumber: { visible: true, required: false },
      dispatchDetails: { visible: true, required: false },
      shippingAddress: { visible: true, required: false },
      placeOfSupply: { visible: true, required: true },
      reverseCharge: { visible: true, required: false },
      taxInclusive: { visible: true, required: false },
      lineItems: { visible: true, required: true },
      godown: { visible: true, required: false },
      discount: { visible: true, required: false },
      charges: { visible: true, required: false },
      tds: { visible: false, required: false },
      tcs: { visible: true, required: false },
      roundOff: { visible: true, required: false },
      billAllocations: { visible: true, required: false },
      cpcAllocations: { visible: true, required: false },
      bankDetails: { visible: true, required: false },
      upiQr: { visible: true, required: false },
      termsAndConditions: { visible: true, required: false },
      declaration: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: true,
      documentKinds: ["tax_invoice", "bill_of_supply"],
      eInvoiceEligible: true,
      gstr1Section: "B2B",
      originalInvoiceLinkRequired: false,
      enforceSec34TimeLimit: false,
    },
    dueDate: {
      enabled: true,
      required: false,
      autoPopulateFromCreditPeriod: true,
    },
    eWay: { enabled: true, autoPromptAboveThreshold: true },
    bankAndUpiBlock: { showBankDetails: true, showUpiQr: true },
    defaultTerms: {
      templateId: "b2b_sales_standard",
      defaultTermsText: "Payment is due within the agreed credit period.",
      allowSuggestTermsAction: true,
    },
    effectExplanationTemplateIds: {
      partyCard: "sales.party_receivable",
      counterCard: "sales.revenue_income",
      taxCard: "sales.output_gst",
      accountingStandardRef: "AS 9 / Ind AS 115",
    },
  },

  purchase: {
    voucherType: "purchase",
    displayTitle: "PURCHASE VOUCHER",
    alternativeTitles: [
      "PURCHASE BILL",
      "SUPPLIER INVOICE",
      "SELF-INVOICE (RCM)",
    ],
    partyRole: "supplier",
    stockDirection: "in",
    fields: makeFields({
      party: { visible: true, required: true },
      dueDate: { visible: true, required: false },
      reference: { visible: true, required: true },
      supplierInvoiceNumber: { visible: true, required: true },
      supplierInvoiceDate: { visible: true, required: true },
      poNumber: { visible: true, required: false },
      ewayBill: { visible: true, required: false },
      vehicleNumber: { visible: true, required: false },
      placeOfSupply: { visible: true, required: true },
      reverseCharge: { visible: true, required: false },
      taxInclusive: { visible: true, required: false },
      lineItems: { visible: true, required: true },
      godown: { visible: true, required: false },
      discount: { visible: true, required: false },
      charges: { visible: true, required: false },
      tds: { visible: true, required: false },
      tcs: { visible: true, required: false },
      roundOff: { visible: true, required: false },
      billAllocations: { visible: true, required: false },
      cpcAllocations: { visible: true, required: false },
      bankDetails: { visible: false, required: false },
      upiQr: { visible: false, required: false },
      termsAndConditions: { visible: false, required: false },
      declaration: { visible: false, required: false },
    }),
    gst: {
      createsGstDocument: true,
      documentKinds: ["tax_invoice", "self_invoice_rcm"],
      eInvoiceEligible: false,
      gstr1Section: "NONE",
      originalInvoiceLinkRequired: false,
      enforceSec34TimeLimit: false,
    },
    dueDate: {
      enabled: true,
      required: false,
      autoPopulateFromCreditPeriod: true,
    },
    eWay: { enabled: true, autoPromptAboveThreshold: false },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: null,
      defaultTermsText: null,
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "purchase.party_payable",
      counterCard: "purchase.expense_asset",
      taxCard: "purchase.input_gst",
      accountingStandardRef: "AS 2 / Ind AS 2 · CGST Sec. 16",
    },
  },

  receipt: {
    voucherType: "receipt",
    displayTitle: "RECEIPT VOUCHER",
    alternativeTitles: ["RECEIPT", "ADVANCE RECEIPT VOUCHER"],
    partyRole: "customer",
    stockDirection: "none",
    fields: makeFields({
      party: { visible: true, required: true },
      reference: { visible: true, required: false },
      billAllocations: { visible: true, required: true },
      cpcAllocations: { visible: true, required: false },
      declaration: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: false,
      documentKinds: ["receipt_voucher"],
      eInvoiceEligible: false,
      gstr1Section: "NONE",
      originalInvoiceLinkRequired: false,
      enforceSec34TimeLimit: false,
    },
    dueDate: {
      enabled: false,
      required: false,
      autoPopulateFromCreditPeriod: false,
    },
    eWay: { enabled: false, autoPromptAboveThreshold: false },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: null,
      defaultTermsText: null,
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "receipt.cash_bank_inflow",
      counterCard: "receipt.party_or_income_credit",
      taxCard: null,
      accountingStandardRef: null,
    },
  },

  payment: {
    voucherType: "payment",
    displayTitle: "PAYMENT VOUCHER",
    alternativeTitles: ["PAYMENT", "PAYMENT ADVICE"],
    partyRole: "supplier",
    stockDirection: "none",
    fields: makeFields({
      party: { visible: true, required: true },
      reference: { visible: true, required: false },
      tds: { visible: true, required: false },
      billAllocations: { visible: true, required: true },
      cpcAllocations: { visible: true, required: false },
      declaration: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: false,
      documentKinds: ["none"],
      eInvoiceEligible: false,
      gstr1Section: "NONE",
      originalInvoiceLinkRequired: false,
      enforceSec34TimeLimit: false,
    },
    dueDate: {
      enabled: false,
      required: false,
      autoPopulateFromCreditPeriod: false,
    },
    eWay: { enabled: false, autoPromptAboveThreshold: false },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: null,
      defaultTermsText: null,
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "payment.cash_bank_outflow",
      counterCard: "payment.party_or_expense_debit",
      taxCard: null,
      accountingStandardRef: null,
    },
  },

  journal: {
    voucherType: "journal",
    displayTitle: "JOURNAL VOUCHER",
    alternativeTitles: ["JOURNAL", "ADJUSTMENT ENTRY"],
    partyRole: "none",
    stockDirection: "none",
    fields: makeFields({
      reference: { visible: true, required: false },
      tds: { visible: true, required: false },
      billAllocations: { visible: true, required: false },
      cpcAllocations: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: false,
      documentKinds: ["none"],
      eInvoiceEligible: false,
      gstr1Section: "NONE",
      originalInvoiceLinkRequired: false,
      enforceSec34TimeLimit: false,
    },
    dueDate: {
      enabled: false,
      required: false,
      autoPopulateFromCreditPeriod: false,
    },
    eWay: { enabled: false, autoPromptAboveThreshold: false },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: null,
      defaultTermsText: null,
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "journal.double_entry",
      counterCard: "journal.double_entry",
      taxCard: null,
      accountingStandardRef: "AS 1 (Accrual & Matching)",
    },
  },

  contra: {
    voucherType: "contra",
    displayTitle: "CONTRA VOUCHER",
    alternativeTitles: ["CONTRA", "FUND TRANSFER"],
    partyRole: "none",
    stockDirection: "none",
    fields: makeFields({
      reference: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: false,
      documentKinds: ["none"],
      eInvoiceEligible: false,
      gstr1Section: "NONE",
      originalInvoiceLinkRequired: false,
      enforceSec34TimeLimit: false,
    },
    dueDate: {
      enabled: false,
      required: false,
      autoPopulateFromCreditPeriod: false,
    },
    eWay: { enabled: false, autoPromptAboveThreshold: false },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: null,
      defaultTermsText: null,
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "contra.cash_bank_transfer",
      counterCard: "contra.cash_bank_transfer",
      taxCard: null,
      accountingStandardRef: null,
    },
  },

  credit_note: {
    voucherType: "credit_note",
    displayTitle: "CREDIT NOTE",
    alternativeTitles: ["CREDIT NOTE", "SALES RETURN"],
    partyRole: "customer",
    stockDirection: "in",
    fields: makeFields({
      party: { visible: true, required: true },
      dueDate: { visible: false, required: false },
      reference: { visible: true, required: false },
      originalInvoiceNumber: { visible: true, required: true },
      originalInvoiceDate: { visible: true, required: true },
      originalInvoiceValue: { visible: true, required: true },
      reasonCode: { visible: true, required: true },
      shippingAddress: { visible: true, required: false },
      placeOfSupply: { visible: true, required: true },
      reverseCharge: { visible: true, required: false },
      taxInclusive: { visible: true, required: false },
      lineItems: { visible: true, required: true },
      godown: { visible: true, required: false },
      discount: { visible: true, required: false },
      charges: { visible: true, required: false },
      tcs: { visible: true, required: false },
      roundOff: { visible: true, required: false },
      billAllocations: { visible: true, required: false },
      cpcAllocations: { visible: true, required: false },
      bankDetails: { visible: false, required: false },
      upiQr: { visible: false, required: false },
      termsAndConditions: { visible: false, required: false },
      declaration: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: true,
      documentKinds: ["credit_note"],
      eInvoiceEligible: true,
      gstr1Section: "CDNR",
      originalInvoiceLinkRequired: true,
      enforceSec34TimeLimit: true,
    },
    dueDate: {
      enabled: false,
      required: false,
      autoPopulateFromCreditPeriod: false,
    },
    eWay: { enabled: false, autoPromptAboveThreshold: false },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: null,
      defaultTermsText: null,
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "credit_note.receivable_reduction",
      counterCard: "credit_note.revenue_reversal",
      taxCard: "credit_note.output_gst_adjustment",
      accountingStandardRef: "AS 9 / Ind AS 115 · CGST Sec. 34",
    },
  },

  debit_note: {
    voucherType: "debit_note",
    displayTitle: "DEBIT NOTE",
    alternativeTitles: ["DEBIT NOTE", "PURCHASE RETURN"],
    partyRole: "supplier",
    stockDirection: "out",
    fields: makeFields({
      party: { visible: true, required: true },
      dueDate: { visible: false, required: false },
      reference: { visible: true, required: false },
      originalInvoiceNumber: { visible: true, required: true },
      originalInvoiceDate: { visible: true, required: true },
      originalInvoiceValue: { visible: true, required: true },
      reasonCode: { visible: true, required: true },
      placeOfSupply: { visible: true, required: true },
      reverseCharge: { visible: true, required: false },
      taxInclusive: { visible: true, required: false },
      lineItems: { visible: true, required: true },
      godown: { visible: true, required: false },
      discount: { visible: true, required: false },
      charges: { visible: true, required: false },
      roundOff: { visible: true, required: false },
      billAllocations: { visible: true, required: false },
      cpcAllocations: { visible: true, required: false },
      bankDetails: { visible: false, required: false },
      upiQr: { visible: false, required: false },
      termsAndConditions: { visible: false, required: false },
      declaration: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: true,
      documentKinds: ["debit_note"],
      eInvoiceEligible: true,
      gstr1Section: "CDNR",
      originalInvoiceLinkRequired: true,
      enforceSec34TimeLimit: false, // DEC-06: debit notes have no Sec. 34(2) Nov 30 deadline
    },
    dueDate: {
      enabled: false,
      required: false,
      autoPopulateFromCreditPeriod: false,
    },
    eWay: { enabled: false, autoPromptAboveThreshold: false },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: null,
      defaultTermsText: null,
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "debit_note.payable_reduction",
      counterCard: "debit_note.purchase_return",
      taxCard: "debit_note.input_gst_reversal",
      accountingStandardRef: "AS 2 / Ind AS 2 · CGST Sec. 34",
    },
  },

  delivery_note: {
    voucherType: "delivery_note",
    displayTitle: "DELIVERY CHALLAN",
    alternativeTitles: ["DELIVERY NOTE", "DISPATCH CHALLAN"],
    partyRole: "customer",
    stockDirection: "out",
    fields: makeFields({
      party: { visible: true, required: true },
      reference: { visible: true, required: false },
      poNumber: { visible: true, required: false },
      ewayBill: { visible: true, required: false },
      vehicleNumber: { visible: true, required: false },
      dispatchDetails: { visible: true, required: true },
      shippingAddress: { visible: true, required: false },
      placeOfSupply: { visible: true, required: false },
      lineItems: { visible: true, required: true },
      godown: { visible: true, required: false },
      declaration: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: false,
      documentKinds: ["delivery_challan"],
      eInvoiceEligible: false,
      gstr1Section: "DOC_ISSUE_ONLY",
      originalInvoiceLinkRequired: false,
      enforceSec34TimeLimit: false,
    },
    dueDate: {
      enabled: false,
      required: false,
      autoPopulateFromCreditPeriod: false,
    },
    eWay: { enabled: true, autoPromptAboveThreshold: true },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: null,
      defaultTermsText: null,
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "delivery_note.dispatch_memorandum",
      counterCard: "inventory.stock_movement",
      taxCard: null,
      accountingStandardRef: "CGST Rule 55 (Delivery Challan)",
    },
  },

  receipt_note: {
    voucherType: "receipt_note",
    displayTitle: "GOODS RECEIPT NOTE",
    alternativeTitles: ["GRN", "RECEIPT NOTE"],
    partyRole: "supplier",
    stockDirection: "in",
    fields: makeFields({
      party: { visible: true, required: true },
      reference: { visible: true, required: true },
      poNumber: { visible: true, required: false },
      ewayBill: { visible: true, required: false },
      vehicleNumber: { visible: true, required: false },
      dispatchDetails: { visible: true, required: false },
      lineItems: { visible: true, required: true },
      godown: { visible: true, required: false },
      cpcAllocations: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: false,
      documentKinds: ["none"],
      eInvoiceEligible: false,
      gstr1Section: "NONE",
      originalInvoiceLinkRequired: false,
      enforceSec34TimeLimit: false,
    },
    dueDate: {
      enabled: false,
      required: false,
      autoPopulateFromCreditPeriod: false,
    },
    eWay: { enabled: true, autoPromptAboveThreshold: false },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: null,
      defaultTermsText: null,
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "receipt_note.grn_accrual",
      counterCard: "inventory.stock_movement",
      taxCard: null,
      accountingStandardRef: "AS 2 (Inventory Receipt & GRN Accrual)",
    },
  },

  purchase_order: {
    voucherType: "purchase_order",
    displayTitle: "PURCHASE ORDER",
    alternativeTitles: ["PO", "PURCHASE ORDER"],
    partyRole: "supplier",
    stockDirection: "none",
    fields: makeFields({
      party: { visible: true, required: true },
      dueDate: { visible: true, required: false },
      reference: { visible: true, required: false },
      shippingAddress: { visible: true, required: false },
      placeOfSupply: { visible: true, required: false },
      taxInclusive: { visible: true, required: false },
      lineItems: { visible: true, required: true },
      godown: { visible: true, required: false },
      discount: { visible: true, required: false },
      charges: { visible: true, required: false },
      cpcAllocations: { visible: true, required: false },
      termsAndConditions: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: false,
      documentKinds: ["none"],
      eInvoiceEligible: false,
      gstr1Section: "NONE",
      originalInvoiceLinkRequired: false,
      enforceSec34TimeLimit: false,
    },
    dueDate: {
      enabled: true,
      required: false,
      autoPopulateFromCreditPeriod: true,
    },
    eWay: { enabled: false, autoPromptAboveThreshold: false },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: "purchase_order_standard",
      defaultTermsText: "Delivery subject to quantity and quality inspection.",
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "purchase_order.commitment_only",
      counterCard: "purchase_order.commitment_only",
      taxCard: null,
      accountingStandardRef: null,
    },
  },

  stock_journal: {
    voucherType: "stock_journal",
    displayTitle: "STOCK JOURNAL",
    alternativeTitles: [
      "STOCK TRANSFER",
      "GODOWN TRANSFER",
      "STOCK ADJUSTMENT",
    ],
    partyRole: "none",
    stockDirection: "both",
    fields: makeFields({
      reference: { visible: true, required: false },
      ewayBill: { visible: true, required: false },
      vehicleNumber: { visible: true, required: false },
      dispatchDetails: { visible: true, required: false },
      lineItems: { visible: true, required: true },
      godown: { visible: true, required: true },
      cpcAllocations: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: false,
      documentKinds: ["delivery_challan"],
      eInvoiceEligible: false,
      gstr1Section: "NONE",
      originalInvoiceLinkRequired: false,
      enforceSec34TimeLimit: false,
    },
    dueDate: {
      enabled: false,
      required: false,
      autoPopulateFromCreditPeriod: false,
    },
    eWay: { enabled: true, autoPromptAboveThreshold: false },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: null,
      defaultTermsText: null,
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "inventory.stock_movement",
      counterCard: "inventory.stock_movement",
      taxCard: null,
      accountingStandardRef:
        "AS 2 / Schedule I Para 2 (Distinct GSTIN Transfers)",
    },
  },

  memorandum: {
    voucherType: "memorandum",
    displayTitle: "MEMORANDUM VOUCHER",
    alternativeTitles: ["MEMORANDUM", "NON-ACCOUNTING MEMO"],
    partyRole: "none",
    stockDirection: "none",
    fields: makeFields({
      reference: { visible: true, required: false },
    }),
    gst: {
      createsGstDocument: false,
      documentKinds: ["none"],
      eInvoiceEligible: false,
      gstr1Section: "NONE",
      originalInvoiceLinkRequired: false,
      enforceSec34TimeLimit: false,
    },
    dueDate: {
      enabled: false,
      required: false,
      autoPopulateFromCreditPeriod: false,
    },
    eWay: { enabled: false, autoPromptAboveThreshold: false },
    bankAndUpiBlock: { showBankDetails: false, showUpiQr: false },
    defaultTerms: {
      templateId: null,
      defaultTermsText: null,
      allowSuggestTermsAction: false,
    },
    effectExplanationTemplateIds: {
      partyCard: "memorandum.non_posting",
      counterCard: "memorandum.non_posting",
      taxCard: null,
      accountingStandardRef: null,
    },
  },
};

export function getDocTypeCapabilities(
  voucherType: string | null | undefined,
): DocTypeCapabilities {
  const key = (voucherType ?? "").trim().toLowerCase() as DocVoucherType;
  return (
    DOC_TYPE_CAPABILITIES_REGISTRY[key] ??
    DOC_TYPE_CAPABILITIES_REGISTRY.journal
  );
}

/**
 * Validates credit/debit note original invoice linking rules per DEC-06:
 * Requires >= 1 linked original invoice (number, date, positive value), OR an explicit
 * unlinked reason code (`consolidated_post_sale_discount` >= 2026-11-01, or `unlinked_legacy`).
 */
export function validateCreditDebitNoteLinking(input: {
  voucherType: "credit_note" | "debit_note";
  noteDate: string;
  originalInvoices?: readonly OriginalInvoiceLink[] | null;
  reasonCode?: CreditDebitNoteReasonCode | string | null;
}): {
  ok: boolean;
  error?: string;
  reasonCode: CreditDebitNoteReasonCode | null;
  recipientMustReverseItc: boolean;
} {
  const links = (input.originalInvoices ?? []).filter(
    (l) => l.invoiceNumber.trim() !== "" || l.invoiceDate.trim() !== "",
  );
  const reasonCode = (input.reasonCode?.trim() ||
    null) as CreditDebitNoteReasonCode | null;
  const reasonSpec = reasonCode
    ? CREDIT_DEBIT_NOTE_REASON_CODES.find((r) => r.code === reasonCode)
    : undefined;

  if (reasonCode && !reasonSpec) {
    return {
      ok: false,
      error: `Unsupported credit/debit note reason code "${reasonCode}".`,
      reasonCode: null,
      recipientMustReverseItc: false,
    };
  }

  if (reasonSpec?.effectiveFrom && input.noteDate < reasonSpec.effectiveFrom) {
    return {
      ok: false,
      error: `Reason code "${reasonSpec.code}" is allowed only on or after ${reasonSpec.effectiveFrom}.`,
      reasonCode,
      recipientMustReverseItc: Boolean(reasonSpec.recipientMustReverseItc),
    };
  }

  for (const link of links) {
    if (!link.invoiceNumber.trim()) {
      return {
        ok: false,
        error: "Each linked original invoice must include its invoice number.",
        reasonCode,
        recipientMustReverseItc: false,
      };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(link.invoiceDate)) {
      return {
        ok: false,
        error: `Original invoice "${link.invoiceNumber}" must include a valid YYYY-MM-DD date.`,
        reasonCode,
        recipientMustReverseItc: false,
      };
    }
    const val = new Decimal(link.invoiceValue || "0");
    if (!val.isFinite() || val.lte(0)) {
      return {
        ok: false,
        error: `Original invoice "${link.invoiceNumber}" must have a positive invoice value.`,
        reasonCode,
        recipientMustReverseItc: false,
      };
    }
  }

  if (links.length === 0) {
    if (!reasonSpec || !reasonSpec.allowsUnlinkedOriginalInvoice) {
      return {
        ok: false,
        error:
          "Credit/debit notes must link at least one original invoice (number, date, value) or carry an explicit unlinked reason code ('consolidated_post_sale_discount' or 'unlinked_legacy').",
        reasonCode,
        recipientMustReverseItc: false,
      };
    }
  }

  return {
    ok: true,
    reasonCode,
    recipientMustReverseItc: Boolean(reasonSpec?.recipientMustReverseItc),
  };
}

/**
 * Evaluates CGST Sec. 34(2) credit note tax-adjustment deadline per DEC-06:
 * Deadline is the earlier of:
 *   - 30 November following the Financial Year (Apr-Mar) of the original supply, and
 *   - The tenant's annual return (GSTR-9) filing date for that FY, if recorded.
 * Credit notes dated after the effective deadline are saved with `gst_treatment = 'commercial_only'`
 * (no output tax liability reduction and excluded from GSTR-1 CDNR/CDNUR).
 * Debit notes have NO Sec. 34(2) deadline and remain `'gst_adjusted'`.
 */
export function evaluateCreditNoteSec34Deadline(input: {
  voucherType: "credit_note" | "debit_note";
  noteDate: string; // YYYY-MM-DD
  originalInvoiceDates: readonly string[];
  gstr9FilingDate?: string | null;
  reasonCode?: CreditDebitNoteReasonCode | string | null;
}): Sec34DeadlineEvaluation {
  const recipientMustReverseItc =
    input.reasonCode === "consolidated_post_sale_discount" ||
    input.reasonCode === "post_sale_discount";

  if (input.voucherType === "debit_note") {
    return {
      treatment: "gst_adjusted",
      statutoryDeadline: null,
      gstr9OverrideDate: input.gstr9FilingDate ?? null,
      effectiveDeadline: null,
      expired: false,
      warning: null,
      recipientMustReverseItc,
    };
  }

  const validDates = input.originalInvoiceDates
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  if (validDates.length === 0) {
    return {
      treatment: "gst_adjusted",
      statutoryDeadline: null,
      gstr9OverrideDate: input.gstr9FilingDate ?? null,
      effectiveDeadline: null,
      expired: false,
      warning: recipientMustReverseItc
        ? "Post-sale discount note: recipient must reverse proportionate ITC under CGST Sec. 15(3)(b)."
        : null,
      recipientMustReverseItc,
    };
  }

  // Use the earliest linked original supply date (strictest Sec. 34(2) boundary)
  const earliestSupply = validDates[0]!;
  const [yStr, mStr] = earliestSupply.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  // Indian FY runs Apr (4) to Mar (3):
  // If supply in Apr 2025 .. Mar 2026, FY ends Mar 2026 -> 30 Nov following FY end = 2026-11-30
  const fyEndYear = month >= 4 ? year + 1 : year;
  const statutoryDeadline = `${fyEndYear}-11-30`;

  const gstr9 =
    input.gstr9FilingDate && /^\d{4}-\d{2}-\d{2}$/.test(input.gstr9FilingDate)
      ? input.gstr9FilingDate
      : null;

  const effectiveDeadline =
    gstr9 && gstr9 < statutoryDeadline ? gstr9 : statutoryDeadline;

  const expired = input.noteDate > effectiveDeadline;
  if (expired) {
    return {
      treatment: "commercial_only",
      statutoryDeadline,
      gstr9OverrideDate: gstr9,
      effectiveDeadline,
      expired: true,
      warning: `Credit note dated ${input.noteDate} is past the CGST Sec. 34(2) deadline (${effectiveDeadline}). Saved as commercial-only without GST tax reduction or GSTR-1 CDNR/CDNUR reporting.`,
      recipientMustReverseItc,
    };
  }

  return {
    treatment: "gst_adjusted",
    statutoryDeadline,
    gstr9OverrideDate: gstr9,
    effectiveDeadline,
    expired: false,
    warning: recipientMustReverseItc
      ? "Post-sale discount credit note: recipient must reverse corresponding ITC."
      : null,
    recipientMustReverseItc,
  };
}
