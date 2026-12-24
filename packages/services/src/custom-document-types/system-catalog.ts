import {
  autoLayoutBlueprintGraph,
  synthesizeDefaultGraphForFields,
  type DocumentTypeBlueprint,
  type RepeaterColumnDef,
  type StudioFieldDef,
} from "@coridawn/kernel/document-type-compiler";

export interface SystemDocumentCatalogItem {
  code: string;
  name: string;
  prefix: string;
  description: string;
  category: DocumentTypeBlueprint["category"];
  baseVoucherType: DocumentTypeBlueprint["baseVoucherType"];
  iconName: string;
  postingSignature: string;
  badges: string[];
  createHref: string;
  blueprint: DocumentTypeBlueprint;
}

const STANDARD_ITEM_COLS: RepeaterColumnDef[] = [
  { key: "item_name", label: "Item / Service", type: "item_picker", width: "lg", required: true },
  { key: "qty", label: "Qty", type: "qty", width: "sm", required: true, defaultValue: "1" },
  { key: "rate", label: "Rate (₹)", type: "currency", width: "sm", required: true, defaultValue: "0.00" },
  { key: "gst_rate", label: "GST %", type: "gst_rate", width: "sm", defaultValue: "18" },
  { key: "amount", label: "Amount (₹)", type: "computed", width: "md", formula: "qty * rate" },
];

const STOCK_ONLY_COLS: RepeaterColumnDef[] = [
  { key: "item_name", label: "Stock Item", type: "item_picker", width: "lg", required: true },
  { key: "qty", label: "Qty", type: "qty", width: "sm", required: true, defaultValue: "1" },
  { key: "rate", label: "Unit Cost (₹)", type: "currency", width: "sm", defaultValue: "0.00" },
  { key: "amount", label: "Value (₹)", type: "computed", width: "md", formula: "qty * rate" },
];

function makeSimpleDoc(cfg: {
  code: string;
  name: string;
  prefix: string;
  description: string;
  category: DocumentTypeBlueprint["category"];
  baseVoucherType: DocumentTypeBlueprint["baseVoucherType"];
  iconName: string;
  postingSignature: string;
  badges: string[];
  createHref: string;
  fields: StudioFieldDef[];
  preset: Parameters<typeof synthesizeDefaultGraphForFields>[1];
  sampleValues: Record<string, unknown>;
}): SystemDocumentCatalogItem {
  const graph = synthesizeDefaultGraphForFields(cfg.fields, cfg.preset);
  return {
    code: cfg.code,
    name: cfg.name,
    prefix: cfg.prefix,
    description: cfg.description,
    category: cfg.category,
    baseVoucherType: cfg.baseVoucherType,
    iconName: cfg.iconName,
    postingSignature: cfg.postingSignature,
    badges: cfg.badges,
    createHref: cfg.createHref,
    blueprint: {
      schemaVersion: 2,
      code: cfg.code,
      name: cfg.name,
      description: cfg.description,
      category: cfg.category,
      baseVoucherType: cfg.baseVoucherType,
      prefix: cfg.prefix,
      iconName: cfg.iconName,
      numbering: {
        format: "{PREFIX}/{FY}/{SEQ:4}",
        fyReset: true,
        padding: 4,
        startFrom: 1,
      },
      allowedRoles: ["owner", "admin", "accountant"],
      fields: cfg.fields,
      nodes: autoLayoutBlueprintGraph(graph.nodes, graph.edges),
      edges: graph.edges,
      sampleValues: cfg.sampleValues,
      postingSignature: cfg.postingSignature,
      badges: cfg.badges,
      suggestedNewLedgers: [],
    },
  };
}

const SALES_INVOICE_FIELDS: StudioFieldDef[] = [
  { id: "si_party", key: "party_id", label: "Customer", type: "party_picker", colSpan: 6, required: true, order: 0, audience: "both" },
  { id: "si_date", key: "invoice_date", label: "Invoice Date", type: "date", colSpan: 3, required: true, order: 1, audience: "both" },
  { id: "si_due", key: "due_date", label: "Due Date", type: "date", colSpan: 3, required: false, order: 2, audience: "both" },
  { id: "si_pos", key: "place_of_supply", label: "Place of Supply", type: "select", colSpan: 4, required: true, options: ["27 - Maharashtra", "29 - Karnataka", "07 - Delhi", "24 - Gujarat", "33 - Tamil Nadu"], order: 3, audience: "both" },
  { id: "si_gst", key: "gst_summary", label: "GST & E-Invoice", type: "gst_block", colSpan: 4, required: false, order: 4, audience: "ca_pro" },
  { id: "si_cpc", key: "cost_centre_id", label: "Profit Centre", type: "cost_centre", colSpan: 4, required: false, order: 5, audience: "ca_pro" },
  { id: "si_items", key: "items", label: "Line Items", type: "item_table", colSpan: 12, required: true, order: 6, audience: "both", columns: STANDARD_ITEM_COLS },
  { id: "si_notes", key: "remarks", label: "Terms & Notes", type: "textarea", colSpan: 12, required: false, order: 7, audience: "both" },
];

