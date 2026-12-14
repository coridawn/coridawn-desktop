/**
 * Typed Software Atlas & Route Context Registry (`packages/ai/src/knowledge/app-atlas.ts`)
 *
 * Maps every Coridawn workspace route, navigation group, keyboard shortcut,
 * and accounting workflow so Scout stays strictly grounded in real software pages.
 */

import { isUuidLike, stripUuidsFromText } from "../sanitizer";

export type AppNavSection =
  "primary" | "business" | "books" | "system" | "studio";

export type AppModuleId =
  | "home"
  | "dashboard"
  | "vouchers"
  | "voucher_studio"
  | "banking"
  | "parties"
  | "items"
  | "stock"
  | "reports"
  | "gst"
  | "automation"
  | "accounts"
  | "imports"
  | "activity"
  | "assistant"
  | "settings"
  | "billing"
  | "portfolio";

export interface AppRouteAtlasEntry {
  route: string;
  title: string;
  module: AppModuleId;
  navSection: AppNavSection;
  description: string;
  workflows: string[];
  shortcuts?: string[];
  aliases: string[];
}

export interface PageFieldEntry {
  label: string;
  value: string;
}

export interface PageTableRowEntry {
  id: string;
  label: string;
  meta?: string;
  cells?: Record<string, string>;
}

export interface PageContextSnapshot {
  pathname: string;
  query?: string;
  pageTitle: string;
  module: AppModuleId | string;
  activeEntity?: {
    kind:
      "voucher" | "party" | "item" | "report" | "account" | "settings" | string;
    name: string;
    code?: string;
  };
  visibleSummary?: Record<string, string | number>;
  activeFields?: PageFieldEntry[];
  visibleTableRows?: PageTableRowEntry[];
  alerts?: string[];
  screenHighlights?: string[];
}

export const KEYBOARD_SHORTCUTS = [
  {
    keys: "Ctrl + K / Cmd + K",
    action: "Open Command Palette / Global Search",
  },
  { keys: "Ctrl + B / Cmd + B", action: "Toggle Sidebar Collapse" },
  {
    keys: "Ctrl + J / Cmd + J or Ctrl + /",
    action: "Open or Close Scout Assistant Panel",
  },
  { keys: "Ctrl + S / Cmd + S", action: "Save Entry in Voucher Studio" },
  { keys: "Alt + A", action: "Add Line Item in Voucher Studio" },
] as const;

