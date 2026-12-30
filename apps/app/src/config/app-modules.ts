import type { ModuleBadgeId } from "@coridawn/ui";
import type { NavIconName } from "./nav-manifest";
import type { WorkspaceMode } from "@/components/shell/workspace-mode";

export interface AppModuleNavItem {
  id: string;
  title: string;
  href: string;
  icon: NavIconName;
  /** Optional hidden flag when Founder mode hides advanced statutory/controlling views */
  advanced?: boolean;
  /** Optional tenant Cost & Profit Centres gate */
  cpcOnly?: boolean;
  /** Prefix matchers in addition to href */
  matchers?: string[];
}

export interface AppModuleGroup {
  id: string;
  heading?: string;
  items: AppModuleNavItem[];
}

export interface AppModuleDef {
  id: ModuleBadgeId;
  title: string;
  shortLabel: string;
  overviewHref: string;
  description: string;
  /** Route prefixes owned by this module (excluding exact equality quirks handled in resolveActiveAppModule) */
  routePrefixes: string[];
  groups: AppModuleGroup[];
}

export const ALL_MODULE_IDS: readonly ModuleBadgeId[] = [
  "accounting",
  "sales",
  "purchases",
  "parties",
  "inventory",
  "banking",
  "gst",
  "reports",
  "controlling",
  "automations",
  "assets-bom",
  "import-capture",
] as const;

export const DEFAULT_PINNED_BY_MODE: Record<WorkspaceMode, ModuleBadgeId[]> = {
  founder: ["sales", "purchases", "accounting", "inventory"],
  ca_pro: ["sales", "purchases", "accounting", "inventory", "gst"],
};

export const HOME_PILL_ORDER_BY_MODE: Record<WorkspaceMode, ModuleBadgeId[]> = {
  founder: [
    "sales",
    "purchases",
    "accounting",
    "parties",
    "inventory",
    "banking",
    "gst",
    "reports",
  ],
  ca_pro: [
    "accounting",
    "purchases",
    "sales",
    "gst",
    "reports",
    "parties",
    "inventory",
    "banking",
  ],
};

export const MAX_PINNED_MODULES = 5;