const PURCHASE_BILL_FIELDS: StudioFieldDef[] = [
  { id: "pb_party", key: "party_id", label: "Supplier", type: "party_picker", colSpan: 6, required: true, order: 0, audience: "both" },
  { id: "pb_ref", key: "supplier_inv_no", label: "Supplier Bill #", type: "text", colSpan: 3, required: true, order: 1, audience: "both" },
  { id: "pb_date", key: "bill_date", label: "Bill Date", type: "date", colSpan: 3, required: true, order: 2, audience: "both" },
  { id: "pb_gst", key: "gst_block", label: "Input GST / ITC", type: "gst_block", colSpan: 4, required: false, order: 3, audience: "ca_pro" },
  { id: "pb_tds", key: "tds_block", label: "TDS Deduction", type: "tds_block", colSpan: 4, required: false, order: 4, audience: "ca_pro" },
  { id: "pb_cpc", key: "cost_centre_id", label: "Cost Centre", type: "cost_centre", colSpan: 4, required: false, order: 5, audience: "ca_pro" },
  { id: "pb_items", key: "items", label: "Purchased Items", type: "item_table", colSpan: 12, required: true, order: 6, audience: "both", columns: STANDARD_ITEM_COLS },
  { id: "pb_attach", key: "bill_attachment", label: "Bill Copy", type: "file_upload", colSpan: 6, required: false, order: 7, audience: "both" },
  { id: "pb_notes", key: "remarks", label: "Narration", type: "textarea", colSpan: 6, required: false, order: 8, audience: "both" },
];

const PAYMENT_FIELDS: StudioFieldDef[] = [
  { id: "pay_party", key: "party_id", label: "Paid To", type: "party_picker", colSpan: 6, required: true, order: 0, audience: "both" },
  { id: "pay_mode", key: "payment_mode", label: "Mode", type: "select", colSpan: 3, required: true, options: ["Bank Transfer (NEFT/RTGS)", "UPI", "Cheque", "Cash"], order: 1, audience: "both" },
  { id: "pay_amt", key: "amount", label: "Amount (₹)", type: "currency", colSpan: 3, required: true, order: 2, audience: "both" },
  { id: "pay_bank", key: "bank_account", label: "From Account", type: "account_picker", colSpan: 6, required: true, order: 3, audience: "both" },
  { id: "pay_ref", key: "utr_ref", label: "UTR / Cheque #", type: "text", colSpan: 6, required: false, order: 4, audience: "both" },
  { id: "pay_notes", key: "remarks", label: "Narration", type: "textarea", colSpan: 12, required: false, order: 5, audience: "both" },
];

const RECEIPT_FIELDS: StudioFieldDef[] = [
  { id: "rc_party", key: "party_id", label: "Received From", type: "party_picker", colSpan: 6, required: true, order: 0, audience: "both" },
  { id: "rc_mode", key: "receipt_mode", label: "Mode", type: "select", colSpan: 3, required: true, options: ["UPI", "NEFT/IMPS", "Cheque", "Cash"], order: 1, audience: "both" },
  { id: "rc_amt", key: "amount", label: "Amount (₹)", type: "currency", colSpan: 3, required: true, order: 2, audience: "both" },
  { id: "rc_bank", key: "bank_account", label: "Deposit To", type: "account_picker", colSpan: 6, required: true, order: 3, audience: "both" },
  { id: "rc_ref", key: "utr_ref", label: "Reference #", type: "text", colSpan: 6, required: false, order: 4, audience: "both" },
  { id: "rc_notes", key: "remarks", label: "Narration", type: "textarea", colSpan: 12, required: false, order: 5, audience: "both" },
];

const JOURNAL_FIELDS: StudioFieldDef[] = [
  { id: "jv_dr", key: "debit_ledger", label: "Debit Ledger", type: "account_picker", colSpan: 6, required: true, order: 0, audience: "ca_pro" },
  { id: "jv_cr", key: "credit_ledger", label: "Credit Ledger", type: "account_picker", colSpan: 6, required: true, order: 1, audience: "ca_pro" },
  { id: "jv_amt", key: "amount", label: "Amount (₹)", type: "currency", colSpan: 6, required: true, order: 2, audience: "both" },
  { id: "jv_cpc", key: "cost_centre_id", label: "Cost Centre", type: "cost_centre", colSpan: 6, required: false, order: 3, audience: "ca_pro" },
  { id: "jv_notes", key: "remarks", label: "Adjustment Narration", type: "textarea", colSpan: 12, required: true, order: 4, audience: "both" },
];

