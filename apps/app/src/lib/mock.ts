// Sample data for the P1 shell. Never real customer data. Money is decimal strings.
export const mockUser = { name: "Asha", initials: "A" };

export const companies = [
  { id: "sharma", name: "Sharma Traders", initial: "S" },
  { id: "mehta", name: "Mehta & Sons", initial: "M" },
];

export const kpis = [
  { label: "Sales", value: "1845000.00", prior: "1520000.00" },
  { label: "Purchases", value: "1210500.50", prior: "1195000.00" },
  { label: "Receivables", value: "634250.00", prior: "702000.00" },
  { label: "Payables", value: "282000.00", prior: "251500.00" },
  { label: "Cash + bank", value: "2500000.00", prior: "2310000.00" },
] as const;

// Chart values are display-only counts in lakh units, not ledger amounts.
export const salesTrend = [
  { day: "Mon", sales: 3.4, purchases: 1.2 },
  { day: "Tue", sales: 2.7, purchases: 1.6 },
  { day: "Wed", sales: 4.1, purchases: 1.4 },
  { day: "Thu", sales: 3.8, purchases: 2.2 },
  { day: "Fri", sales: 5.2, purchases: 1.9 },
  { day: "Sat", sales: 4.6, purchases: 2.6 },
  { day: "Sun", sales: 6.1, purchases: 3.1 },
];

export const ageing = [
  { bucket: "0–30 days", amount: 3.1 },
  { bucket: "31–60 days", amount: 1.6 },
  { bucket: "61–90 days", amount: 0.9 },
  { bucket: "90+ days", amount: 0.7 },
];

export const topCustomers = [
  { name: "Gupta Steel", amount: "425000.00" },
  { name: "Mehta & Sons", amount: "312500.00" },
  { name: "Kapoor Textiles", amount: "198000.00" },
  { name: "Rao Agencies", amount: "86250.50" },
];

export type ReportRow = {
  id: string;
  name: string;
  description: string;
  kind: "trend" | "table" | "bar";
  type: string;
  createdBy: string;
  created: string;
  modified: string;
  mine: boolean;
  starred: boolean;
};

export const reports: ReportRow[] = [
  {
    id: "day-book",
    name: "Day book",
    description: "Every voucher posted in a period, in entry order.",
    kind: "table",
    type: "Register",
    createdBy: "Asha",
    created: "5 minutes ago",
    modified: "5 minutes ago",
    mine: true,
    starred: true,
  },
  {
    id: "trial-balance",
    name: "Trial balance",
    description:
      "Closing balances of all ledgers; debits should equal credits.",
    kind: "table",
    type: "Statement",
    createdBy: "System",
    created: "5 minutes ago",
    modified: "5 minutes ago",
    mine: false,
    starred: false,
  },
  {
    id: "profit-loss",
    name: "Profit & loss",
    description: "Income and expenses for the selected period.",
    kind: "bar",
    type: "Statement",
    createdBy: "System",
    created: "5 minutes ago",
    modified: "5 minutes ago",
    mine: false,
    starred: true,
  },
  {
    id: "balance-sheet",
    name: "Balance sheet",
    description: "Assets, liabilities and capital on a date.",
    kind: "bar",
    type: "Statement",
    createdBy: "System",
    created: "5 minutes ago",
    modified: "5 minutes ago",
    mine: false,
    starred: false,
  },
  {
    id: "sales-trend",
    name: "Sales trend",
    description: "Daily sales with the previous period for comparison.",
    kind: "trend",
    type: "Insight",
    createdBy: "Asha",
    created: "2 hours ago",
    modified: "1 hour ago",
    mine: true,
    starred: false,
  },
  {
    id: "outstanding",
    name: "Outstanding receivables",
    description: "Unpaid invoices by party and age.",
    kind: "table",
    type: "Register",
    createdBy: "Ravi",
    created: "yesterday",
    modified: "yesterday",
    mine: false,
    starred: false,
  },
  {
    id: "cash-flow",
    name: "Cash flow",
    description: "Money in and out of cash and bank ledgers.",
    kind: "trend",
    type: "Insight",
    createdBy: "Asha",
    created: "3 days ago",
    modified: "2 days ago",
    mine: true,
    starred: false,
  },
];

export const checklist = [
  { label: "Create your company", done: true },
  { label: "Add opening balances", done: false },
  { label: "Import Tally masters", done: false },
  { label: "Record your first invoice", done: false },
  { label: "Connect a bank account", done: false },
  { label: "Invite your accountant", done: false },
];