export const APP_MODULES: readonly AppModuleDef[] = [
  {
    id: "accounting",
    title: "Accounting",
    shortLabel: "Accounting",
    overviewHref: "/vouchers",
    description:
      "Vouchers, Day Book, Chart of Accounts, Audit Trail & Approvals.",
    routePrefixes: [
      "/vouchers",
      "/accounts",
      "/books/accounts",
      "/money/chart-of-accounts",
      "/activity",
      "/approvals",
      "/integrations",
      "/work",
    ],
    groups: [
      {
        id: "books",
        heading: "Books & Ledgers",
        items: [
          {
            id: "accounting.entries",
            title: "All transactions",
            href: "/vouchers",
            icon: "calculator",
          },
          {
            id: "accounting.day-book",
            title: "Day Book",
            href: "/reports/day-book",
            icon: "clipboard",
          },
          {
            id: "accounting.accounts",
            title: "Chart of accounts",
            href: "/accounts",
            icon: "accounts",
            matchers: ["/books/accounts", "/money/chart-of-accounts"],
          },
          {
            id: "accounting.activity",
            title: "Audit trail",
            href: "/activity",
            icon: "activity",
          },
          {
            id: "accounting.approvals",
            title: "Approvals",
            href: "/approvals",
            icon: "clipboard",
          },
        ],
      },
      {
        id: "connected",
        heading: "Workspace",
        items: [
          {
            id: "accounting.integrations",
            title: "Integrations",
            href: "/integrations",
            icon: "arrow-left-right",
          },
          {
            id: "accounting.work",
            title: "Work Hub",
            href: "/work",
            icon: "briefcase",
          },
        ],
      },
    ],
  },
  {
    id: "sales",
    title: "Sales & Billing",
    shortLabel: "Sales",
    overviewHref: "/sales/invoices",
    description: "Invoices, Quotations, Orders, Delivery Challans & Receipts.",
    routePrefixes: ["/sales"],
    groups: [
      {
        id: "transactions",
        heading: "Transactions",
        items: [
          {
            id: "sales.invoices",
            title: "Invoices",
            href: "/sales/invoices",
            icon: "file-text",
          },
          {
            id: "sales.quotations",
            title: "Quotations",
            href: "/sales/quotations",
            icon: "clipboard",
          },
          {
            id: "sales.orders",
            title: "Sales orders",
            href: "/sales/orders",
            icon: "cart",
          },
          {
            id: "sales.deliveries",
            title: "Delivery notes",
            href: "/sales/deliveries",
            icon: "truck",
          },
          {
            id: "sales.receipts",
            title: "Payments received",
            href: "/sales/payments-received",
            icon: "money-in",
          },
          {
            id: "sales.credit-notes",
            title: "Credit notes",
            href: "/sales/credit-notes",
            icon: "receipt",
          },
        ],
      },
      {
        id: "customers",
        heading: "Customers & Books",
        items: [
          {
            id: "sales.customers",
            title: "Customers",
            href: "/sales/customers",
            icon: "user",
          },
          {
            id: "sales.settle",
            title: "Settle bills",
            href: "/sales/settle",
            icon: "repeat",
          },
          {
            id: "sales.register",
            title: "Sales register",
            href: "/sales/register",
            icon: "table",
          },
        ],
      },
    ],
  },
  {
    id: "purchases",
    title: "Purchases & Bills",
    shortLabel: "Purchases",
    overviewHref: "/purchases/bills",
    description: "Vendor Bills, Purchase Orders, GRN, Payments & 3-Way Match.",
    routePrefixes: ["/purchases"],
    groups: [
      {
        id: "transactions",
        heading: "Transactions",
        items: [
          {
            id: "purchases.bills",
            title: "Bills",
            href: "/purchases/bills",
            icon: "file-text",
          },
          {
            id: "purchases.orders",
            title: "Purchase orders",
            href: "/purchases/orders",
            icon: "clipboard",
          },
          {
            id: "purchases.grn",
            title: "Goods receipts (GRN)",
            href: "/purchases/grn",
            icon: "delivery-box",
          },
          {
            id: "purchases.payments",
            title: "Payments made",
            href: "/purchases/payments-made",
            icon: "money-out",
          },
          {
            id: "purchases.debit-notes",
            title: "Debit notes",
            href: "/purchases/debit-notes",
            icon: "undo",
          },
        ],
      },
      {
        id: "suppliers",
        heading: "Suppliers & Review",
        items: [
          {
            id: "purchases.suppliers",
            title: "Suppliers",
            href: "/purchases/suppliers",
            icon: "parties",
          },
          {
            id: "purchases.settle",
            title: "Settle bills",
            href: "/purchases/settle",
            icon: "repeat",
          },
          {
            id: "purchases.three-way-match",
            title: "3-way match",
            href: "/purchases/three-way-match",
            icon: "clipboard",
          },
          {
            id: "purchases.register",
            title: "Purchase register",
            href: "/purchases/register",
            icon: "table",
          },
        ],
      },
    ],
  },
  {
    id: "parties",
    title: "Parties",
    shortLabel: "Parties",
    overviewHref: "/parties",
    description: "Unified Customers, Suppliers, Receivables & Payables Hub.",
    routePrefixes: [
      "/parties",
      "/reports/receivables",
      "/reports/payables",
      "/reports/billwise",
    ],
    groups: [
      {
        id: "directory",
        heading: "Directory",
        items: [
          {
            id: "parties.all",
            title: "All parties",
            href: "/parties",
            icon: "parties",
          },
          {
            id: "parties.customers",
            title: "Customers",
            href: "/sales/customers",
            icon: "user",
          },
          {
            id: "parties.suppliers",
            title: "Suppliers",
            href: "/purchases/suppliers",
            icon: "parties",
          },
        ],
      },
      {
        id: "outstandings",
        heading: "Outstandings",
        items: [
          {
            id: "parties.receivables",
            title: "Receivables",
            href: "/reports/receivables",
            icon: "money-in",
          },
          {
            id: "parties.payables",
            title: "Payables",
            href: "/reports/payables",
            icon: "money-out",
          },
          {
            id: "parties.billwise",
            title: "Bill-wise ageing",
            href: "/reports/billwise",
            icon: "clock",
          },
        ],
      },
    ],
  },
  {
    id: "inventory",
    title: "Inventory",
    shortLabel: "Inventory",
    overviewHref: "/items",
    description:
      "Items, Stock Levels, Batch & Expiry, Units, Categories & Godowns.",
    routePrefixes: ["/items", "/stock", "/inventory"],
    groups: [
      {
        id: "stock",
        heading: "Stock",
        items: [
          {
            id: "inventory.items",
            title: "Items",
            href: "/items",
            icon: "items",
          },
          {
            id: "inventory.stock",
            title: "Stock summary",
            href: "/stock",
            icon: "store",
          },
          {
            id: "inventory.batches",
            title: "Batch & expiry",
            href: "/inventory/batches",
            icon: "clock",
          },
        ],
      },
      {
        id: "masters",
        heading: "Masters",
        items: [
          {
            id: "inventory.units",
            title: "Units",
            href: "/inventory/units",
            icon: "sliders",
          },
          {
            id: "inventory.groups",
            title: "Stock groups",
            href: "/inventory/groups",
            icon: "boxes",
          },
          {
            id: "inventory.categories",
            title: "Categories",
            href: "/inventory/categories",
            icon: "tag",
          },
          {
            id: "inventory.godowns",
            title: "Godowns",
            href: "/inventory/godowns",
            icon: "building",
          },
        ],
      },
    ],
  },
  {
    id: "banking",
    title: "Banking",
    shortLabel: "Banking",
    overviewHref: "/banking",
    description:
      "Bank Accounts, Statement Reconciliation & Cash Flow Forecast.",
    routePrefixes: ["/banking", "/reports/cash-bank"],
    groups: [
      {
        id: "cash-bank",
        heading: "Cash & Bank",
        items: [
          {
            id: "banking.overview",
            title: "Bank accounts",
            href: "/banking",
            icon: "banking",
          },
          {
            id: "banking.reconcile",
            title: "Reconciliation",
            href: "/banking/reconcile",
            icon: "repeat",
          },
          {
            id: "banking.cashflow",
            title: "Cash flow forecast",
            href: "/banking/cashflow",
            icon: "wallet",
          },
          {
            id: "banking.register",
            title: "Cash & bank book",
            href: "/reports/cash-bank",
            icon: "table",
          },
        ],
      },
    ],
  },
  {
    id: "gst",
    title: "GST & Tax",
    shortLabel: "GST",
    overviewHref: "/gst",
    description: "GSTR-1/2B/3B, e-Invoice, e-Way Bill, HSN & TDS/TCS.",
    routePrefixes: ["/gst"],
    groups: [
      {
        id: "returns",
        heading: "Returns & E-Docs",
        items: [
          {
            id: "gst.overview",
            title: "GST hub",
            href: "/gst",
            icon: "gst",
          },
          {
            id: "gst.gstr1",
            title: "GSTR-1",
            href: "/gst?tab=gstr1",
            icon: "file-text",
          },
          {
            id: "gst.gstr2b",
            title: "GSTR-2B",
            href: "/gst?tab=gstr2b",
            icon: "repeat",
          },
          {
            id: "gst.gstr3b",
            title: "GSTR-3B",
            href: "/gst?tab=gstr3b",
            icon: "clipboard",
          },
          {
            id: "gst.e-invoices",
            title: "e-Invoices & e-Way",
            href: "/gst/e-invoices",
            icon: "truck",
          },
        ],
      },
      {
        id: "compliance",
        heading: "Compliance",
        items: [
          {
            id: "gst.compliance",
            title: "Compliance & filings",
            href: "/gst/compliance",
            icon: "gst",
          },
          {
            id: "gst.tds-tcs",
            title: "TDS & TCS",
            href: "/gst/tds-tcs",
            icon: "calculator",
          },
          {
            id: "gst.rates",
            title: "GST tax rates",
            href: "/gst/rates",
            icon: "tag",
          },
          {
            id: "gst.settings",
            title: "GST settings",
            href: "/gst/settings",
            icon: "sliders",
          },
        ],
      },
    ],
  },
  {
    id: "reports",
    title: "Reports",
    shortLabel: "Reports",
    overviewHref: "/reports",
    description:
      "Financial Statements, Registers, Outstandings & Live Analytics.",
    routePrefixes: ["/reports", "/analytics"],
    groups: [
      {
        id: "statements",
        heading: "Final Accounts",
        items: [
          {
            id: "reports.overview",
            title: "All reports",
            href: "/reports",
            icon: "reports",
          },
          {
            id: "reports.balance-sheet",
            title: "Balance Sheet",
            href: "/reports/balance-sheet",
            icon: "briefcase",
          },
          {
            id: "reports.pnl",
            title: "Trading & P&L",
            href: "/reports/profit-loss",
            icon: "reports",
          },
          {
            id: "reports.trial-balance",
            title: "Trial Balance",
            href: "/reports/trial-balance",
            icon: "calculator",
          },
          {
            id: "reports.cash-flow",
            title: "Cash Flow",
            href: "/reports/cash-flow",
            icon: "wallet",
          },
          {
            id: "reports.ratios",
            title: "Ratio Analysis",
            href: "/reports/ratio-analysis",
            icon: "activity",
          },
        ],
      },
      {
        id: "books-analytics",
        heading: "Books & Analytics",
        items: [
          {
            id: "reports.ledger",
            title: "Ledger",
            href: "/reports/ledger",
            icon: "accounts",
          },
          {
            id: "reports.sales-reg",
            title: "Sales Register",
            href: "/reports/sales-register",
            icon: "sales",
          },
          {
            id: "reports.purchase-reg",
            title: "Purchase Register",
            href: "/reports/purchase-register",
            icon: "purchases",
          },
          {
            id: "reports.analytics",
            title: "Analytics dashboard",
            href: "/analytics",
            icon: "dashboard",
          },
          {
            id: "reports.exceptions",
            title: "Exception reports",
            href: "/reports/exceptions",
            icon: "activity",
          },
          {
            id: "reports.studio",
            title: "Report Studio",
            href: "/reports/studio",
            icon: "sparkles",
          },
        ],
      },
    ],
  },
  {
    id: "controlling",
    title: "Cost & Profit",
    shortLabel: "Control",
    overviewHref: "/accounting/cost-centres",
    description:
      "Cost Centres, Profit Centres, Budgets & Overhead Allocations.",
    routePrefixes: [
      "/accounting/cost-centres",
      "/accounting/profit-centres",
      "/accounting/budgets",
      "/accounting/cost-allocation",
      "/reports/needs-allocation",
      "/reports/cost-profit-centres",
      "/reports/consolidation",
    ],
    groups: [
      {
        id: "centres",
        heading: "Centres & Budgets",
        items: [
          {
            id: "controlling.cost-centres",
            title: "Cost centres",
            href: "/accounting/cost-centres",
            icon: "building",
          },
          {
            id: "controlling.profit-centres",
            title: "Profit centres",
            href: "/accounting/profit-centres",
            icon: "store",
          },
          {
            id: "controlling.budgets",
            title: "Budgets",
            href: "/accounting/budgets",
            icon: "wallet",
          },
          {
            id: "controlling.wizard",
            title: "Setup wizard",
            href: "/accounting/cost-centres/wizard",
            icon: "sliders",
          },
        ],
      },
      {
        id: "allocations",
        heading: "Allocations & Reports",
        items: [
          {
            id: "controlling.cost-allocation",
            title: "Cost allocation",
            href: "/accounting/cost-allocation",
            icon: "arrow-left-right",
          },
          {
            id: "controlling.needs-allocation",
            title: "Needs allocation",
            href: "/reports/needs-allocation",
            icon: "clipboard",
          },
          {
            id: "controlling.cpc-reports",
            title: "Cost & profit reports",
            href: "/reports/cost-profit-centres",
            icon: "reports",
          },
          {
            id: "controlling.consolidation",
            title: "Consolidation",
            href: "/reports/consolidation",
            icon: "building",
          },
        ],
      },
    ],
  },
  {
    id: "automations",
    title: "Automations",
    shortLabel: "Automate",
    overviewHref: "/automation",
    description:
      "Scheduled Rules, Scout AI Workflows & Multi-Company Portfolio.",
    routePrefixes: ["/automation", "/assistant", "/reports/ai", "/portfolio"],
    groups: [
      {
        id: "workflows",
        heading: "Workflows & AI",
        items: [
          {
            id: "automations.rules",
            title: "Automation rules",
            href: "/automation",
            icon: "automation",
          },
          {
            id: "automations.scout",
            title: "Scout AI assistant",
            href: "/assistant",
            icon: "sparkles",
          },
          {
            id: "automations.ai-reports",
            title: "AI reports",
            href: "/reports/ai",
            icon: "reports",
          },
          {
            id: "automations.portfolio",
            title: "Multi-company portfolio",
            href: "/portfolio",
            icon: "briefcase",
          },
        ],
      },
    ],
  },
  {
    id: "assets-bom",
    title: "Assets & BOM",
    shortLabel: "Assets",
    overviewHref: "/accounting/fixed-assets",
    description:
      "Fixed Assets, Depreciation, Amortization & Bill of Materials.",
    routePrefixes: [
      "/accounting/fixed-assets",
      "/accounting/amortization",
      "/manufacturing",
    ],
    groups: [
      {
        id: "assets-production",
        heading: "Assets & Production",
        items: [
          {
            id: "assets-bom.fixed-assets",
            title: "Fixed assets",
            href: "/accounting/fixed-assets",
            icon: "building",
          },
          {
            id: "assets-bom.amortization",
            title: "Amortization",
            href: "/accounting/amortization",
            icon: "repeat",
          },
          {
            id: "assets-bom.manufacturing",
            title: "Bill of materials",
            href: "/manufacturing",
            icon: "boxes",
          },
        ],
      },
    ],
  },
  {
    id: "import-capture",
    title: "Import & Capture",
    shortLabel: "Import",
    overviewHref: "/capture/inbox",
    description: "OCR Bill Capture Inbox, Tally XML & Bulk Data Imports.",
    routePrefixes: ["/capture", "/import", "/imports"],
    groups: [
      {
        id: "inbound",
        heading: "Inbound Data",
        items: [
          {
            id: "import-capture.inbox",
            title: "Capture inbox",
            href: "/capture/inbox",
            icon: "imports",
          },
          {
            id: "import-capture.import",
            title: "Import data",
            href: "/import",
            icon: "imports",
          },
          {
            id: "import-capture.history",
            title: "Import history",
            href: "/imports",
            icon: "table",
          },
        ],
      },
    ],
  },
] as const;