export const APP_ROUTE_ATLAS: AppRouteAtlasEntry[] = [
  {
    route: "/",
    title: "Home",
    module: "home",
    navSection: "primary",
    description:
      "Daily business launchpad with setup checklist, quick stats, and quick actions.",
    workflows: [
      "Review daily cash & sales",
      "Check pending setup tasks",
      "Start a new invoice or bill",
    ],
    aliases: ["home", "launchpad", "start", "main"],
  },
  {
    route: "/dashboard",
    title: "Business Overview",
    module: "dashboard",
    navSection: "business",
    description:
      "Executive KPI dashboard with period comparisons, sales, expenses, receivables, and payables.",
    workflows: [
      "Compare this month vs last month",
      "Analyze cash & bank balance",
      "Drill down into KPIs",
    ],
    aliases: ["overview", "dashboard", "kpi", "metrics", "performance"],
  },
  {
    route: "/vouchers",
    title: "All Entries",
    module: "vouchers",
    navSection: "books",
    description:
      "Complete transaction day book across Sales, Purchases, Receipts, Payments, Journals, and Notes.",
    workflows: [
      "Filter entries by status or date",
      "Inspect voucher totals",
      "Export transactions",
    ],
    aliases: [
      "vouchers",
      "entries",
      "day book",
      "transactions",
      "invoices",
      "bills",
    ],
  },
  {
    route: "/vouchers?type=sales",
    title: "Sales",
    module: "vouchers",
    navSection: "primary",
    description:
      "Customer tax invoices, credit notes, estimates, and outward revenue register.",
    workflows: [
      "Track unpaid sales invoices",
      "Filter by customer",
      "Create new tax invoice",
    ],
    aliases: ["sales", "invoices", "selling", "revenue", "credit notes"],
  },
  {
    route: "/vouchers?type=purchases",
    title: "Purchases",
    module: "vouchers",
    navSection: "primary",
    description:
      "Supplier purchase bills, debit notes, and input tax credit (ITC) tracking.",
    workflows: [
      "Track supplier bills due",
      "Verify purchase GST",
      "Record new supplier bill",
    ],
    aliases: ["purchases", "bills", "expenses", "vendor bills", "debit notes"],
  },
  {
    route: "/purchases/orders",
    title: "Purchase Orders",
    module: "vouchers",
    navSection: "primary",
    description:
      "Create, approve, and track Purchase Orders and pending supplier deliveries.",
    workflows: [
      "Create Purchase Order",
      "Approve PO above threshold",
      "Receive GRN against PO",
    ],
    aliases: [
      "purchase orders",
      "po",
      "open pos",
      "pending po",
      "order supplier",
    ],
  },
  {
    route: "/purchases/grn",
    title: "Goods Receipt Notes (GRN)",
    module: "vouchers",
    navSection: "primary",
    description:
      "Log physical inward receipts, accepted/rejected quantities, batch/serial tags, and 3-way matching.",
    workflows: [
      "Receive GRN from PO",
      "Log quality rejections",
      "Create Purchase Bill from GRN",
    ],
    aliases: [
      "grn",
      "goods receipt",
      "receipt note",
      "inward stock",
      "3-way match",
    ],
  },
  {
    route: "/vouchers/new",
    title: "Voucher Entry Studio",
    module: "voucher_studio",
    navSection: "studio",
    description:
      "High-speed double-entry invoice & voucher creation studio with AI Describe and live GST split.",
    workflows: [
      "Draft invoices with AI Describe bar",
      "Auto-compute CGST/SGST vs IGST from Place of Supply",
      "Save draft or post double-entry voucher",
    ],
    shortcuts: ["Ctrl+S Save", "Alt+A Add row"],
    aliases: [
      "new voucher",
      "create invoice",
      "new sale",
      "new purchase",
      "voucher studio",
      "entry studio",
    ],
  },
  {
    route: "/vouchers/new?type=debit_note",
    title: "New Debit Note",
    module: "voucher_studio",
    navSection: "studio",
    description:
      "Create a purchase return or upward price adjustment Debit Note against a supplier bill.",
    workflows: [
      "Select supplier and original bill",
      "Adjust taxable amount and GST",
      "Save draft or post Debit Note",
    ],
    aliases: [
      "debit note",
      "create debit note",
      "new debit note",
      "purchase return",
    ],
  },
  {
    route: "/vouchers/new?type=credit_note",
    title: "New Credit Note",
    module: "voucher_studio",
    navSection: "studio",
    description:
      "Create a sales return or credit adjustment Credit Note against a customer invoice.",
    workflows: [
      "Select customer and original invoice",
      "Adjust taxable amount and GST",
      "Save draft or post Credit Note",
    ],
    aliases: [
      "credit note",
      "create credit note",
      "new credit note",
      "sales return",
    ],
  },
  {
    route: "/banking",
    title: "Money & Banking",
    module: "banking",
    navSection: "primary",
    description:
      "Bank accounts, cash-in-hand, UPI settlements, CSV/Excel statement imports, and smart reconciliation.",
    workflows: [
      "Import bank statement CSV/Excel",
      "Match statement lines to vouchers",
      "Record receipts & payments",
    ],
    aliases: [
      "money",
      "banking",
      "bank",
      "cash",
      "upi",
      "reconciliation",
      "receipts",
      "payments",
    ],
  },
  {
    route: "/parties",
    title: "Customers & Suppliers",
    module: "parties",
    navSection: "primary",
    description:
      "Customer (debtor) and supplier (creditor) directory with GSTIN, PAN, credit limits, and outstanding balances.",
    workflows: [
      "Check customer dues",
      "Review supplier payables",
      "Inspect party ledger statements",
    ],
    aliases: [
      "parties",
      "customers",
      "suppliers",
      "vendors",
      "debtors",
      "creditors",
      "contacts",
    ],
  },
  {
    route: "/items",
    title: "Items",
    module: "items",
    navSection: "primary",
    description:
      "Product & service catalogue with HSN/SAC codes, GST tax slabs, and selling/purchase rates.",
    workflows: [
      "Manage HSN/SAC codes",
      "Configure GST tax rates",
      "Audit catalogue pricing",
    ],
    aliases: [
      "items",
      "products",
      "services",
      "catalogue",
      "catalog",
      "hsn",
      "sac",
      "sku",
    ],
  },
  {
    route: "/items/new",
    title: "Add Item",
    module: "items",
    navSection: "studio",
    description:
      "Create a new stock item or service with units, HSN/SAC, and default GST rates.",
    workflows: ["Create new SKU", "Assign HSN/SAC & GST rate"],
    aliases: ["new item", "add item", "create item", "new product"],
  },
  {
    route: "/stock",
    title: "Stock",
    module: "stock",
    navSection: "primary",
    description:
      "Real-time inventory quantities across godowns/warehouses, valuation, and low-stock reorder alerts.",
    workflows: [
      "Check low stock items",
      "Inspect closing stock valuation",
      "Manage godown levels",
    ],
    aliases: [
      "stock",
      "inventory",
      "godown",
      "warehouse",
      "reorder",
      "valuation",
    ],
  },
  {
    route: "/reports",
    title: "Reports",
    module: "reports",
    navSection: "primary",
    description:
      "Financial statements & statutory reports hub: P&L, Balance Sheet, Trial Balance, Aging, Cash Flow, and GST.",
    workflows: [
      "Generate P&L or Balance Sheet",
      "Review Trial Balance",
      "Analyze AR/AP aging",
    ],
    aliases: ["reports", "financial reports", "aging", "reports hub"],
  },
  {
    route: "/reports/profit-loss",
    title: "Profit & Loss Statement",
    module: "reports",
    navSection: "reports" as AppNavSection,
    description:
      "Income, direct costs, operating expenses, gross margin, and net profit.",
    workflows: ["Analyze revenue vs expenses", "Check net profit margin"],
    aliases: ["profit and loss", "pnl", "p&l", "income statement"],
  },
  {
    route: "/reports/balance-sheet",
    title: "Balance Sheet",
    module: "reports",
    navSection: "reports" as AppNavSection,
    description:
      "Assets, liabilities, equity, cash/bank, and working capital position.",
    workflows: [
      "Review assets & liabilities",
      "Check equity & working capital",
    ],
    aliases: ["balance sheet", "assets", "liabilities"],
  },
  {
    route: "/reports/trial-balance",
    title: "Trial Balance",
    module: "reports",
    navSection: "reports" as AppNavSection,
    description:
      "Opening, period debit/credit, and closing balances across every ledger head.",
    workflows: ["Verify total debits equal total credits"],
    aliases: ["trial balance", "tb"],
  },
  {
    route: "/gst",
    title: "GST",
    module: "gst",
    navSection: "books",
    description:
      "GST compliance workspace covering outward liability, ITC, GSTR-1 (11th), GSTR-3B (20th), and e-Invoices.",
    workflows: [
      "Check net GST payable",
      "Track GSTR-1 / GSTR-3B deadlines",
      "Manage e-Invoices & rates",
    ],
    aliases: [
      "gst",
      "gst settings",
      "taxes",
      "gstr-1",
      "gstr-3b",
      "itc",
      "tax",
      "e-invoice",
      "einvoice",
    ],
  },
  {
    route: "/gst/e-invoices",
    title: "E-Invoices",
    module: "gst",
    navSection: "books",
    description: "IRN / QR generation status and GST e-Invoicing register.",
    workflows: ["Review IRN status", "Manage e-Invoice eligibility"],
    aliases: ["e-invoices", "einvoice", "irn"],
  },
  {
    route: "/gst/rates",
    title: "GST Tax Rates",
    module: "gst",
    navSection: "books",
    description: "Configured GST slabs (0%, 5%, 12%, 18%, 28%) and cess rules.",
    workflows: ["Inspect configured GST slabs"],
    aliases: ["gst rates", "tax slabs", "tax rates"],
  },
  {
    route: "/gst/tds-tcs",
    title: "TDS, TCS & Charges",
    module: "gst",
    navSection: "books",
    description:
      "TDS & TCS register (Sec. 393 & 394), PAN-missing rate overrides, and ledger-backed additional charges master.",
    workflows: [
      "Review TDS Payable & Receivable",
      "Manage Freight/Packing charge ledgers",
      "Check ITA 2025 TDS rates",
    ],
    aliases: [
      "tds",
      "tcs",
      "tds register",
      "charges",
      "landed cost",
      "194c",
      "194j",
      "393",
    ],
  },
  {
    route: "/gst/compliance",
    title: "Compliance & MSME",
    module: "gst",
    navSection: "books",
    description:
      "MSME Sec. 43B(h) 45-day payable tracker, statutory compliance calendar, and GSTR-2B JSON reconciliation.",
    workflows: [
      "Check 45-day MSME overdue bills",
      "Review GST & TDS due dates",
      "Upload and match GSTR-2B JSON",
    ],
    aliases: [
      "msme",
      "43bh",
      "udyam",
      "gstr-2b",
      "2b",
      "compliance calendar",
      "due dates",
    ],
  },
  {
    route: "/automation",
    title: "Automations",
    module: "automation",
    navSection: "primary",
    description:
      "Automated recipes for overdue customer reminders, recurring entries, and low-stock alerts.",
    workflows: [
      "Approve payment reminder drafts",
      "Configure recurring invoices",
      "Enable stock notices",
    ],
    aliases: ["automation", "automations", "recipes", "reminders", "recurring"],
  },
  {
    route: "/accounts",
    title: "Chart of Accounts",
    module: "accounts",
    navSection: "books",
    description:
      "Double-entry ledger hierarchy across Assets, Liabilities, Equity, Income, and Expenses.",
    workflows: ["Browse ledger groups", "Inspect account closing balances"],
    aliases: ["accounts", "chart of accounts", "ledgers", "coa", "books"],
  },
  {
    route: "/imports",
    title: "Imports",
    module: "imports",
    navSection: "books",
    description:
      "Import Tally XML/JSON archives, spreadsheets, and opening balances.",
    workflows: ["Upload Tally backup", "Track import validation jobs"],
    aliases: ["imports", "import", "tally import", "migration", "upload data"],
  },
  {
    route: "/activity",
    title: "Activity Log",
    module: "activity",
    navSection: "books",
    description:
      "Chronological audit trail of created, edited, posted, and voided records.",
    workflows: ["Audit user actions", "Trace voucher posting timestamps"],
    aliases: ["activity", "audit log", "history", "changes"],
  },
  {
    route: "/assistant",
    title: "Coridawn Scout",
    module: "assistant",
    navSection: "system",
    description:
      "Full-screen conversational accounting workspace with saved threads and rich reports.",
    workflows: ["Explore deep financial analysis", "Review saved chat threads"],
    aliases: ["assistant", "scout", "ai workspace", "chat"],
  },
  {
    route: "/settings",
    title: "Settings",
    module: "settings",
    navSection: "system",
    description:
      "Company profile, GSTIN, invoice numbering, team roles, AI business notes, and appearance.",
    workflows: [
      "Update GSTIN & financial year",
      "Manage user roles",
      "Edit saved AI notes",
    ],
    aliases: ["settings", "preferences", "company profile", "ai notes", "team"],
  },
  {
    route: "/billing",
    title: "Billing & Subscription",
    module: "billing",
    navSection: "system",
    description:
      "Subscription plan status, billing history, and plan upgrades.",
    workflows: ["Check active subscription", "Upgrade or manage billing"],
    aliases: ["billing", "subscription", "plan", "pricing"],
  },
  {
    route: "/portfolio",
    title: "All Businesses",
    module: "portfolio",
    navSection: "system",
    description:
      "Consolidated multi-company portfolio view for owners managing multiple entities.",
    workflows: ["Switch between businesses", "Compare metrics across entities"],
    aliases: ["portfolio", "all businesses", "multi company", "companies"],
  },
  {
    route: "/accounting/cost-centres",
    title: "Cost Centres",
    module: "accounts",
    navSection: "primary",
    description:
      "Hierarchical Cost Centres & parallel Cost Categories for departments, projects, and vehicles.",
    workflows: [
      "Create and organize cost centre hierarchy",
      "Assign default profit centres and budget modes",
      "Manage per-user cost centre view & posting access",
    ],
    aliases: [
      "cost centres",
      "cost centers",
      "departments",
      "projects",
      "cost categories",
    ],
  },
  {
    route: "/accounting/profit-centres",
    title: "Profit Centres",
    module: "accounts",
    navSection: "primary",
    description:
      "Branches, divisions, and channels with independent Revenue minus Cost P&L reporting.",
    workflows: [
      "Create branches and divisions",
      "Link warehouses/godowns and default reporting segments",
    ],
    aliases: [
      "profit centres",
      "profit centers",
      "branches",
      "divisions",
      "segments",
    ],
  },
  {
    route: "/accounting/budgets",
    title: "Cost & Profit Centre Budgets",
    module: "accounts",
    navSection: "primary",
    description:
      "12-month Apr–Mar budgets per centre with even/seasonal phasing, approvals, and warn/block spend control.",
    workflows: [
      "Create draft FY budget and apply phasing helpers",
      "Approve or lock budgets and monitor Budget vs Actual",
    ],
    aliases: [
      "budgets",
      "budget vs actual",
      "budget control",
      "spending limit",
    ],
  },
  {
    route: "/accounting/cost-allocation",
    title: "Overhead Cost Allocation",
    module: "accounts",
    navSection: "primary",
    description:
      "Statistical Key Figures (Sq Ft, Headcount) and GL-invariant overhead allocation cycles.",
    workflows: [
      "Record Statistical Key Figures per month",
      "Preview, post, or reverse allocation cycles",
    ],
    aliases: [
      "allocation cycles",
      "overhead allocation",
      "skf",
      "statistical key figures",
    ],
  },
  {
    route: "/reports/needs-allocation",
    title: "Needs Allocation Queue",
    module: "reports",
    navSection: "books",
    description:
      "Review and bulk-assign P&L voucher lines missing Cost Centre or Profit Centre tags.",
    workflows: [
      "Filter unallocated P&L entries",
      "Apply smart history suggestions or bulk assign centres",
    ],
    aliases: [
      "needs allocation",
      "unallocated entries",
      "reclassify cost centre",
    ],
  },
];

