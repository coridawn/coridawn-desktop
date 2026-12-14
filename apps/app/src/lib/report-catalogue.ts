/**
 * The reports V1 ships, in sidebar order. These are product definitions, not
 * data: favourites and recently viewed are per user and live in the browser.
 * Each id is a route under `/reports`.
 */
export type ReportKind = "trend" | "table" | "bar";

export type ReportGroup =
  | "Statements"
  | "Books"
  | "Money owed"
  | "Registers"
  | "GST & Tax"
  | "Cost & Profit Centres"
  | "AI & Enterprise";

export type ReportDefinition = {
  id: string;
  name: string;
  description: string;
  kind: ReportKind;
  group: ReportGroup;
  href?: string;
  cpcOnly?: boolean;
};

export const reportGroups: ReportGroup[] = [
  "Statements",
  "Books",
  "Money owed",
  "Registers",
  "GST & Tax",
  "Cost & Profit Centres",
  "AI & Enterprise",
];

export const reportCatalogue: ReportDefinition[] = [
  {
    id: "trial-balance",
    name: "Account balances check",
    description: "Closing balances of all accounts; debits equal credits.",
    kind: "table",
    group: "Statements",
  },
  {
    id: "profit-loss",
    name: "Did I make money?",
    description: "Income and expenses for the selected period.",
    kind: "bar",
    group: "Statements",
  },
  {
    id: "balance-sheet",
    name: "What you own and owe",
    description: "Assets, liabilities and capital on a date.",
    kind: "bar",
    group: "Statements",
  },
  {
    id: "day-book",
    name: "Everything entered today",
    description: "Every entry posted in a period, in entry order.",
    kind: "table",
    group: "Books",
  },
  {
    id: "ledger",
    name: "Account history",
    description: "One account's entries with a running balance.",
    kind: "table",
    group: "Books",
  },
  {
    id: "chart-of-accounts",
    name: "Chart of accounts",
    description:
      "Hierarchical account groups and ledgers with rolled-up opening, period, and closing balances.",
    kind: "table",
    group: "Books",
  },
  {
    id: "cash-bank",
    name: "Cash and bank book",
    description: "Money in and out of cash and bank accounts.",
    kind: "trend",
    group: "Books",
  },
  {
    id: "receivables",
    name: "Customers owe you",
    description: "Unpaid sales invoices by customer and age, bill by bill.",
    kind: "table",
    group: "Money owed",
  },
  {
    id: "payables",
    name: "You owe suppliers",
    description: "Unpaid purchase bills by supplier and age, bill by bill.",
    kind: "table",
    group: "Money owed",
  },
  {
    id: "sales-register",
    name: "Sales register",
    description: "Sales invoices in date order for the period.",
    kind: "table",
    group: "Registers",
    href: "/sales/register",
  },
  {
    id: "purchase-register",
    name: "Purchase register",
    description: "Purchase bills in date order for the period.",
    kind: "table",
    group: "Registers",
    href: "/purchases/register",
  },
  {
    id: "stock-summary",
    name: "Stock summary",
    description: "What you hold, what it is worth and what moved.",
    kind: "table",
    group: "Registers",
  },
  {
    id: "stock-by-godown",
    name: "Stock by godown",
    description: "Closing inventory quantities and value split per warehouse.",
    kind: "table",
    group: "Registers",
  },
  {
    id: "stock-aging",
    name: "Stock aging",
    description: "On-hand stock age buckets (0-30, 31-60, 61-90, 90+ days).",
    kind: "table",
    group: "Registers",
  },
  {
    id: "stock-movement-register",
    name: "Stock movements",
    description: "Chronological inventory inflows and outflows across godowns.",
    kind: "table",
    group: "Registers",
  },
  {
    id: "batch-expiry",
    name: "Batch & expiry",
    description:
      "Batch-wise stock balance, expiry dates, and near-expiry alerts.",
    kind: "table",
    group: "Registers",
  },
  {
    id: "pending-pos",
    name: "Pending purchase orders",
    description:
      "Approved and partially received purchase orders awaiting goods receipt.",
    kind: "table",
    group: "Registers",
  },
  {
    id: "pending-grns",
    name: "Pending GRNs (unbilled)",
    description: "Goods received into stock awaiting supplier purchase bills.",
    kind: "table",
    group: "Registers",
  },
  {
    id: "po-grn-bill-variance",
    name: "3-way match & variance",
    description:
      "Quantity and rate variances across Purchase Orders, GRNs, and Bills.",
    kind: "table",
    group: "Registers",
  },
  {
    id: "supplier-delivery-performance",
    name: "Supplier delivery performance",
    description:
      "On-time deliveries, average delay days, and rejection rates by supplier.",
    kind: "table",
    group: "Registers",
  },
  {
    id: "gstr-1-return",
    name: "GSTR-1 Outward Supplies",
    description:
      "B2B, B2C, credit/debit notes, and HSN summary ready for GST JSON export.",
    kind: "table",
    group: "GST & Tax",
    href: "/gst",
  },
  {
    id: "gstr-3b-summary",
    name: "GSTR-3B Summary & ITC",
    description:
      "Output GST liability offset against eligible input tax credit (ITC).",
    kind: "table",
    group: "GST & Tax",
    href: "/gst/export",
  },
  {
    id: "e-invoice-register",
    name: "E-Invoice & E-Way Register",
    description: "IRN status, signed QR codes, and e-way bill tracking.",
    kind: "table",
    group: "GST & Tax",
    href: "/gst/e-invoices",
  },
  {
    id: "tds-tcs-register",
    name: "TDS & TCS Register",
    description:
      "Payable & receivable statutory deductions under ITA 2025 Sec. 393 & 394 with PAN checks.",
    kind: "table",
    group: "GST & Tax",
    href: "/gst/tds-tcs",
  },
  {
    id: "report-studio",
    name: "Report Studio (Visual & Guarded SQL)",
    description:
      "Drag-free visual query builder and read-only PostgreSQL SQL studio across curated reporting views.",
    kind: "bar",
    group: "AI & Enterprise",
    href: "/reports/studio",
  },
  {
    id: "ai-saved-reports",
    name: "AI Saved Reports",
    description:
      "Live-refreshing custom financial and operational reports generated by Scout.",
    kind: "bar",
    group: "AI & Enterprise",
    href: "/reports/ai",
  },
  {
    id: "consolidated-portfolio",
    name: "Multi-Company Consolidated View",
    description:
      "Side-by-side revenue, profit, and cash across all businesses you own.",
    kind: "table",
    group: "AI & Enterprise",
    href: "/portfolio",
  },
  {
    id: "cost-profit-centres",
    name: "Cost & profit suite",
    description:
      "Unified Profit Centre P&L, Cost Centre drilldown, Allocation Matrix & Audit.",
    kind: "table",
    group: "Cost & Profit Centres",
    href: "/reports/cost-profit-centres",
    cpcOnly: true,
  },
  {
    id: "cc-summary",
    name: "Cost centre summary",
    description:
      "Hierarchy rollup of direct costs and allocated overheads per cost centre.",
    kind: "table",
    group: "Cost & Profit Centres",
    cpcOnly: true,
  },
  {
    id: "cc-pnl",
    name: "Cost centre P&L",
    description: "Income and expenses by ledger for selected cost centres.",
    kind: "bar",
    group: "Cost & Profit Centres",
    cpcOnly: true,
  },
  {
    id: "cc-breakup",
    name: "Cost centre breakup",
    description:
      "Matrix of cost centres across account groups and spend heads.",
    kind: "table",
    group: "Cost & Profit Centres",
    cpcOnly: true,
  },
  {
    id: "cc-voucher-register",
    name: "Cost centre voucher register",
    description: "Every posting line and split share tagged to a cost centre.",
    kind: "table",
    group: "Cost & Profit Centres",
    cpcOnly: true,
  },
  {
    id: "pc-pnl",
    name: "Profit centre P&L",
    description: "Branch/segment Revenue, COGS, Gross Margin, OpEx, and EBIT.",
    kind: "bar",
    group: "Cost & Profit Centres",
    cpcOnly: true,
  },
  {
    id: "pc-comparison",
    name: "Branch / profit centre comparison",
    description: "Side-by-side branch profitability and margin comparison.",
    kind: "bar",
    group: "Cost & Profit Centres",
    cpcOnly: true,
  },
  {
    id: "pc-breakup",
    name: "Profit centre breakup",
    description:
      "Account group revenue and expense breakdown per profit centre.",
    kind: "table",
    group: "Cost & Profit Centres",
    cpcOnly: true,
  },
  {
    id: "pc-cc-cross",
    name: "Profit x Cost centre matrix",
    description:
      "Cross-tabulation of cost centres operating inside each profit centre.",
    kind: "table",
    group: "Cost & Profit Centres",
    cpcOnly: true,
  },
  {
    id: "cpc-unallocated",
    name: "Unallocated entries",
    description: "P&L entries missing a cost centre or profit centre tag.",
    kind: "table",
    group: "Cost & Profit Centres",
    cpcOnly: true,
  },
  {
    id: "cpc-gl-reconciliation",
    name: "CPC vs GL reconciliation",
    description:
      "Mathematical proof that centres + unallocated equal GL P&L exactly.",
    kind: "table",
    group: "Cost & Profit Centres",
    cpcOnly: true,
  },
];