export const APP_MODULE_BY_ID: ReadonlyMap<ModuleBadgeId, AppModuleDef> =
  new Map(APP_MODULES.map((m) => [m.id, m]));

export interface QuickCreateColumn {
  id: string;
  heading: string;
  module: ModuleBadgeId;
  items: ReadonlyArray<{
    id: string;
    label: string;
    href: string;
    icon: NavIconName;
  }>;
}

export const QUICK_CREATE_COLUMNS: readonly QuickCreateColumn[] = [
  {
    id: "customers-sales",
    heading: "Customers & Sales",
    module: "sales",
    items: [
      {
        id: "qc.invoice",
        label: "Sales Invoice",
        href: "/sales/invoices/new",
        icon: "file-text",
      },
      {
        id: "qc.quotation",
        label: "Quotation / Estimate",
        href: "/sales/quotations",
        icon: "clipboard",
      },
      {
        id: "qc.sales-order",
        label: "Sales Order",
        href: "/sales/orders",
        icon: "cart",
      },
      {
        id: "qc.delivery-challan",
        label: "Delivery Challan",
        href: "/sales/deliveries",
        icon: "truck",
      },
      {
        id: "qc.receipt",
        label: "Receipt (Money In)",
        href: "/sales/payments-received/new",
        icon: "money-in",
      },
      {
        id: "qc.credit-note",
        label: "Credit Note",
        href: "/sales/credit-notes/new",
        icon: "receipt",
      },
    ],
  },
  {
    id: "suppliers-purchases",
    heading: "Suppliers & Purchases",
    module: "purchases",
    items: [
      {
        id: "qc.bill",
        label: "Purchase Bill",
        href: "/purchases/bills/new",
        icon: "file-text",
      },
      {
        id: "qc.purchase-order",
        label: "Purchase Order",
        href: "/purchases/orders/new",
        icon: "clipboard",
      },
      {
        id: "qc.grn",
        label: "Goods Receipt (GRN)",
        href: "/purchases/grn/new",
        icon: "delivery-box",
      },
      {
        id: "qc.payment",
        label: "Payment (Money Out)",
        href: "/purchases/payments-made/new",
        icon: "money-out",
      },
      {
        id: "qc.debit-note",
        label: "Debit Note",
        href: "/purchases/debit-notes/new",
        icon: "undo",
      },
    ],
  },
  {
    id: "books-masters",
    heading: "Books & Masters",
    module: "accounting",
    items: [
      {
        id: "qc.journal",
        label: "Journal Entry",
        href: "/vouchers/new?flow=adjustment",
        icon: "calculator",
      },
      {
        id: "qc.contra",
        label: "Contra / Transfer",
        href: "/vouchers/new?flow=transfer",
        icon: "arrow-left-right",
      },
      {
        id: "qc.item",
        label: "Stock Item",
        href: "/items/new",
        icon: "items",
      },
      {
        id: "qc.party",
        label: "Customer / Supplier",
        href: "/sales/customers?new=1",
        icon: "parties",
      },
      {
        id: "qc.capture",
        label: "Capture / Scan Bill",
        href: "/capture/inbox",
        icon: "imports",
      },
    ],
  },
] as const;