/**
 * Resolves the most specific atlas entry for any pathname + query string.
 */
export function resolveRouteAtlasEntry(
  pathname: string,
  search = "",
): AppRouteAtlasEntry {
  const cleanPath = (pathname || "/").split("?")[0] || "/";
  const cleanSearch = search.replace(/^\?/, "");
  const params = new URLSearchParams(cleanSearch);
  const typeParam = (params.get("type") ?? "").toLowerCase();

  // Query-specific matches first (e.g. /vouchers?type=sales)
  if (
    cleanPath === "/vouchers" &&
    (typeParam === "sales" || typeParam === "sale")
  ) {
    return (
      APP_ROUTE_ATLAS.find((e) => e.route === "/vouchers?type=sales") ??
      APP_ROUTE_ATLAS[2]!
    );
  }
  if (
    cleanPath === "/vouchers" &&
    (typeParam === "purchases" || typeParam === "purchase")
  ) {
    return (
      APP_ROUTE_ATLAS.find((e) => e.route === "/vouchers?type=purchases") ??
      APP_ROUTE_ATLAS[2]!
    );
  }

  // Exact match
  const exact = APP_ROUTE_ATLAS.find((e) => e.route === cleanPath);
  if (exact) return exact;

  // Dynamic detail pages
  if (cleanPath.startsWith("/vouchers/") && cleanPath !== "/vouchers/new") {
    return {
      route: "/vouchers",
      title: "Voucher Detail",
      module: "vouchers",
      navSection: "books",
      description:
        "Posted or draft transaction detail with GST breakup and journal impact.",
      workflows: [
        "Inspect voucher lines",
        "Review journal posting",
        "Print or export",
      ],
      aliases: ["voucher", "invoice detail", "bill detail"],
    };
  }
  if (cleanPath.startsWith("/parties/")) {
    return {
      route: "/parties",
      title: "Party Ledger",
      module: "parties",
      navSection: "primary",
      description:
        "Customer or supplier ledger statement, GSTIN details, and ageing.",
      workflows: ["Check party running balance", "Review unpaid bills"],
      aliases: ["party ledger", "customer ledger", "supplier ledger"],
    };
  }
  if (cleanPath.startsWith("/items/") && cleanPath !== "/items/new") {
    return {
      route: "/items",
      title: "Item Detail",
      module: "items",
      navSection: "primary",
      description:
        "Item HSN/SAC, tax slab, pricing, and stock movement summary.",
      workflows: ["Update GST rate or HSN", "Inspect stock balance"],
      aliases: ["item detail"],
    };
  }
  if (cleanPath.startsWith("/settings")) {
    return APP_ROUTE_ATLAS.find((e) => e.route === "/settings")!;
  }
  if (cleanPath.startsWith("/billing")) {
    return APP_ROUTE_ATLAS.find((e) => e.route === "/billing")!;
  }
  if (cleanPath.startsWith("/reports")) {
    return APP_ROUTE_ATLAS.find((e) => e.route === "/reports")!;
  }
  if (cleanPath.startsWith("/gst")) {
    return APP_ROUTE_ATLAS.find((e) => e.route === "/gst")!;
  }
  if (cleanPath.startsWith("/assistant")) {
    return APP_ROUTE_ATLAS.find((e) => e.route === "/assistant")!;
  }

  // Prefix fallback (longest route first)
  const prefixMatch = [...APP_ROUTE_ATLAS]
    .filter((e) => !e.route.includes("?") && e.route !== "/")
    .sort((a, b) => b.route.length - a.route.length)
    .find((e) => cleanPath.startsWith(e.route));

  return prefixMatch ?? APP_ROUTE_ATLAS[0]!;
}

