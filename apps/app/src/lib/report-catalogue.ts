/**
 * The reports V1 ships, in sidebar order. These are product definitions, not
 * data: favourites and recently viewed are per user and live in the browser.
 * Each id is a route under `/reports`.
 */
export type ReportKind = "trend" | "table" | "bar";

export type ReportGroup = "Statements" | "Books" | "Money owed" | "Registers";

export type ReportDefinition = {
  id: string;
  name: string;
  description: string;
  kind: ReportKind;
  group: ReportGroup;
};

export const reportGroups: ReportGroup[] = [
  "Statements",
  "Books",
  "Money owed",
  "Registers",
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
  },
  {
    id: "purchase-register",
    name: "Purchase register",
    description: "Purchase bills in date order for the period.",
    kind: "table",
    group: "Registers",
  },
  {
    id: "stock-summary",
    name: "Stock summary",
    description: "What you hold, what it is worth and what moved.",
    kind: "table",
    group: "Registers",
  },
];