export interface DefaultBookmarkItem {
  id: string;
  label: string;
  href: string;
  icon: NavIconName;
}

export const DEFAULT_BOOKMARKS: readonly DefaultBookmarkItem[] = [
  {
    id: "default.invoices",
    label: "Invoices",
    href: "/sales/invoices",
    icon: "file-text",
  },
  {
    id: "default.bills",
    label: "Purchase Bills",
    href: "/purchases/bills",
    icon: "file-text",
  },
  {
    id: "default.balance-sheet",
    label: "Balance Sheet",
    href: "/reports/balance-sheet",
    icon: "briefcase",
  },
  {
    id: "default.gstr3b",
    label: "GSTR-3B",
    href: "/gst?tab=gstr3b",
    icon: "gst",
  },
] as const;

/** Compact 2-column groups specifically for the hover flyout on Reports so it never spans the screen. */
export const REPORTS_RAIL_FLYOUT_GROUPS: readonly AppModuleGroup[] = [
  {
    id: "final-accounts",
    heading: "Final Accounts",
    items: [
      {
        id: "rf.balance-sheet",
        title: "Balance Sheet",
        href: "/reports/balance-sheet",
        icon: "briefcase",
      },
      {
        id: "rf.pnl",
        title: "Trading & P&L",
        href: "/reports/profit-loss",
        icon: "reports",
      },
      {
        id: "rf.trial-balance",
        title: "Trial Balance",
        href: "/reports/trial-balance",
        icon: "calculator",
      },
      {
        id: "rf.cash-flow",
        title: "Cash Flow",
        href: "/reports/cash-flow",
        icon: "wallet",
      },
      {
        id: "rf.ratios",
        title: "Ratio Analysis",
        href: "/reports/ratio-analysis",
        icon: "activity",
      },
    ],
  },
  {
    id: "books-registers",
    heading: "Registers & Analytics",
    items: [
      {
        id: "rf.day-book",
        title: "Day Book",
        href: "/reports/day-book",
        icon: "clipboard",
      },
      {
        id: "rf.ledger",
        title: "Ledger",
        href: "/reports/ledger",
        icon: "accounts",
      },
      {
        id: "rf.sales-reg",
        title: "Sales Register",
        href: "/reports/sales-register",
        icon: "sales",
      },
      {
        id: "rf.purchase-reg",
        title: "Purchase Register",
        href: "/reports/purchase-register",
        icon: "purchases",
      },
      {
        id: "rf.analytics",
        title: "Analytics Dashboard",
        href: "/analytics",
        icon: "dashboard",
      },
    ],
  },
] as const;