/**
 * Matches user navigation requests or route slugs against the verified route atlas.
 * Never returns external URLs or API routes.
 */
export function findRoutesByIntent(query: string): AppRouteAtlasEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  // Direct route match
  const cleanedRoute = q.startsWith("/") ? q : `/${q}`;
  const exactRoute = APP_ROUTE_ATLAS.find(
    (entry) => entry.route.toLowerCase() === cleanedRoute,
  );
  if (exactRoute) return [exactRoute];

  const scored: Array<{ entry: AppRouteAtlasEntry; score: number }> = [];
  for (const entry of APP_ROUTE_ATLAS) {
    let score = 0;
    if (entry.title.toLowerCase() === q) score += 100;
    if (entry.aliases.some((a) => a === q)) score += 90;
    if (entry.title.toLowerCase().includes(q)) score += 60;
    if (entry.aliases.some((a) => q.includes(a) || a.includes(q))) {
      const bestLen = Math.max(
        0,
        ...entry.aliases
          .filter((a) => q.includes(a) || a.includes(q))
          .map((a) => a.length),
      );
      score += 50 + Math.min(35, bestLen);
    }
    if (entry.description.toLowerCase().includes(q)) score += 20;
    if (score > 0) scored.push({ entry, score });
  }

  return scored.sort((a, b) => b.score - a.score).map((s) => s.entry);
}

