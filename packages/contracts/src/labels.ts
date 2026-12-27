export const VOUCHER_TYPE_LABELS: Record<string, string> = {
  sale: "Sales Invoice",
  sales: "Sales Invoice",
  sales_invoice: "Sales Invoice",
  purchase: "Purchase Bill",
  purchase_bill: "Purchase Bill",
  money_in: "Receipt",
  receipt: "Receipt",
  payment_received: "Receipt",
  money_out: "Payment",
  payment: "Payment",
  payment_made: "Payment",
  journal: "Journal",
  journal_entry: "Journal",
  adjustment: "Journal Adjustment",
  contra: "Contra",
  contra_entry: "Contra",
  transfer: "Contra Transfer",
  credit_note: "Credit Note",
  sale_return: "Credit Note",
  debit_note: "Debit Note",
  purchase_return: "Debit Note",
  stock_journal: "Stock Journal",
  delivery_note: "Delivery Note",
  delivery_challan: "Delivery Challan",
  receipt_note: "Receipt Note",
  goods_receipt: "Goods Receipt (GRN)",
  grn: "Goods Receipt (GRN)",
  purchase_order: "Purchase Order",
  sales_order: "Sales Order",
  quotation: "Quotation",
  memorandum: "Memorandum",
};

export const VOUCHER_TYPE_FOUNDER_LABELS: Record<string, string> = {
  sale: "Sale",
  sales: "Sale",
  sales_invoice: "Sale",
  purchase: "Purchase",
  purchase_bill: "Purchase",
  money_in: "Money in",
  receipt: "Money in",
  payment_received: "Money in",
  money_out: "Money out",
  payment: "Money out",
  payment_made: "Money out",
  journal: "Adjustment",
  journal_entry: "Adjustment",
  adjustment: "Adjustment",
  contra: "Bank transfer",
  contra_entry: "Bank transfer",
  transfer: "Bank transfer",
  credit_note: "Sale return",
  sale_return: "Sale return",
  debit_note: "Purchase return",
  purchase_return: "Purchase return",
  stock_journal: "Stock transfer",
  delivery_note: "Delivery note",
  delivery_challan: "Delivery note",
  receipt_note: "Goods received",
  goods_receipt: "Goods received",
  grn: "Goods received",
  purchase_order: "Purchase order",
  sales_order: "Sales order",
  quotation: "Quote",
  memorandum: "Memo",
};

export type VoucherLabelMode = "founder" | "ca_pro";

/**
 * Single canonical formatter for voucher type enums across all tables, badges,
 * filters, exports, and detail views. Never emits raw snake_case enum strings.
 */
export function formatVoucherType(
  type: string | null | undefined,
  mode: VoucherLabelMode = "founder",
): string {
  if (!type) return "—";
  const key = type.trim().toLowerCase();
  if (!key) return "—";
  const map =
    mode === "ca_pro" ? VOUCHER_TYPE_LABELS : VOUCHER_TYPE_FOUNDER_LABELS;
  if (map[key]) return map[key];
  if (VOUCHER_TYPE_LABELS[key]) return VOUCHER_TYPE_LABELS[key];
  return key
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

export const VOUCHER_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  posted: "Posted",
  cancelled: "Cancelled",
  amended: "Amended",
};

export const ACCOUNT_GROUP_LABELS: Record<string, string> = {
  capital_account: "Capital Account",
  reserves_and_surplus: "Reserves & Surplus",
  loans_liability: "Loans (Liability)",
  secured_loans: "Secured Loans",
  unsecured_loans: "Unsecured Loans",
  bank_od: "Bank OD A/c",
  current_liabilities: "Current Liabilities",
  duties_and_taxes: "Duties & Taxes",
  provisions: "Provisions",
  sundry_creditors: "Sundry Creditors",
  fixed_assets: "Fixed Assets",
  investments: "Investments",
  current_assets: "Current Assets",
  stock_in_hand: "Stock-in-Hand",
  deposits_asset: "Deposits (Asset)",
  loans_and_advances_asset: "Loans & Advances (Asset)",
  sundry_debtors: "Sundry Debtors",
  cash_in_hand: "Cash-in-Hand",
  bank_accounts: "Bank Accounts",
  sales_accounts: "Sales Accounts",
  direct_incomes: "Direct Incomes",
  indirect_incomes: "Indirect Incomes",
  purchase_accounts: "Purchase Accounts",
  direct_expenses: "Direct Expenses",
  indirect_expenses: "Indirect Expenses",
  branch_divisions: "Branch / Divisions",
  suspense_account: "Suspense A/c",
  misc_expenses_asset: "Misc. Expenses (ASSET)",
};

export const GST_RETURN_LABELS: Record<string, string> = {
  gstr1: "GSTR-1 (Outward Supplies)",
  gstr3b: "GSTR-3B (Monthly Summary)",
  gstr2b: "GSTR-2B (Auto-Drafted ITC)",
  hsn_summary: "HSN / SAC Summary",
  regular: "Regular Taxpayer",
  composition: "Composition Scheme",
  unregistered: "Unregistered / Consumer",
  sez: "SEZ Unit / Developer",
  deemed_export: "Deemed Export",
};

export const REPORT_PRESET_LABELS: Record<string, string> = {
  this_month: "This Month",
  last_30_days: "Last 30 Days",
  this_quarter: "This Quarter",
  this_fy: "This Financial Year",
  custom: "Custom Range",
};

export const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  admin: "Administrator",
  accountant: "Accountant",
  staff_invoicing: "Invoicing Staff",
  ca_auditor: "CA / Auditor",
  viewer: "Viewer",
};

export const EINVOICE_STATUS_LABELS: Record<string, string> = {
  not_applicable: "Not Applicable",
  pending: "Pending Generation",
  generated: "IRN Generated",
  cancelled: "IRN Cancelled",
  failed: "Generation Failed",
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  unpaid: "Unpaid",
  partly_paid: "Partly Paid",
  paid: "Paid",
  paid_full: "Paid in Full",
  on_credit: "On Credit",
  settled: "Settled",
};

export function formatEnumLabel(
  value: string | null | undefined,
  dictionary?: Record<string, string>,
): string {
  if (!value) return "—";
  const key = value.trim();
  if (!key) return "—";
  const lower = key.toLowerCase();
  if (dictionary) {
    if (dictionary[key]) return dictionary[key];
    if (dictionary[lower]) return dictionary[lower];
  }
  const combined: Record<string, string> = {
    ...VOUCHER_TYPE_FOUNDER_LABELS,
    ...VOUCHER_TYPE_LABELS,
    ...VOUCHER_STATUS_LABELS,
    ...ACCOUNT_GROUP_LABELS,
    ...GST_RETURN_LABELS,
    ...REPORT_PRESET_LABELS,
    ...ROLE_LABELS,
    ...EINVOICE_STATUS_LABELS,
    ...PAYMENT_STATUS_LABELS,
  };
  if (combined[key]) return combined[key];
  if (combined[lower]) return combined[lower];
  return key
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}