const CONTRA_FIELDS: StudioFieldDef[] = [
  { id: "ct_from", key: "from_account", label: "From Cash / Bank", type: "account_picker", colSpan: 6, required: true, order: 0, audience: "both" },
  { id: "ct_to", key: "to_account", label: "To Cash / Bank", type: "account_picker", colSpan: 6, required: true, order: 1, audience: "both" },
  { id: "ct_amt", key: "amount", label: "Transfer Amount (₹)", type: "currency", colSpan: 6, required: true, order: 2, audience: "both" },
  { id: "ct_ref", key: "slip_ref", label: "Deposit Slip / Ref", type: "text", colSpan: 6, required: false, order: 3, audience: "both" },
  { id: "ct_notes", key: "remarks", label: "Narration", type: "textarea", colSpan: 12, required: false, order: 4, audience: "both" },
];

const CREDIT_NOTE_FIELDS: StudioFieldDef[] = [
  { id: "cn_party", key: "party_id", label: "Customer", type: "party_picker", colSpan: 6, required: true, order: 0, audience: "both" },
  { id: "cn_orig", key: "original_invoice", label: "Original Invoice #", type: "text", colSpan: 3, required: true, order: 1, audience: "both" },
  { id: "cn_reason", key: "reason_code", label: "Reason", type: "select", colSpan: 3, required: true, options: ["Sales Return", "Post-Sale Discount", "Rate Correction", "Damaged Goods"], order: 2, audience: "both" },
  { id: "cn_items", key: "items", label: "Returned / Adjusted Items", type: "item_table", colSpan: 12, required: true, order: 3, audience: "both", columns: STANDARD_ITEM_COLS },
  { id: "cn_notes", key: "remarks", label: "Remarks", type: "textarea", colSpan: 12, required: false, order: 4, audience: "both" },
];

const DEBIT_NOTE_FIELDS: StudioFieldDef[] = [
  { id: "dn_party", key: "party_id", label: "Supplier", type: "party_picker", colSpan: 6, required: true, order: 0, audience: "both" },
  { id: "dn_orig", key: "original_bill", label: "Original Bill #", type: "text", colSpan: 3, required: true, order: 1, audience: "both" },
  { id: "dn_reason", key: "reason_code", label: "Reason", type: "select", colSpan: 3, required: true, options: ["Purchase Return", "Short Supply", "Quality Claim", "Rate Difference"], order: 2, audience: "both" },
  { id: "dn_items", key: "items", label: "Returned / Claimed Items", type: "item_table", colSpan: 12, required: true, order: 3, audience: "both", columns: STANDARD_ITEM_COLS },
  { id: "dn_notes", key: "remarks", label: "Remarks", type: "textarea", colSpan: 12, required: false, order: 4, audience: "both" },
];

const PO_FIELDS: StudioFieldDef[] = [
  { id: "po_party", key: "party_id", label: "Vendor", type: "party_picker", colSpan: 6, required: true, order: 0, audience: "both" },
  { id: "po_del", key: "expected_date", label: "Expected Delivery", type: "date", colSpan: 3, required: true, order: 1, audience: "both" },
  { id: "po_amt", key: "order_ref", label: "RFQ / Ref #", type: "text", colSpan: 3, required: false, order: 2, audience: "both" },
  { id: "po_items", key: "items", label: "Ordered Items", type: "item_table", colSpan: 12, required: true, order: 3, audience: "both", columns: STANDARD_ITEM_COLS },
  { id: "po_notes", key: "remarks", label: "Delivery Terms", type: "textarea", colSpan: 12, required: false, order: 4, audience: "both" },
];

const GRN_FIELDS: StudioFieldDef[] = [
  { id: "grn_party", key: "party_id", label: "Vendor", type: "party_picker", colSpan: 6, required: true, order: 0, audience: "both" },
  { id: "grn_po", key: "po_number", label: "PO Reference", type: "text", colSpan: 3, required: false, order: 1, audience: "both" },
  { id: "grn_chl", key: "challan_no", label: "Challan #", type: "text", colSpan: 3, required: true, order: 2, audience: "both" },
  { id: "grn_items", key: "items", label: "Received Goods", type: "item_table", colSpan: 12, required: true, order: 3, audience: "both", columns: STOCK_ONLY_COLS },
  { id: "grn_notes", key: "remarks", label: "Inspection Notes", type: "textarea", colSpan: 12, required: false, order: 4, audience: "both" },
];

