import type { DocTypeCapabilities, DocVoucherType } from "./types";

/**
 * Worked reference example for `credit_note` resolving defects D7 & D8:
 * - No Due Date, Buyer PO #, E-Way / Vehicle, Bank details, UPI QR, or payment remittance terms.
 * - Mandatory original invoice reference & date link plus GST Sec. 34(2) Nov 30 deadline tracking.
 * - Dedicated credit-note effect explanation templates instead of copy-pasted sales/purchase copy.
 */
export const CREDIT_NOTE_CAPABILITIES: DocTypeCapabilities = {
  voucherType: "credit_note",
  displayTitle: "CREDIT NOTE",
  alternativeTitles: ["CREDIT NOTE", "SALES RETURN"],
  partyRole: "customer",
  stockDirection: "in",
  fields: {
    party: { visible: true, required: true },
    issueDate: { visible: true, required: true },
    dueDate: { visible: false, required: false },
    reference: { visible: true, required: false },
    originalInvoiceNumber: { visible: true, required: true },
    originalInvoiceDate: { visible: true, required: true },
    reasonCode: { visible: true, required: true },
    poNumber: { visible: false, required: false },
    ewayBill: { visible: false, required: false },
    vehicleNumber: { visible: false, required: false },
    dispatchDetails: { visible: false, required: false },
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
    bankDetails: { visible: false, required: false },
    upiQr: { visible: false, required: false },
    termsAndConditions: { visible: false, required: false },
    declaration: { visible: true, required: false },
  },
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
  eWay: {
    enabled: false,
    autoPromptAboveThreshold: false,
  },
  bankAndUpiBlock: {
    showBankDetails: false,
    showUpiQr: false,
  },
  defaultTerms: {
    templateId: null,
    allowSuggestTermsAction: false,
  },
  effectExplanationTemplateIds: {
    partyCard: "credit_note.receivable_reduction",
    counterCard: "credit_note.revenue_reversal",
    taxCard: "credit_note.output_gst_adjustment",
    accountingStandardRef: "AS 9 / Ind AS 115 · CGST Sec. 34",
  },
};

/** Partial capability registry seeded with `credit_note`; remaining 12 types to be filled in Phase 1+. */
export const DOC_TYPE_CAPABILITIES_REGISTRY: Partial<
  Record<DocVoucherType, DocTypeCapabilities>
> = {
  credit_note: CREDIT_NOTE_CAPABILITIES,
};
