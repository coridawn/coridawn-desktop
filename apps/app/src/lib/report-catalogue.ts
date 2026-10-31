/**
 * The reports V1 ships, in sidebar order. These are product definitions, not
 * data: no dates, authors or favourites, because nothing stores them yet.
 * Lane C turns each id into a route under `/reports`.
 */
export type ReportKind = "trend" | "table" | "bar";

export type ReportDefinition = {
  id: string;
  name: string;
  description: string;
  kind: ReportKind;
};

export const reportCatalogue: ReportDefinition[] = [
  {
    id: "day-book",
    name: "Day book",
    description: "Every voucher posted in a period, in entry order.",
    kind: "table",
  },
  {
    id: "trial-balance",
    name: "Trial balance",
    description: "Closing balances of all ledgers; debits equal credits.",
    kind: "table",
  },
  {
    id: "profit-loss",
    name: "Profit & loss",
    description: "Income and expenses for the selected period.",
    kind: "bar",
  },
  {
    id: "balance-sheet",
    name: "Balance sheet",
    description: "Assets, liabilities and capital on a date.",
    kind: "bar",
  },
  {
    id: "ledger",
    name: "Ledger",
    description: "One account's entries with a running balance.",
    kind: "table",
  },
  {
    id: "cash-bank",
    name: "Cash and bank book",
    description: "Money in and out of cash and bank ledgers.",
    kind: "trend",
  },
  {
    id: "receivables",
    name: "Receivables",
    description: "Unpaid sales invoices by customer and age.",
    kind: "table",
  },
  {
    id: "payables",
    name: "Payables",
    description: "Unpaid purchase bills by supplier and age.",
    kind: "table",
  },
  {
    id: "sales-register",
    name: "Sales register",
    description: "Sales invoices in date order for the period.",
    kind: "table",
  },
  {
    id: "purchase-register",
    name: "Purchase register",
    description: "Purchase bills in date order for the period.",
    kind: "table",
  },
];