const DC_FIELDS: StudioFieldDef[] = [
  { id: "dc_party", key: "party_id", label: "Recipient", type: "party_picker", colSpan: 6, required: true, order: 0, audience: "both" },
  { id: "dc_veh", key: "vehicle_no", label: "Vehicle #", type: "text", colSpan: 3, required: false, order: 1, audience: "both" },
  { id: "dc_type", key: "challan_type", label: "Purpose", type: "select", colSpan: 3, required: true, options: ["Supply", "Job Work", "Branch Transfer", "Demo / Returnable"], order: 2, audience: "both" },
  { id: "dc_items", key: "items", label: "Dispatched Goods", type: "item_table", colSpan: 12, required: true, order: 3, audience: "both", columns: STOCK_ONLY_COLS },
  { id: "dc_notes", key: "remarks", label: "Dispatch Notes", type: "textarea", colSpan: 12, required: false, order: 4, audience: "both" },
];

const EXPENSE_FIELDS: StudioFieldDef[] = [
  { id: "ex_cat", key: "expense_ledger", label: "Expense Category", type: "account_picker", colSpan: 6, required: true, order: 0, audience: "both" },
  { id: "ex_pay", key: "payment_account", label: "Paid Via", type: "account_picker", colSpan: 6, required: true, order: 1, audience: "both" },
  { id: "ex_amt", key: "amount", label: "Amount (₹)", type: "currency", colSpan: 4, required: true, order: 2, audience: "both" },
  { id: "ex_cpc", key: "cost_centre_id", label: "Cost Centre", type: "cost_centre", colSpan: 4, required: false, order: 3, audience: "ca_pro" },
  { id: "ex_bill", key: "bill_upload", label: "Receipt Copy", type: "file_upload", colSpan: 4, required: false, order: 4, audience: "both" },
  { id: "ex_notes", key: "remarks", label: "Description", type: "textarea", colSpan: 12, required: false, order: 5, audience: "both" },
];

const STOCK_TRANSFER_FIELDS: StudioFieldDef[] = [
  { id: "st_from", key: "source_godown", label: "From Warehouse", type: "select", colSpan: 6, required: true, options: ["Main Godown", "Mumbai Hub", "Pune Depot"], order: 0, audience: "both" },
  { id: "st_to", key: "dest_godown", label: "To Warehouse", type: "select", colSpan: 6, required: true, options: ["Retail Store", "Mumbai Hub", "Pune Depot"], order: 1, audience: "both" },
  { id: "st_items", key: "items", label: "Transfer Items", type: "item_table", colSpan: 12, required: true, order: 2, audience: "both", columns: STOCK_ONLY_COLS },
  { id: "st_notes", key: "remarks", label: "Transfer Reason", type: "textarea", colSpan: 12, required: false, order: 3, audience: "both" },
];