/**
 * Compact route summary injected into Scout's system prompt (~25 lines, low token budget).
 */
export function buildAtlasSystemSummary(): string {
  const routesText = APP_ROUTE_ATLAS.map(
    (r) => `- ${r.title} (${r.route}): ${r.description}`,
  ).join("\n");
  const shortcutsText = KEYBOARD_SHORTCUTS.map(
    (s) => `- ${s.keys}: ${s.action}`,
  ).join("\n");
  return `CORIDAWN NAVIGATION ATLAS (verified routes only — use navigate_to_page when helpful):\n${routesText}\n\nKEYBOARD SHORTCUTS:\n${shortcutsText}`;
}

/**
 * Route-tailored starter suggestion pills shown in Scout's empty state.
 */
export function getStarterSuggestionsForRoute(
  pathname: string,
  search = "",
): string[] {
  const entry = resolveRouteAtlasEntry(pathname, search);

  switch (entry.module) {
    case "vouchers":
      if (search.includes("purchases")) {
        return [
          "How much do we owe suppliers?",
          "Show overdue supplier bills",
          "Summarize input GST (ITC) this month",
          "Top 5 suppliers by purchases",
        ];
      }
      return [
        "Show my sales for this FY",
        "Which customer invoices are overdue?",
        "Top 5 customers by revenue",
        "Generate GST summary for this period",
      ];
    case "voucher_studio":
      return [
        "Verify CGST/SGST vs IGST rules",
        "Look up customer GSTIN & dues",
        "Which items have low stock?",
        "Open all sales entries",
      ];
    case "parties":
      return [
        "Who owes me the most right now?",
        "Show receivables aging breakdown",
        "Who do we owe to suppliers?",
        "List overdue bills",
      ];
    case "items":
    case "stock":
      return [
        "Which items are low or out of stock?",
        "Show top 5 items by sales",
        "What is our current stock valuation?",
        "Generate Stock Summary report",
      ];
    case "banking":
      return [
        "What is our current cash & bank balance?",
        "Show receivables vs payables this month",
        "How do I record a part payment?",
        "Open Cash Flow & P&L summary",
      ];
    case "reports":
      return [
        "Generate Profit & Loss summary",
        "Show Balance Sheet position",
        "Generate Trial Balance",
        "Show GST payable vs ITC breakdown",
      ];
    case "gst":
      return [
        "How much GST is payable this period?",
        "Compare outward tax vs input tax credit",
        "Check GSTR-1 and GSTR-3B due dates",
        "Open GST Tax Rates",
      ];
    case "settings":
    case "billing":
      return [
        "Take me to GST settings",
        "Where do I configure invoice numbering?",
        "Show business snapshot for this month",
        "Open financial reports",
      ];
    default:
      return [
        "Give me a business snapshot for this FY",
        "Who owes me money right now?",
        "How much GST is payable this period?",
        "Generate Profit & Loss report",
      ];
  }
}

