export const VOUCHER_TYPE_LABELS: Record<string, string> = {
  sale: "Sales Invoice",
  sales: "Sales Invoice",
  purchase: "Purchase Bill",
  money_in: "Receipt",
  receipt: "Receipt",
  money_out: "Payment",
  payment: "Payment",
  journal: "Journal Entry",
  adjustment: "Journal Adjustment",
  contra: "Contra Transfer",
  transfer: "Contra Transfer",
  credit_note: "Credit Note",
  sale_return: "Credit Note",
  debit_note: "Debit Note",
  purchase_return: "Debit Note",
};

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