export const SYSTEM_DOCUMENT_BLUEPRINTS: readonly SystemDocumentCatalogItem[] = [
  makeSimpleDoc({
    code: "sales-invoice",
    name: "Sales Invoice",
    prefix: "INV",
    description: "GST tax invoice with CGST/SGST/IGST splits, line items, and customer receivable posting.",
    category: "sales",
    baseVoucherType: "sales",
    iconName: "sales",
    postingSignature: "Dr: Customer Receivable → Cr: Sales / Output GST",
    badges: ["GST", "Inventory", "Multi-Leg GL", "Founder Ready", "CA Pro"],
    createHref: "/vouchers/new?flow=money-in-sale",
    fields: SALES_INVOICE_FIELDS,
    preset: { preset: "sales_gst", gstRatePercent: "18" },
    sampleValues: {
      party_id: "Shree Ganesh Traders",
      invoice_date: "2026-12-24",
      due_date: "2027-01-23",
      place_of_supply: "27 - Maharashtra",
      items: [
        { item_name: "ERP Annual Subscription", qty: "1", rate: "25000.00", gst_rate: "18", amount: "25000.00" },
        { item_name: "Onboarding Support", qty: "2", rate: "5000.00", gst_rate: "18", amount: "10000.00" },
      ],
      remarks: "Payment due within 30 days.",
    },
  }),
  makeSimpleDoc({
    code: "purchase-bill",
    name: "Purchase Bill",
    prefix: "BILL",
    description: "Vendor bill with Input GST/ITC tracking, optional TDS deduction, and payable posting.",
    category: "purchases",
    baseVoucherType: "purchase",
    iconName: "purchases",
    postingSignature: "Dr: Expense / Input GST → Cr: Vendor / TDS Payable",
    badges: ["GST", "Inventory", "Multi-Leg GL", "CA Pro"],
    createHref: "/vouchers/new?flow=purchase",
    fields: PURCHASE_BILL_FIELDS,
    preset: { preset: "purchase_gst_tds", gstRatePercent: "18", tdsSection: "194J", tdsRatePercent: "10" },
    sampleValues: {
      party_id: "Mehta Tech Solutions Pvt Ltd",
      supplier_inv_no: "MTS/26-27/114",
      bill_date: "2026-12-22",
      items: [
        { item_name: "Cloud Architecture Audit", qty: "1", rate: "50000.00", gst_rate: "18", amount: "50000.00" },
      ],
      remarks: "Professional services subject to TDS 194J.",
    },
  }),
  makeSimpleDoc({
    code: "payment-voucher",
    name: "Payment Voucher",
    prefix: "PAY",
    description: "Outgoing vendor, expense, or statutory payment via bank, UPI, cheque, or cash.",
    category: "banking",
    baseVoucherType: "payment",
    iconName: "money-out",
    postingSignature: "Dr: Party / Expense → Cr: Bank / Cash",
    badges: ["Founder Ready"],
    createHref: "/vouchers/new?flow=money-out",
    fields: PAYMENT_FIELDS,
    preset: { preset: "simple_double_entry", debitLabel: "Party / Expense", creditLabel: "Bank / Cash" },
    sampleValues: {
      party_id: "Apex Logistics",
      payment_mode: "Bank Transfer (NEFT/RTGS)",
      amount: "18500.00",
      utr_ref: "HDFC263589102",
      remarks: "Freight settlement for Nov shipments",
    },
  }),
  makeSimpleDoc({
    code: "receipt-voucher",
    name: "Receipt Voucher",
    prefix: "RCPT",
    description: "Incoming customer collection or advance receipt deposited to bank or cash.",
    category: "banking",
    baseVoucherType: "receipt",
    iconName: "money-in",
    postingSignature: "Dr: Bank / Cash → Cr: Customer Receivable",
    badges: ["Founder Ready"],
    createHref: "/vouchers/new?flow=money-in",
    fields: RECEIPT_FIELDS,
    preset: { preset: "simple_double_entry", debitLabel: "Bank / Cash", creditLabel: "Customer Receivable" },
    sampleValues: {
      party_id: "Bharat Electricals",
      receipt_mode: "UPI",
      amount: "42000.00",
      utr_ref: "UPI/43592018472",
      remarks: "Receipt against INV/26-27/0089",
    },
  }),
  makeSimpleDoc({
    code: "journal-voucher",
    name: "Journal Voucher",
    prefix: "JV",
    description: "Non-cash accrual, depreciation, provision, or CPC reclassification entry.",
    category: "accounting",
    baseVoucherType: "journal",
    iconName: "scale",
    postingSignature: "Dr: Adjustment Ledger → Cr: Offset Ledger",
    badges: ["Multi-Leg GL", "CA Pro"],
    createHref: "/vouchers/new?flow=journal",
    fields: JOURNAL_FIELDS,
    preset: { preset: "simple_double_entry", debitLabel: "Debit Ledger", creditLabel: "Credit Ledger" },
    sampleValues: {
      amount: "12500.00",
      remarks: "Monthly office rent accrual provision",
    },
  }),
  makeSimpleDoc({
    code: "contra-voucher",
    name: "Contra Voucher",
    prefix: "CNTR",
    description: "Internal transfer between cash and bank accounts with zero P&L impact.",
    category: "banking",
    baseVoucherType: "contra",
    iconName: "repeat",
    postingSignature: "Dr: Receiving Cash/Bank → Cr: Source Cash/Bank",
    badges: ["Founder Ready"],
    createHref: "/vouchers/new?flow=contra",
    fields: CONTRA_FIELDS,
    preset: { preset: "simple_double_entry", debitLabel: "Receiving Cash/Bank", creditLabel: "Source Cash/Bank" },
    sampleValues: {
      amount: "25000.00",
      slip_ref: "DEP-204",
      remarks: "Cash withdrawal for branch petty cash",
    },
  }),
  makeSimpleDoc({
    code: "credit-note",
    name: "Credit Note",
    prefix: "CN",
    description: "Sales return or post-sale discount reversing customer balance and output GST.",
    category: "sales",
    baseVoucherType: "credit_note",
    iconName: "receipt",
    postingSignature: "Dr: Sales Return / Output GST → Cr: Customer",
    badges: ["GST", "Inventory", "CA Pro"],
    createHref: "/vouchers/new?flow=credit-note",
    fields: CREDIT_NOTE_FIELDS,
    preset: { preset: "simple_double_entry", debitLabel: "Sales Return", creditLabel: "Customer Receivable" },
    sampleValues: {
      party_id: "Shree Ganesh Traders",
      original_invoice: "INV/26-27/0042",
      reason_code: "Sales Return",
      items: [{ item_name: "LED Panel 18W", qty: "5", rate: "420.00", gst_rate: "18", amount: "2100.00" }],
      remarks: "Transit damage credit note",
    },
  }),
  makeSimpleDoc({
    code: "debit-note",
    name: "Debit Note",
    prefix: "DN",
    description: "Purchase return or vendor rate claim adjusting supplier balance and ITC.",
    category: "purchases",
    baseVoucherType: "debit_note",
    iconName: "file-text",
    postingSignature: "Dr: Vendor Payable → Cr: Purchase Return / ITC",
    badges: ["GST", "Inventory", "CA Pro"],
    createHref: "/vouchers/new?flow=debit-note",
    fields: DEBIT_NOTE_FIELDS,
    preset: { preset: "simple_double_entry", debitLabel: "Vendor Payable", creditLabel: "Purchase Return" },
    sampleValues: {
      party_id: "National Steel Corp",
      original_bill: "BILL/26-27/019",
      reason_code: "Short Supply",
      items: [{ item_name: "MS Rod 12mm", qty: "10", rate: "650.00", gst_rate: "18", amount: "6500.00" }],
      remarks: "Short quantity received at godown",
    },
  }),
  makeSimpleDoc({
    code: "purchase-order",
    name: "Purchase Order",
    prefix: "PO",
    description: "Vendor purchase commitment tracked before GRN and bill matching (non-GL).",
    category: "purchases",
    baseVoucherType: "purchase_order",
    iconName: "clipboard",
    postingSignature: "Order Commitment (Non-Posting GL)",
    badges: ["Approval", "Founder Ready"],
    createHref: "/purchases/orders",
    fields: PO_FIELDS,
    preset: { preset: "simple_double_entry", debitLabel: "Commitment", creditLabel: "Commitment" },
    sampleValues: {
      party_id: "Vardhman Packaging",
      expected_date: "2027-01-05",
      order_ref: "RFQ-88",
      items: [{ item_name: "Corrugated Boxes 18x12", qty: "500", rate: "38.00", gst_rate: "12", amount: "19000.00" }],
      remarks: "Deliver to Mumbai Hub gate 2",
    },
  }),
  makeSimpleDoc({
    code: "goods-receipt-note",
    name: "Goods Receipt Note",
    prefix: "GRN",
    description: "Inward warehouse receipt linked to PO with stock quantity update.",
    category: "inventory",
    baseVoucherType: "receipt_note",
    iconName: "package",
    postingSignature: "Stock Inward + Zero-Sum GL",
    badges: ["Inventory", "CA Pro"],
    createHref: "/vouchers/new?flow=grn",
    fields: GRN_FIELDS,
    preset: { preset: "stock_transfer" },
    sampleValues: {
      party_id: "Vardhman Packaging",
      po_number: "PO/26-27/0031",
      challan_no: "VP-CHL-412",
      items: [{ item_name: "Corrugated Boxes 18x12", qty: "500", rate: "38.00", amount: "19000.00" }],
      remarks: "QC passed on receipt",
    },
  }),
  makeSimpleDoc({
    code: "delivery-challan",
    name: "Delivery Challan",
    prefix: "DC",
    description: "Outward dispatch note for supply, job-work, or returnable goods movement.",
    category: "inventory",
    baseVoucherType: "delivery_note",
    iconName: "truck",
    postingSignature: "Stock Outward + Zero-Sum GL",
    badges: ["Inventory", "Founder Ready"],
    createHref: "/vouchers/new?flow=delivery-note",
    fields: DC_FIELDS,
    preset: { preset: "stock_transfer" },
    sampleValues: {
      party_id: "Precision Tooling Works",
      vehicle_no: "MH12PQ4821",
      challan_type: "Job Work",
      items: [{ item_name: "Aluminum Housing", qty: "40", rate: "320.00", amount: "12800.00" }],
      remarks: "Sent for anodizing job work",
    },
  }),
  makeSimpleDoc({
    code: "expense-voucher",
    name: "Expense Voucher",
    prefix: "EXP",
    description: "Operating expense booking with receipt attachment, CPC tag, and approval.",
    category: "purchases",
    baseVoucherType: "payment",
    iconName: "wallet",
    postingSignature: "Dr: Expense Account → Cr: Bank / Cash",
    badges: ["Approval", "Founder Ready"],
    createHref: "/vouchers/new?flow=money-out",
    fields: EXPENSE_FIELDS,
    preset: { preset: "approval_threshold", debitLabel: "Operating Expense", creditLabel: "Bank / Cash", approvalThreshold: "5000" },
    sampleValues: {
      amount: "7800.00",
      remarks: "Office printer maintenance and toner",
    },
  }),
  makeSimpleDoc({
    code: "stock-transfer",
    name: "Stock Transfer",
    prefix: "ST",
    description: "Inter-godown stock movement preserving weighted-average inventory valuation.",
    category: "inventory",
    baseVoucherType: "stock_journal",
    iconName: "warehouse",
    postingSignature: "Outward Source Godown → Inward Dest Godown",
    badges: ["Inventory", "CA Pro"],
    createHref: "/inventory/transfers",
    fields: STOCK_TRANSFER_FIELDS,
    preset: { preset: "stock_transfer" },
    sampleValues: {
      source_godown: "Main Godown",
      dest_godown: "Retail Store",
      items: [{ item_name: "Switchgear Kit", qty: "12", rate: "1450.00", amount: "17400.00" }],
      remarks: "Weekly retail replenishment",
    },
  }),
];