function matchesPrefix(pathname: string, prefix: string): boolean {
  if (pathname === prefix) return true;
  return pathname.startsWith(`${prefix}/`);
}

/**
 * Resolves the canonical 12-module owner for any company-stripped pathname.
 * Returns null on Home ("/", "/dashboard") and Settings ("/settings/*") so
 * Home keeps the Secondary Sidebar closed and Settings uses its dedicated nav.
 */
export function resolveActiveAppModule(pathname: string): ModuleBadgeId | null {
  const clean = (pathname.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";
  if (
    clean === "/" ||
    clean === "/dashboard" ||
    clean.startsWith("/settings")
  ) {
    return null;
  }

  // Specific multi-segment subroutes take priority over broad module roots
  let bestMatch: { id: ModuleBadgeId; len: number } | null = null;
  for (const mod of APP_MODULES) {
    for (const prefix of mod.routePrefixes) {
      if (!matchesPrefix(clean, prefix)) continue;
      if (!bestMatch || prefix.length > bestMatch.len) {
        bestMatch = { id: mod.id, len: prefix.length };
      }
    }
  }
  return bestMatch?.id ?? null;
}

export function getPinnedModulesForMode(
  mode: WorkspaceMode,
  pinnedByMode?: Partial<Record<WorkspaceMode, ModuleBadgeId[]>>,
): ModuleBadgeId[] {
  const custom = pinnedByMode?.[mode];
  if (Array.isArray(custom) && custom.length > 0) {
    const valid = custom.filter((id) => APP_MODULE_BY_ID.has(id));
    if (valid.length > 0) return valid.slice(0, MAX_PINNED_MODULES);
  }
  return [...DEFAULT_PINNED_BY_MODE[mode]];
}