/**
 * Sanitizes client-supplied page context before passing into LLM prompts or persistence.
 */
export function sanitizePageContextSnapshot(
  raw: unknown,
): PageContextSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const pathnameRaw =
    typeof obj.pathname === "string" ? obj.pathname.trim() : "/";
  const cleanPath = stripUuidsFromText(pathnameRaw.split("?")[0] || "/") || "/";

  const queryRaw = typeof obj.query === "string" ? obj.query.trim() : "";
  const safeQuery = stripUuidsFromText(queryRaw).slice(0, 120);

  const fallback = resolveRouteAtlasEntry(cleanPath, safeQuery);
  const rawPageTitle =
    typeof obj.pageTitle === "string" && obj.pageTitle.trim()
      ? stripUuidsFromText(obj.pageTitle.trim()).slice(0, 80)
      : "";
  const pageTitle =
    rawPageTitle && !isUuidLike(rawPageTitle) ? rawPageTitle : fallback.title;

  const moduleName =
    typeof obj.module === "string" && obj.module.trim()
      ? stripUuidsFromText(obj.module.trim()).slice(0, 40)
      : fallback.module;

  let activeEntity: PageContextSnapshot["activeEntity"];
  if (obj.activeEntity && typeof obj.activeEntity === "object") {
    const ent = obj.activeEntity as Record<string, unknown>;
    const name =
      typeof ent.name === "string"
        ? stripUuidsFromText(ent.name).slice(0, 80)
        : "";
    const kind =
      typeof ent.kind === "string"
        ? stripUuidsFromText(ent.kind).slice(0, 30)
        : "record";
    const code =
      typeof ent.code === "string"
        ? stripUuidsFromText(ent.code).slice(0, 30)
        : undefined;
    if (name) {
      activeEntity = { kind, name, ...(code ? { code } : {}) };
    }
  }

  const sensitiveKeyRe =
    /password|secret|token|api[-_ ]?key|private[-_ ]?key|passphrase|otp/i;

  let visibleSummary: Record<string, string | number> | undefined;
  if (obj.visibleSummary && typeof obj.visibleSummary === "object") {
    const cleanSummary: Record<string, string | number> = {};
    let count = 0;
    for (const [k, v] of Object.entries(
      obj.visibleSummary as Record<string, unknown>,
    )) {
      if (count >= 16) break;
      if (sensitiveKeyRe.test(k)) continue;
      const safeKey = k
        .replace(/[^a-zA-Z0-9_ ()/-]/g, "")
        .trim()
        .slice(0, 40);
      if (!safeKey) continue;
      if (typeof v === "number" && Number.isFinite(v)) {
        cleanSummary[safeKey] = v;
        count++;
      } else if (typeof v === "string" && v.trim()) {
        cleanSummary[safeKey] = stripUuidsFromText(v).trim().slice(0, 140);
        count++;
      }
    }
    if (Object.keys(cleanSummary).length > 0) {
      visibleSummary = cleanSummary;
    }
  }

  let activeFields: PageFieldEntry[] | undefined;
  if (Array.isArray(obj.activeFields)) {
    const cleanFields: PageFieldEntry[] = [];
    const seenLabels = new Set<string>();
    for (const entry of obj.activeFields) {
      if (cleanFields.length >= 24) break;
      if (!entry || typeof entry !== "object") continue;
      const rawLabel = (entry as Record<string, unknown>).label;
      const rawValue = (entry as Record<string, unknown>).value;
      if (typeof rawLabel !== "string" || typeof rawValue !== "string")
        continue;
      const label = stripUuidsFromText(rawLabel)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60);
      if (
        !label ||
        sensitiveKeyRe.test(label) ||
        seenLabels.has(label.toLowerCase())
      )
        continue;
      const value = stripUuidsFromText(rawValue)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 140);
      if (!value) continue;
      seenLabels.add(label.toLowerCase());
      cleanFields.push({ label, value });
    }
    if (cleanFields.length > 0) {
      activeFields = cleanFields;
    }
  }

  let alerts: string[] | undefined;
  if (Array.isArray(obj.alerts)) {
    const cleanAlerts: string[] = [];
    for (const rawAlert of obj.alerts) {
      if (cleanAlerts.length >= 6) break;
      if (typeof rawAlert !== "string") continue;
      const clean = stripUuidsFromText(rawAlert)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 180);
      if (clean && !cleanAlerts.includes(clean)) {
        cleanAlerts.push(clean);
      }
    }
    if (cleanAlerts.length > 0) {
      alerts = cleanAlerts;
    }
  }

  let screenHighlights: string[] | undefined;
  if (Array.isArray(obj.screenHighlights)) {
    const cleanHighlights: string[] = [];
    for (const rawItem of obj.screenHighlights) {
      if (cleanHighlights.length >= 6) break;
      if (typeof rawItem !== "string") continue;
      const clean = stripUuidsFromText(rawItem)
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 140);
      if (clean && !cleanHighlights.includes(clean)) {
        cleanHighlights.push(clean);
      }
    }
    if (cleanHighlights.length > 0) {
      screenHighlights = cleanHighlights;
    }
  }

  let visibleTableRows: PageTableRowEntry[] | undefined;
  if (Array.isArray(obj.visibleTableRows)) {
    const cleanRows: PageTableRowEntry[] = [];
    for (const rawRow of obj.visibleTableRows) {
      if (cleanRows.length >= 15) break;
      if (!rawRow || typeof rawRow !== "object") continue;
      const r = rawRow as Record<string, unknown>;
      const id =
        typeof r.id === "string"
          ? stripUuidsFromText(r.id).trim().slice(0, 40)
          : `row-${cleanRows.length + 1}`;
      const label =
        typeof r.label === "string"
          ? stripUuidsFromText(r.label)
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 120)
          : "";
      if (!label) continue;
      const meta =
        typeof r.meta === "string" && r.meta.trim()
          ? stripUuidsFromText(r.meta).replace(/\s+/g, " ").trim().slice(0, 80)
          : undefined;
      let cells: Record<string, string> | undefined;
      if (r.cells && typeof r.cells === "object") {
        const cleanCells: Record<string, string> = {};
        let cellCount = 0;
        for (const [ck, cv] of Object.entries(
          r.cells as Record<string, unknown>,
        )) {
          if (cellCount >= 8) break;
          if (sensitiveKeyRe.test(ck)) continue;
          const k = stripUuidsFromText(ck).trim().slice(0, 40);
          const v =
            typeof cv === "string"
              ? stripUuidsFromText(cv).replace(/\s+/g, " ").trim().slice(0, 100)
              : "";
          if (k && v) {
            cleanCells[k] = v;
            cellCount++;
          }
        }
        if (Object.keys(cleanCells).length > 0) cells = cleanCells;
      }
      cleanRows.push({
        id,
        label,
        ...(meta ? { meta } : {}),
        ...(cells ? { cells } : {}),
      });
    }
    if (cleanRows.length > 0) {
      visibleTableRows = cleanRows;
    }
  }

  return {
    pathname: cleanPath,
    ...(safeQuery ? { query: safeQuery } : {}),
    pageTitle,
    module: moduleName,
    ...(activeEntity ? { activeEntity } : {}),
    ...(visibleSummary ? { visibleSummary } : {}),
    ...(activeFields ? { activeFields } : {}),
    ...(visibleTableRows ? { visibleTableRows } : {}),
    ...(alerts ? { alerts } : {}),
    ...(screenHighlights ? { screenHighlights } : {}),
  };
}