export const STUDIO_STARTER_BLUEPRINTS: readonly SystemDocumentCatalogItem[] = [
  makeSimpleDoc({
    code: "petty-cash-voucher",
    name: "Petty Cash Voucher",
    prefix: "PCV",
    description: "Small cash disbursements with payee, purpose, receipt slip, and approval above ₹2,000.",
    category: "internal",
    baseVoucherType: "payment",
    iconName: "wallet",
    postingSignature: "Dr: Expense Account → Cr: Petty Cash",
    badges: ["Approval", "Founder Ready"],
    createHref: "/settings/document-types/new?template=petty-cash-voucher",
    fields: [
      { id: "pcv_payee", key: "payee_name", label: "Payee / Handed To", type: "text", colSpan: 6, required: true, placeholder: "Staff or vendor name", order: 0, audience: "both" },
      { id: "pcv_purpose", key: "expense_purpose", label: "Expense Purpose", type: "select", colSpan: 6, required: true, options: ["Conveyance", "Tea & Refreshments", "Courier & Postage", "Stationery", "Repairs", "Other"], order: 1, audience: "both" },
      { id: "pcv_amt", key: "amount", label: "Cash Amount (₹)", type: "currency", colSpan: 4, required: true, placeholder: "0.00", order: 2, audience: "both" },
      { id: "pcv_ref", key: "receipt_ref", label: "Slip Reference", type: "text", colSpan: 4, required: false, placeholder: "Optional slip #", order: 3, audience: "both" },
      { id: "pcv_file", key: "receipt_photo", label: "Receipt Photo", type: "file_upload", colSpan: 4, required: false, order: 4, audience: "both" },
      { id: "pcv_notes", key: "remarks", label: "Remarks", type: "textarea", colSpan: 12, required: false, placeholder: "Notes or justification", order: 5, audience: "both" },
    ],
    preset: {
      preset: "approval_threshold",
      debitLabel: "Petty Expense",
      creditLabel: "Petty Cash",
      approvalThreshold: "2000",
    },
    sampleValues: {
      payee_name: "Ramesh Kumar",
      expense_purpose: "Courier & Postage",
      amount: "2450.00",
      receipt_ref: "SLIP-214",
      remarks: "Urgent GST document courier to auditor",
    },
  }),
  makeSimpleDoc({
    code: "employee-reimbursement",
    name: "Employee Reimbursement",
    prefix: "REIMB",
    description: "Staff travel and out-of-pocket claims with manager approval and CPC tagging.",
    category: "internal",
    baseVoucherType: "journal",
    iconName: "users",
    postingSignature: "Dr: Staff Expense → Cr: Employee Payable",
    badges: ["Approval", "Founder Ready"],
    createHref: "/settings/document-types/new?template=employee-reimbursement",
    fields: [
      { id: "rm_emp", key: "employee_name", label: "Employee Name", type: "text", colSpan: 6, required: true, order: 0, audience: "both" },
      { id: "rm_date", key: "claim_date", label: "Expense Date", type: "date", colSpan: 3, required: true, order: 1, audience: "both" },
      { id: "rm_cat", key: "claim_category", label: "Category", type: "select", colSpan: 3, required: true, options: ["Travel", "Lodging", "Meals", "Client Meeting", "Other"], order: 2, audience: "both" },
      { id: "rm_amt", key: "amount", label: "Claim Amount (₹)", type: "currency", colSpan: 4, required: true, order: 3, audience: "both" },
      { id: "rm_cpc", key: "cost_centre_id", label: "Department CPC", type: "cost_centre", colSpan: 4, required: false, order: 4, audience: "ca_pro" },
      { id: "rm_file", key: "bill_proof", label: "Bill Proof", type: "file_upload", colSpan: 4, required: false, order: 5, audience: "both" },
      { id: "rm_notes", key: "remarks", label: "Details", type: "textarea", colSpan: 12, required: false, order: 6, audience: "both" },
    ],
    preset: {
      preset: "approval_threshold",
      debitLabel: "Travel & Conveyance",
      creditLabel: "Employee Reimbursement Payable",
      approvalThreshold: "5000",
    },
    sampleValues: {
      employee_name: "Ananya Verma",
      claim_date: "2026-12-20",
      claim_category: "Travel",
      amount: "6400.00",
      remarks: "Pune client site visit cab & rail",
    },
  }),
  makeSimpleDoc({
    code: "internal-material-issue",
    name: "Internal Material Issue",
    prefix: "IMI",
    description: "Issue raw materials or consumables to internal departments with cost centre tracking.",
    category: "inventory",
    baseVoucherType: "journal",
    iconName: "boxes",
    postingSignature: "Stock Outward + Dr: Dept Consumption → Cr: Inventory",
    badges: ["Inventory", "CA Pro"],
    createHref: "/settings/document-types/new?template=internal-material-issue",
    fields: [
      { id: "imi_dept", key: "department_name", label: "Requesting Dept", type: "text", colSpan: 6, required: true, order: 0, audience: "both" },
      { id: "imi_cpc", key: "cost_centre_id", label: "Cost Centre", type: "cost_centre", colSpan: 6, required: false, order: 1, audience: "ca_pro" },
      { id: "imi_items", key: "items", label: "Issued Materials", type: "item_table", colSpan: 12, required: true, order: 2, audience: "both", columns: STOCK_ONLY_COLS },
      { id: "imi_notes", key: "remarks", label: "Issue Notes", type: "textarea", colSpan: 12, required: false, order: 3, audience: "both" },
    ],
    preset: {
      preset: "simple_double_entry",
      debitLabel: "Material Consumption",
      creditLabel: "Stock-in-Hand",
    },
    sampleValues: {
      department_name: "Production Floor B",
      items: [{ item_name: "Fastener M8 Box", qty: "15", rate: "180.00", amount: "2700.00" }],
      remarks: "Batch 44 assembly issue",
    },
  }),
  makeSimpleDoc({
    code: "job-work-challan",
    name: "Job-Work Challan",
    prefix: "JWC",
    description: "Outward/returnable goods dispatch to job-worker under Section 143 CGST workflow.",
    category: "inventory",
    baseVoucherType: "delivery_note",
    iconName: "truck",
    postingSignature: "Stock Outward (Job-Work Tracking)",
    badges: ["Inventory", "GST", "CA Pro"],
    createHref: "/settings/document-types/new?template=job-work-challan",
    fields: [
      { id: "jwc_party", key: "party_id", label: "Job Worker", type: "party_picker", colSpan: 6, required: true, order: 0, audience: "both" },
      { id: "jwc_due", key: "return_due_date", label: "Expected Return", type: "date", colSpan: 3, required: true, order: 1, audience: "both" },
      { id: "jwc_veh", key: "vehicle_no", label: "Vehicle #", type: "text", colSpan: 3, required: false, order: 2, audience: "both" },
      { id: "jwc_items", key: "items", label: "Goods Sent", type: "item_table", colSpan: 12, required: true, order: 3, audience: "both", columns: STOCK_ONLY_COLS },
      { id: "jwc_notes", key: "remarks", label: "Processing Instructions", type: "textarea", colSpan: 12, required: false, order: 4, audience: "both" },
    ],
    preset: { preset: "stock_transfer" },
    sampleValues: {
      party_id: "Precision Tooling Works",
      return_due_date: "2027-01-15",
      vehicle_no: "GJ05BT9102",
      items: [{ item_name: "SS Shaft Blank", qty: "25", rate: "480.00", amount: "12000.00" }],
      remarks: "CNC turning and heat treatment",
    },
  }),
];

export function findCatalogBlueprint(
  code: string,
): SystemDocumentCatalogItem | null {
  const norm = code.trim().toLowerCase();
  return (
    SYSTEM_DOCUMENT_BLUEPRINTS.find((b) => b.code === norm) ??
    STUDIO_STARTER_BLUEPRINTS.find((b) => b.code === norm) ??
    null
  );
}
