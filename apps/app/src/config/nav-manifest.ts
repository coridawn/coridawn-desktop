import { z } from "zod";
import { reportCatalogue } from "../lib/report-catalogue";

export const NAV_ICON_NAMES = [
  "home",
  "sales",
  "purchases",
  "banking",
  "parties",
  "items",
  "stock",
  "inventory",
  "reports",
  "automation",
  "dashboard",
  "entries",
  "accounts",
  "gst",
  "imports",
  "activity",
  "settings",
  "building",
  "books",
  "printer",
  "message",
  "users",
  "wallet",
  "download",
  "sparkles",
  "sliders",
  "code",
  "plus",
  "bell",
  "briefcase",
  "file-text",
  "package",
  "receipt",
  "credit-card",
  "arrow-left-right",
  "moon",
  "panel-left",
] as const;

export type NavIconName = (typeof NAV_ICON_NAMES)[number];

export const navPermissionSchema = z.enum([
  "company.read",
  "company.write",
  "team.manage",
  "billing.manage",
  "settings.write",
]);

export type NavPermission = z.infer<typeof navPermissionSchema>;

export const navEntrySchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["page", "report", "setting", "action"]),
  title: z.string().min(1).max(24),
  description: z.string().min(1),
  href: z.string().startsWith("/").optional(),
  actionId: z.string().min(1).optional(),
  icon: z.enum(NAV_ICON_NAMES),
  parentId: z.string().optional(),
  section: z.enum(["main", "business", "books", "settings"]).optional(),
  group: z.string().optional(),
  aliases: z.array(z.string()).optional(),
  keywords: z.array(z.string()).default([]),
  advanced: z.boolean().optional(),
  presentation: z.enum(["auto", "inline", "secondary"]).default("auto").optional(),
  landingChildId: z.string().optional(),
  matchers: z.array(z.string()).optional(),
  badgeKey: z.string().optional(),
  requires: navPermissionSchema.optional(),
  badge: z.enum(["new", "beta"]).optional(),
  /** Hidden from sidebar tree (still indexed for search, breadcrumbs, AI, and route coverage). */
  sidebarHidden: z.boolean().optional(),
  /** Optional active-route matching helpers for query-based routes. */
  matchType: z.string().optional(),
  matchSide: z.string().optional(),
  matchPathPrefix: z.string().optional(),
  /** Keyboard shortcut display hint (e.g. "G H"). */
  shortcut: z.string().optional(),
});

export type NavEntry = z.infer<typeof navEntrySchema>;

/** Minimum declared children threshold for automatic secondary sidebar presentation. */
export const SECONDARY_NAV_MIN_CHILDREN = 5;

const REPORT_KEYWORDS: Record<string, string[]> = {
  "trial-balance": ["trial balance", "tb", "balances", "debit", "credit"],
  "profit-loss": ["p&l", "pnl", "profit and loss", "income statement"],
  "balance-sheet": ["bs", "balance sheet", "assets", "liabilities", "schedule iii"],
  "day-book": ["daybook", "day book", "daily entries", "journal"],
  ledger: ["ledger", "account history", "statement", "khata"],
  "cash-bank": ["cash book", "bank book", "petty cash", "passbook"],
  receivables: ["ageing", "aging", "debtors", "outstanding", "ar"],
  payables: ["ageing", "aging", "creditors", "outstanding", "ap"],
  "sales-register": ["sales register", "outward", "gstr-1", "invoices"],
  "purchase-register": ["purchase register", "inward", "gstr-2b", "bills"],
  "stock-summary": ["inventory", "stock valuation", "closing stock", "godown"],
  "pending-pos": ["open po", "purchase orders", "pending delivery"],
  "pending-grns": ["unbilled grn", "goods receipt", "challan"],
  "three-way-match": ["3-way match", "variance", "po grn bill"],
  "supplier-delivery": ["vendor", "on-time", "rejection rate"],
  "gst-summary": ["gstr-1", "gstr-3b", "itc", "input tax", "output tax"],
  "hsn-summary": ["hsn", "sac", "gst rate", "taxable value"],
  "tds-summary": ["tds", "26q", "24q", "194c", "194j", "deduction"],
  "tcs-summary": ["tcs", "27eq", "206c"],
};

const REPORT_ENTRIES: NavEntry[] = reportCatalogue.map((r) => {
  // Ensure report titles conform to the <= 24 characters constraint
  const title =
    r.name === "Supplier delivery scorecard"
      ? "Supplier scorecard"
      : r.name.length > 24
        ? r.name.slice(0, 24).trim()
        : r.name;

  return {
    id: `report.${r.id}`,
    kind: "report",
    title,
    description: r.description,
    href: r.href ?? `/reports/${r.id}`,
    icon: "reports",
    keywords: [
      r.id,
      r.group.toLowerCase(),
      "report",
      ...(REPORT_KEYWORDS[r.id] ?? []),
    ],
    sidebarHidden: true,
  };
});

const RAW_MANIFEST: NavEntry[] = [
  // ── 1. Primary Navigation Items (Top -> Bottom) ─────────────────────────

  // 1. Home — merges Dashboard into Home
  {
    id: "home",
    kind: "page",
    title: "Home",
    description: "Today's tasks, quick actions, and live business overview.",
    href: "/",
    icon: "home",
    section: "main",
    aliases: ["dashboard", "overview", "summary"],
    keywords: ["home", "start", "workspace", "overview", "today", "dashboard"],
    shortcut: "G H",
  },

  // 2. Sales — presentation: secondary, landing = Invoices
  {
    id: "sales",
    kind: "page",
    title: "Sales",
    description: "Sales invoices, credit notes, customer receipts, and register.",
    href: "/vouchers?type=sales",
    icon: "sales",
    section: "main",
    presentation: "secondary",
    landingChildId: "sales.invoices",
    keywords: ["sales", "invoices", "billing", "outward", "revenue", "tax invoice"],
    shortcut: "G S",
  },
  {
    id: "sales.invoices",
    kind: "page",
    title: "Invoices",
    description: "Create, send, and track GST tax invoices and bills of supply.",
    href: "/vouchers?type=sales",
    icon: "sales",
    parentId: "sales",
    section: "main",
    group: "Transactions",
    matchType: "sales",
    matchers: ["/vouchers/new?flow=sales", "/vouchers/new?flow=sale"],
    keywords: ["invoice", "sales", "bill", "tax invoice", "b2b", "b2c"],
  },
  {
    id: "sales.receipts",
    kind: "page",
    title: "Payments received",
    description: "Money received from customers against invoices or advance.",
    href: "/vouchers?type=receipt",
    icon: "credit-card",
    parentId: "sales",
    section: "main",
    group: "Transactions",
    matchType: "receipt",
    aliases: ["receipts", "receipt voucher", "money in", "payment receipts"],
    matchers: ["/vouchers/new?flow=receipt", "/vouchers/new?flow=money-in"],
    keywords: ["receipt", "money in", "collection", "customer payment", "upi", "payments received"],
  },
  {
    id: "sales.credit-notes",
    kind: "page",
    title: "Credit notes",
    description: "Sales returns, rate adjustments, and GST credit notes.",
    href: "/vouchers?type=credit_note",
    icon: "receipt",
    parentId: "sales",
    section: "main",
    group: "Transactions",
    matchType: "credit_note",
    aliases: ["sales return", "refund"],
    matchers: ["/vouchers/new?flow=credit-note", "/vouchers/new?flow=sale-return"],
    keywords: ["credit note", "sales return", "cdnr", "refund"],
  },
  {
    id: "sales.customers",
    kind: "page",
    title: "Customers",
    description: "Customer directory, GSTINs, credit limits, and receivables.",
    href: "/parties?side=debtor",
    icon: "parties",
    parentId: "sales",
    section: "main",
    group: "Customers & records",
    matchSide: "debtor",
    matchPathPrefix: "/parties",
    keywords: ["customers", "clients", "debtors", "sundry debtors", "buyers"],
  },
  {
    id: "sales.register",
    kind: "page",
    title: "Sales register",
    description: "Chronological register of all posted sales invoices.",
    href: "/reports/sales-register",
    icon: "reports",
    parentId: "sales",
    section: "main",
    group: "Customers & records",
    aliases: ["sales book", "sales report"],
    matchPathPrefix: "/reports/sales-register",
    keywords: ["sales register", "gstr-1", "outward register", "sales book", "sales report"],
  },

  // 3. Purchases — presentation: secondary, landing = Bills
  {
    id: "purchases",
    kind: "page",
    title: "Purchases",
    description: "Supplier bills, purchase orders, GRNs, debit notes, and payouts.",
    href: "/vouchers?type=purchases",
    icon: "purchases",
    section: "main",
    presentation: "secondary",
    landingChildId: "purchases.bills",
    keywords: ["purchases", "bills", "procurement", "vendors", "expenses", "inward"],
    shortcut: "G P",
  },
  {
    id: "purchases.orders",
    kind: "page",
    title: "Purchase orders",
    description: "Issue and approve supplier purchase orders before delivery.",
    href: "/purchases/orders",
    icon: "file-text",
    parentId: "purchases",
    section: "main",
    group: "Transactions",
    aliases: ["po", "order"],
    badgeKey: "po_pending_approval",
    matchPathPrefix: "/purchases/orders",
    keywords: ["po", "purchase order", "procurement", "order"],
  },
  {
    id: "purchases.grn",
    kind: "page",
    title: "Goods receipts (GRN)",
    description: "Log physical inward deliveries, challans, and quality inspection.",
    href: "/purchases/grn",
    icon: "package",
    parentId: "purchases",
    section: "main",
    group: "Transactions",
    aliases: ["goods received note", "inward", "receive stock"],
    matchPathPrefix: "/purchases/grn",
    keywords: ["grn", "goods receipt", "challan", "dc", "inward", "delivery"],
  },
  {
    id: "purchases.bills",
    kind: "page",
    title: "Bills",
    description: "Record and match supplier purchase bills and input GST.",
    href: "/vouchers?type=purchases",
    icon: "purchases",
    parentId: "purchases",
    section: "main",
    group: "Transactions",
    aliases: ["purchase invoice", "supplier invoice", "expense"],
    matchType: "purchases",
    matchers: [
      "/vouchers/new?flow=purchase",
      "/vouchers/new?flow=purchases",
      "/vouchers/new?flow=bill",
    ],
    keywords: ["purchase bill", "vendor bill", "inward invoice", "itc", "bills"],
  },
  {
    id: "purchases.payments",
    kind: "page",
    title: "Payments made",
    description: "Record payouts to suppliers and allocate against open bills.",
    href: "/vouchers?type=payment",
    icon: "credit-card",
    parentId: "purchases",
    section: "main",
    group: "Transactions",
    aliases: ["vendor payment", "pay supplier", "money out", "supplier payments"],
    matchType: "payment",
    matchers: ["/vouchers/new?flow=payment", "/vouchers/new?flow=money-out"],
    keywords: ["supplier payment", "money out", "payout", "neft", "rtgs", "payments made"],
  },
  {
    id: "purchases.debit-notes",
    kind: "page",
    title: "Debit notes",
    description: "Purchase returns and supplier debit note adjustments.",
    href: "/vouchers?type=debit_note",
    icon: "receipt",
    parentId: "purchases",
    section: "main",
    group: "Transactions",
    aliases: ["purchase return"],
    matchType: "debit_note",
    matchers: ["/vouchers/new?flow=debit-note"],
    keywords: ["debit note", "purchase return", "vendor claim"],
  },
  {
    id: "purchases.suppliers",
    kind: "page",
    title: "Suppliers",
    description: "Supplier directory, GSTINs, payment terms, and payables.",
    href: "/parties?side=creditor",
    icon: "parties",
    parentId: "purchases",
    section: "main",
    group: "Suppliers & records",
    aliases: ["vendors"],
    matchSide: "creditor",
    matchPathPrefix: "/parties",
    keywords: ["suppliers", "vendors", "creditors", "sundry creditors"],
  },
  {
    id: "purchases.register",
    kind: "page",
    title: "Purchase register",
    description: "Chronological register of all posted purchase bills.",
    href: "/reports/purchase-register",
    icon: "reports",
    parentId: "purchases",
    section: "main",
    group: "Suppliers & records",
    matchPathPrefix: "/reports/purchase-register",
    keywords: ["purchase register", "gstr-2b", "inward register"],
  },

  // 4. Banking — leaf
  {
    id: "banking",
    kind: "page",
    title: "Banking",
    description: "Cash, bank accounts, statements, and bank reconciliation.",
    href: "/banking",
    icon: "banking",
    section: "main",
    aliases: ["bank", "cash", "upi", "reconciliation", "statement"],
    keywords: ["banking", "money", "bank", "cash", "reconciliation", "brs", "upi", "statement"],
  },

  // 5. Inventory — parent, inline accordion (2 children)
  {
    id: "inventory",
    kind: "page",
    title: "Inventory",
    description: "Product catalog, godowns, warehouse stock, and valuation.",
    href: "/items",
    icon: "inventory",
    section: "main",
    presentation: "inline",
    landingChildId: "inventory.items",
    keywords: ["inventory", "items", "products", "stock", "warehouse", "godown"],
    shortcut: "G I",
  },
  {
    id: "inventory.items",
    kind: "page",
    title: "Items",
    description: "Product & service catalog with HSN/SAC codes, GST rates, and pricing.",
    href: "/items",
    icon: "items",
    parentId: "inventory",
    section: "main",
    aliases: ["products", "services", "catalogue", "sku"],
    matchPathPrefix: "/items",
    keywords: ["items", "products", "services", "sku", "hsn", "sac", "catalog"],
  },
  {
    id: "inventory.stock",
    kind: "page",
    title: "Stock",
    description: "Godown-wise inventory levels, batches, serials, and valuation.",
    href: "/stock",
    icon: "stock",
    parentId: "inventory",
    section: "main",
    aliases: ["godown", "warehouse", "stock levels"],
    matchPathPrefix: "/stock",
    keywords: ["stock", "inventory", "godown", "warehouse", "batch", "valuation"],
  },

  // 6. Accounting — replaces the "Books" group; parent, secondary (5 children)
  {
    id: "accounting",
    kind: "page",
    title: "Accounting",
    description: "All transactions, day book, chart of accounts, GST, and audit trail.",
    href: "/vouchers",
    icon: "entries",
    section: "main",
    presentation: "auto",
    landingChildId: "accounting.entries",
    keywords: ["accounting", "books", "vouchers", "journal", "entries", "ledgers", "gst"],
  },
  {
    id: "accounting.entries",
    kind: "page",
    title: "All transactions",
    description: "Complete voucher daybook across sales, purchases, receipts, and journals.",
    href: "/vouchers",
    icon: "entries",
    parentId: "accounting",
    section: "main",
    group: "Everyday",
    aliases: ["day book", "vouchers", "journal", "entries", "all entries"],
    keywords: ["entries", "vouchers", "daybook", "journal", "transactions", "all transactions"],
  },
  {
    id: "accounting.gst",
    kind: "page",
    title: "GST",
    description: "GSTR-1, GSTR-3B, e-Invoices, TDS/TCS, and tax compliance hub.",
    href: "/gst",
    icon: "gst",
    parentId: "accounting",
    section: "main",
    group: "Everyday",
    aliases: ["gstr", "returns", "tax", "e-invoice", "e-way bill"],
    matchPathPrefix: "/gst",
    keywords: ["gst", "gstr-1", "gstr-3b", "tax", "compliance", "e-invoice", "tds", "tcs"],
  },
  {
    id: "accounting.imports",
    kind: "page",
    title: "Import data",
    description: "Import masters and vouchers from Tally XML, Busy, Excel, or CSV.",
    href: "/imports",
    icon: "imports",
    parentId: "accounting",
    section: "main",
    group: "Everyday",
    aliases: ["upload", "excel", "tally import", "imports"],
    matchPathPrefix: "/imports",
    keywords: ["imports", "tally", "busy", "excel", "csv", "migration", "import data"],
  },
  {
    id: "accounting.accounts",
    kind: "page",
    title: "Chart of accounts",
    description: "Account groups, ledgers, Schedule III heads, and opening balances.",
    href: "/accounts",
    icon: "accounts",
    parentId: "accounting",
    section: "main",
    group: "Accountant tools",
    advanced: true,
    aliases: ["ledgers", "accounts", "account groups"],
    matchPathPrefix: "/accounts",
    keywords: ["chart of accounts", "coa", "ledgers", "account groups", "schedule iii"],
  },
  {
    id: "accounting.activity",
    kind: "page",
    title: "Audit trail",
    description: "Chronological audit trail of every accounting and settings change.",
    href: "/activity",
    icon: "activity",
    parentId: "accounting",
    section: "main",
    group: "Accountant tools",
    advanced: true,
    aliases: ["activity", "log", "history", "changes"],
    matchPathPrefix: "/activity",
    keywords: ["activity", "audit trail", "logs", "history", "mca"],
  },

  // 7. Reports — leaf
  {
    id: "reports",
    kind: "page",
    title: "Reports",
    description: "Financial statements, registers, ageing, and GST/TDS reports.",
    href: "/reports",
    icon: "reports",
    section: "main",
    aliases: ["p&l", "balance sheet", "trial balance", "ageing", "gst report"],
    keywords: ["reports", "statements", "analytics", "trial balance", "p&l", "balance sheet"],
  },

  // 8. Automations — leaf
  {
    id: "automation",
    kind: "page",
    title: "Automations",
    description: "Scheduled reminders, recurring entries, and workflow rules.",
    href: "/automation",
    icon: "automation",
    section: "main",
    aliases: ["reminders", "recurring", "workflows", "schedules"],
    keywords: ["automations", "reminders", "recurring", "rules", "whatsapp"],
  },

  // ── Backward compatibility aliases (sidebarHidden) ─────────────────────
  {
    id: "parties",
    kind: "page",
    title: "Customers & Suppliers",
    description: "Legacy combined parties route (redirects to Customers).",
    href: "/parties",
    icon: "parties",
    sidebarHidden: true,
    keywords: ["parties", "customers", "suppliers"],
  },
  {
    id: "items",
    kind: "page",
    title: "Items",
    description: "Product & service catalog alias.",
    href: "/items",
    icon: "items",
    sidebarHidden: true,
    keywords: ["items"],
  },
  {
    id: "stock",
    kind: "page",
    title: "Stock",
    description: "Warehouse inventory levels alias.",
    href: "/stock",
    icon: "stock",
    sidebarHidden: true,
    keywords: ["stock"],
  },
  {
    id: "business.dashboard",
    kind: "page",
    title: "Dashboard",
    description: "Business dashboard alias (redirects to Home).",
    href: "/dashboard",
    icon: "dashboard",
    sidebarHidden: true,
    keywords: ["dashboard"],
  },
  {
    id: "books.entries",
    kind: "page",
    title: "All entries",
    description: "All entries alias.",
    href: "/vouchers",
    icon: "entries",
    sidebarHidden: true,
    keywords: ["entries"],
  },
  {
    id: "books.accounts",
    kind: "page",
    title: "Chart of accounts",
    description: "Chart of accounts alias.",
    href: "/accounts",
    icon: "accounts",
    sidebarHidden: true,
    keywords: ["accounts"],
  },
  {
    id: "books.gst",
    kind: "page",
    title: "GST",
    description: "GST hub alias.",
    href: "/gst",
    icon: "gst",
    sidebarHidden: true,
    keywords: ["gst"],
  },
  {
    id: "books.imports",
    kind: "page",
    title: "Imports",
    description: "Imports alias.",
    href: "/imports",
    icon: "imports",
    sidebarHidden: true,
    keywords: ["imports"],
  },
  {
    id: "books.activity",
    kind: "page",
    title: "Activity",
    description: "Activity audit trail alias.",
    href: "/activity",
    icon: "activity",
    sidebarHidden: true,
    keywords: ["activity"],
  },

  // ── Additional static routes (searchable & route-coverage verified) ─────
  {
    id: "gst.compliance",
    kind: "page",
    title: "GST Compliance & Filings",
    description: "Period-wise GSTR-1 and GSTR-3B filing readiness and due dates.",
    href: "/gst/compliance",
    icon: "gst",
    keywords: ["gst compliance", "gstr-1", "gstr-3b", "filing", "due dates"],
    sidebarHidden: true,
  },
  {
    id: "gst.e-invoices",
    kind: "page",
    title: "e-Invoices & e-Way Bills",
    description: "IRN generation, QR codes, and e-Way bill tracking.",
    href: "/gst/e-invoices",
    icon: "gst",
    keywords: ["e-invoice", "irn", "e-way bill", "nic", "irp"],
    sidebarHidden: true,
  },
  {
    id: "gst.rates",
    kind: "page",
    title: "GST Tax Rates",
    description: "Manage CGST, SGST, IGST, and Cess rate slabs.",
    href: "/gst/rates",
    icon: "gst",
    keywords: ["gst rates", "cgst", "sgst", "igst", "cess", "slabs"],
    sidebarHidden: true,
  },
  {
    id: "gst.settings",
    kind: "page",
    title: "GST Settings",
    description: "Configure GSTIN, filing frequency, composition, and RCM defaults.",
    href: "/gst/settings",
    icon: "gst",
    keywords: ["gst settings", "gstin", "composition", "rcm"],
    sidebarHidden: true,
  },
  {
    id: "gst.tds-tcs",
    kind: "page",
    title: "TDS & TCS",
    description: "Section-wise TDS deductions, TCS collections, and challan tracking.",
    href: "/gst/tds-tcs",
    icon: "gst",
    keywords: ["tds", "tcs", "194c", "194j", "206c", "income tax"],
    sidebarHidden: true,
  },
  {
    id: "billing",
    kind: "page",
    title: "Billing & Subscription",
    description: "Manage your Indisoftpro plan, trial status, and invoices.",
    href: "/billing",
    icon: "wallet",
    keywords: ["billing", "subscription", "plan", "trial", "upgrade", "cashfree"],
    sidebarHidden: true,
  },
  {
    id: "billing.plans",
    kind: "page",
    title: "Plans & Pricing",
    description: "Compare Growth and Enterprise plans and upgrade your workspace.",
    href: "/billing/plans",
    icon: "wallet",
    keywords: ["plans", "pricing", "upgrade", "subscribe"],
    sidebarHidden: true,
  },
  {
    id: "notifications",
    kind: "page",
    title: "Notices & Alerts",
    description: "All system alerts, compliance reminders, and import updates.",
    href: "/notifications",
    icon: "bell",
    keywords: ["notifications", "alerts", "notices", "reminders"],
    sidebarHidden: true,
  },
  {
    id: "assistant",
    kind: "page",
    title: "Indi AI Assistant",
    description: "Chat with Indi to draft entries, query books, and check GST.",
    href: "/assistant",
    icon: "sparkles",
    keywords: ["indi", "ai", "assistant", "copilot", "chat"],
    sidebarHidden: true,
  },
  {
    id: "reports.ai",
    kind: "page",
    title: "AI Reports",
    description: "AI-generated narrative insights and anomaly summaries.",
    href: "/reports/ai",
    icon: "sparkles",
    keywords: ["ai reports", "insights", "indi reports"],
    sidebarHidden: true,
  },
  {
    id: "portfolio",
    kind: "page",
    title: "Multi-Company Portfolio",
    description: "Cross-company overview for accountants and business groups.",
    href: "/portfolio",
    icon: "briefcase",
    keywords: ["portfolio", "multi company", "ca", "group"],
    sidebarHidden: true,
  },
  {
    id: "books.accounts.alias",
    kind: "page",
    title: "Books Accounts",
    description: "Chart of accounts (books alias).",
    href: "/books/accounts",
    icon: "accounts",
    keywords: ["books accounts"],
    sidebarHidden: true,
  },
  {
    id: "money.coa.alias",
    kind: "page",
    title: "Money Chart of Accounts",
    description: "Chart of accounts (money alias).",
    href: "/money/chart-of-accounts",
    icon: "accounts",
    keywords: ["money chart of accounts"],
    sidebarHidden: true,
  },
  {
    id: "import.legacy",
    kind: "page",
    title: "Import Data",
    description: "Upload Tally XML, Excel, or CSV migration files.",
    href: "/import",
    icon: "imports",
    keywords: ["import", "upload", "tally", "migration"],
    sidebarHidden: true,
  },
  {
    id: "vouchers.new",
    kind: "page",
    title: "New Voucher Entry",
    description: "Create a new sales, purchase, receipt, payment, or journal entry.",
    href: "/vouchers/new",
    icon: "plus",
    keywords: ["new voucher", "new entry", "create invoice"],
    sidebarHidden: true,
  },
  {
    id: "items.new",
    kind: "page",
    title: "New Item",
    description: "Add a new stock item or service to your catalog.",
    href: "/items/new",
    icon: "plus",
    keywords: ["new item", "add product", "create sku"],
    sidebarHidden: true,
  },
  {
    id: "purchases.orders.new",
    kind: "page",
    title: "New Purchase Order",
    description: "Create and submit a supplier purchase order.",
    href: "/purchases/orders/new",
    icon: "plus",
    keywords: ["new po", "create purchase order"],
    sidebarHidden: true,
  },
  {
    id: "purchases.grn.new",
    kind: "page",
    title: "New Goods Receipt (GRN)",
    description: "Record physical goods received against one or more POs.",
    href: "/purchases/grn/new",
    icon: "plus",
    keywords: ["new grn", "receive goods", "challan"],
    sidebarHidden: true,
  },

  // ── Settings sections (reorganized into 5 clear group headings) ──────────

  // Group: "Your account"
  {
    id: "settings.profile",
    kind: "setting",
    title: "Profile",
    description: "Company identity, contact info, and legal registration.",
    href: "/settings/profile",
    icon: "building",
    section: "settings",
    group: "Your account",
    keywords: ["business profile", "company", "gstin", "pan", "address", "general"],
    aliases: ["general", "profile"],
  },
  {
    id: "settings.appearance",
    kind: "setting",
    title: "Appearance",
    description: "Theme, density, reduced motion, and contrast display preferences.",
    href: "/settings/appearance",
    icon: "sliders",
    section: "settings",
    group: "Your account",
    keywords: ["appearance", "accessibility", "theme", "dark mode", "reduced motion"],
    aliases: ["theme", "accessibility"],
  },

  // Group: "Business"
  {
    id: "settings.books",
    kind: "setting",
    title: "Books & periods",
    description: "Financial years, numbering series, procurement, and GST defaults.",
    href: "/settings/books",
    icon: "books",
    section: "settings",
    group: "Business",
    keywords: ["books", "financial year", "fy", "numbering", "series", "invoicing", "tax", "godowns"],
    aliases: ["financial-year", "numbering", "tax", "godowns"],
  },
  {
    id: "settings.templates",
    kind: "setting",
    title: "Templates",
    description: "Document header, branding, bank details, UPI QR, and footer notes.",
    href: "/settings/templates",
    icon: "printer",
    section: "settings",
    group: "Business",
    keywords: ["print", "pdf", "templates", "branding", "logo", "signature", "bank details"],
    aliases: ["branding", "print"],
  },

  // Group: "People & approvals"
  {
    id: "settings.team",
    kind: "setting",
    title: "Team & roles",
    description: "Team members, role permissions, 2FA, and user invites.",
    href: "/settings/team",
    icon: "users",
    section: "settings",
    group: "People & approvals",
    keywords: ["users", "roles", "team", "members", "invite", "rbac", "2fa"],
    aliases: ["members", "roles"],
  },
  {
    id: "settings.procurement.release-strategy",
    kind: "setting",
    title: "PO approval rules",
    description: "Multi-level purchase order release and approval workflow strategy.",
    href: "/settings/procurement/release-strategy",
    icon: "file-text",
    section: "settings",
    group: "People & approvals",
    keywords: ["po approvals", "release strategy", "procurement rules", "approvals"],
    aliases: ["release-strategy", "po-approval-rules", "approvals"],
  },

  // Group: "Money"
  {
    id: "settings.billing",
    kind: "setting",
    title: "Billing & plan",
    description: "Subscription tier, usage quotas, payment methods, and receipts.",
    href: "/settings/billing",
    icon: "wallet",
    section: "settings",
    group: "Money",
    keywords: ["plans", "billing", "subscription", "upgrade", "payment method"],
    aliases: ["subscription", "plans"],
  },

  // Group: "Data & connections"
  {
    id: "settings.backup",
    kind: "setting",
    title: "Backups & feeds",
    description: "Automated backups, bank feeds, and export files.",
    href: "/settings/backup",
    icon: "download",
    section: "settings",
    group: "Data & connections",
    keywords: ["backup", "connected accounts", "integrations", "export", "restore"],
    aliases: ["integrations", "export"],
  },
  {
    id: "settings.messaging",
    kind: "setting",
    title: "Messaging",
    description: "WhatsApp, Email (Resend), SMS DLT status, and payment notifications.",
    href: "/settings/messaging",
    icon: "message",
    section: "settings",
    group: "Data & connections",
    keywords: ["messaging", "reminders", "whatsapp", "email", "sms", "communication"],
    aliases: ["communication", "reminders", "channels"],
  },
  {
    id: "settings.assistant",
    kind: "setting",
    title: "AI assistant",
    description: "Hosted model consent, quotas, confirmed business notes, and profile.",
    href: "/settings/assistant",
    icon: "sparkles",
    section: "settings",
    group: "Data & connections",
    keywords: ["ai assistant", "indi", "consent", "notes", "memory"],
    aliases: ["ai", "what-the-assistant-knows"],
  },
  {
    id: "settings.developer",
    kind: "setting",
    title: "Developer & API",
    description: "Company identifiers, API tokens, and danger zone.",
    href: "/settings/developer",
    icon: "code",
    section: "settings",
    group: "Data & connections",
    keywords: ["developer", "api", "tokens", "danger zone", "data"],
    aliases: ["danger", "api"],
  },

  // ── Reports (from reportCatalogue) ──────────────────────────────────────
  ...REPORT_ENTRIES,

  // ── Quick Actions ───────────────────────────────────────────────────────
  {
    id: "action.new.sale",
    kind: "action",
    title: "New sales invoice",
    description: "Create a GST-compliant tax invoice for a customer.",
    href: "/vouchers/new?flow=sales",
    actionId: "entry.new.sale",
    icon: "plus",
    keywords: ["new invoice", "create sale", "bill customer"],
    shortcut: "N S",
  },
  {
    id: "action.new.purchase",
    kind: "action",
    title: "New purchase bill",
    description: "Record a vendor purchase bill or expense.",
    href: "/vouchers/new?flow=purchases",
    actionId: "entry.new.purchase",
    icon: "plus",
    keywords: ["new bill", "record purchase", "vendor invoice"],
    shortcut: "N P",
  },
  {
    id: "action.new.receipt",
    kind: "action",
    title: "Record receipt",
    description: "Record customer payment received against an open invoice.",
    href: "/vouchers/new?flow=receipt",
    actionId: "entry.new.receipt",
    icon: "credit-card",
    keywords: ["money in", "receive payment", "customer receipt"],
    shortcut: "N R",
  },
  {
    id: "action.new.payment",
    kind: "action",
    title: "Record payment",
    description: "Record vendor payout against an open bill.",
    href: "/vouchers/new?flow=payment",
    actionId: "entry.new.payment",
    icon: "credit-card",
    keywords: ["money out", "pay vendor", "supplier payment"],
  },
  {
    id: "action.new.journal",
    kind: "action",
    title: "New journal entry",
    description: "Post a manual double-entry journal adjustment.",
    href: "/vouchers/new?flow=journal",
    actionId: "entry.new.journal",
    icon: "entries",
    keywords: ["journal", "adjustment", "double entry"],
  },
  {
    id: "action.new.transfer",
    kind: "action",
    title: "Cash & bank transfer",
    description: "Record a contra transfer between cash and bank accounts.",
    href: "/vouchers/new?flow=transfer",
    actionId: "entry.new.transfer",
    icon: "arrow-left-right",
    keywords: ["contra", "transfer", "deposit", "withdrawal"],
  },
  {
    id: "action.new.po",
    kind: "action",
    title: "New purchase order",
    description: "Create a purchase order for a supplier.",
    href: "/purchases/orders/new",
    actionId: "procurement.new.po",
    icon: "plus",
    keywords: ["new po", "purchase order"],
  },
  {
    id: "action.new.grn",
    kind: "action",
    title: "New goods receipt (GRN)",
    description: "Receive goods against one or more purchase orders.",
    href: "/purchases/grn/new",
    actionId: "procurement.new.grn",
    icon: "plus",
    keywords: ["new grn", "goods receipt", "challan"],
  },
  {
    id: "action.new.item",
    kind: "action",
    title: "Add item",
    description: "Create a new product or service with HSN/SAC and GST rate.",
    href: "/items/new",
    actionId: "master.new.item",
    icon: "plus",
    keywords: ["add item", "new product", "create sku"],
  },
  {
    id: "action.new.party",
    kind: "action",
    title: "Add party",
    description: "Create a new customer or supplier ledger.",
    href: "/parties",
    actionId: "master.new.party",
    icon: "plus",
    keywords: ["add party", "new customer", "new supplier", "gstin"],
  },
  {
    id: "action.new.account",
    kind: "action",
    title: "Add account",
    description: "Create a new ledger account in the chart of accounts.",
    href: "/accounts",
    actionId: "master.new.account",
    icon: "plus",
    keywords: ["add account", "new ledger", "chart of accounts"],
  },
  {
    id: "action.company.new",
    kind: "action",
    title: "Create company",
    description: "Set up a new company workspace and financial year.",
    href: "/onboarding?new=1",
    actionId: "company.new",
    icon: "building",
    keywords: ["create company", "new company", "onboarding"],
  },
  {
    id: "action.team.invite",
    kind: "action",
    title: "Invite member",
    description: "Invite an accountant, staff member, or viewer to your company.",
    href: "/settings/team",
    actionId: "team.invite",
    icon: "users",
    keywords: ["invite", "member", "accountant", "ca", "team"],
  },
  {
    id: "action.company.switch",
    kind: "action",
    title: "Switch company",
    description: "Open the company switcher to change active workspace.",
    actionId: "company.switch",
    icon: "building",
    keywords: ["switch company", "change company", "workspace"],
  },
  {
    id: "action.theme.toggle",
    kind: "action",
    title: "Toggle theme",
    description: "Switch between light and dark appearance.",
    actionId: "theme.toggle",
    icon: "moon",
    keywords: ["theme", "dark mode", "light mode", "appearance"],
  },
  {
    id: "action.sidebar.toggle",
    kind: "action",
    title: "Toggle sidebar",
    description: "Collapse or expand the navigation sidebar.",
    actionId: "sidebar.toggle",
    icon: "panel-left",
    keywords: ["sidebar", "collapse", "rail", "expand"],
    shortcut: "[",
  },
  {
    id: "action.ai.ask",
    kind: "action",
    title: "Ask Indi AI assistant",
    description: "Open the Indi side panel to ask accounting or GST questions.",
    actionId: "ai.ask",
    icon: "sparkles",
    keywords: ["indi", "ai", "assistant", "ask", "help"],
    shortcut: "Ctrl J",
  },
];

// Validate every manifest entry at module load time with zod
export const NAV_MANIFEST: readonly NavEntry[] = z
  .array(navEntrySchema)
  .parse(RAW_MANIFEST);

export const NAV_BY_ID: ReadonlyMap<string, NavEntry> = new Map(
  NAV_MANIFEST.map((entry) => [entry.id, entry]),
);

/**
 * Returns primary navigation entries (Home, Sales, Purchases, Banking, Inventory, Accounting, Reports, Automations).
 */
export function getSidebarMainEntries(): NavEntry[] {
  return NAV_MANIFEST.filter(
    (e) =>
      e.section === "main" &&
      !e.parentId &&
      !e.sidebarHidden &&
      e.kind === "page",
  );
}

/**
 * Returns declared children belonging to a parent entry.
 */
export function getSidebarChildren(parentId: string): NavEntry[] {
  return NAV_MANIFEST.filter(
    (e) => e.parentId === parentId && !e.sidebarHidden,
  );
}

/**
 * Legacy group helper for backward-compatibility.
 */
export function getSidebarSectionEntries(
  section: "business" | "books",
  hideAdvanced = false,
): NavEntry[] {
  return NAV_MANIFEST.filter(
    (e) =>
      e.section === section &&
      !e.parentId &&
      !e.sidebarHidden &&
      (!hideAdvanced || !e.advanced),
  );
}

/**
 * Resolves presentation style ("inline" accordion vs "secondary" sidebar) for a parent entry.
 * Stable across Beginner and Advanced modes: calculated against declared children in manifest.
 */
export function resolvePresentation(
  parent: NavEntry,
  allEntries: readonly NavEntry[] = NAV_MANIFEST,
): "inline" | "secondary" {
  if (parent.presentation === "inline" || parent.presentation === "secondary") {
    return parent.presentation;
  }
  const billingEnabled =
    typeof process !== "undefined" &&
    (process.env.NEXT_PUBLIC_BILLING_ENABLED === "true" ||
      process.env.NODE_ENV !== "production");

  const declaredChildren = allEntries.filter((e) => {
    if (e.parentId !== parent.id || e.sidebarHidden) return false;
    if (e.id === "settings.billing" && !billingEnabled) return false;
    return true;
  });

  return declaredChildren.length >= SECONDARY_NAV_MIN_CHILDREN
    ? "secondary"
    : "inline";
}

/**
 * Returns true if the parent entry resolves to a dedicated secondary sidebar.
 */
export function isSecondaryParent(entry: NavEntry): boolean {
  return resolvePresentation(entry) === "secondary";
}

export type ParentRenderMode =
  | { mode: "hidden" }
  | { mode: "direct"; child: NavEntry }
  | { mode: "inline"; children: NavEntry[] }
  | { mode: "secondary"; children: NavEntry[] };

/**
 * Resolves per-user rendering for a section taking permissions and Beginner mode into account.
 */
export function resolveParentRenderMode(
  parent: NavEntry,
  options?: { hideAdvanced?: boolean; permissions?: string[] },
): ParentRenderMode {
  const hideAdvanced = options?.hideAdvanced ?? false;
  const userPerms = options?.permissions;

  const declared = getSidebarChildren(parent.id);
  if (declared.length === 0) {
    return { mode: "direct", child: parent };
  }

  const visibleChildren = declared.filter((e) => {
    if (hideAdvanced && e.advanced) return false;
    if (e.requires && userPerms && !userPerms.includes(e.requires)) return false;
    return true;
  });

  if (visibleChildren.length === 0) {
    return { mode: "hidden" };
  }
  if (visibleChildren.length === 1) {
    return { mode: "direct", child: visibleChildren[0]! };
  }

  const presentation = resolvePresentation(parent);
  if (presentation === "secondary") {
    return { mode: "secondary", children: visibleChildren };
  }
  return { mode: "inline", children: visibleChildren };
}

/**
 * Pure function to retrieve secondary navigation groups for a given parent.
 */
export function getSecondaryNav(
  parentId: string,
  options?: {
    hideAdvanced?: boolean;
    permissions?: string[];
  },
): {
  parent: NavEntry;
  groups: Array<{ heading?: string; items: NavEntry[] }>;
} | null {
  const parent = NAV_BY_ID.get(parentId);
  if (!parent) return null;

  const hideAdvanced = options?.hideAdvanced ?? false;
  const userPerms = options?.permissions;

  const children = NAV_MANIFEST.filter((e) => {
    if (e.parentId !== parentId || e.sidebarHidden) return false;
    if (hideAdvanced && e.advanced) return false;
    if (e.requires && userPerms && !userPerms.includes(e.requires)) return false;
    return true;
  });

  const groupMap = new Map<string, NavEntry[]>();
  for (const child of children) {
    const heading = child.group ?? "";
    const list = groupMap.get(heading);
    if (list) {
      list.push(child);
    } else {
      groupMap.set(heading, [child]);
    }
  }

  const groups: Array<{ heading?: string; items: NavEntry[] }> = [];
  for (const [heading, items] of groupMap.entries()) {
    groups.push({
      heading: heading || undefined,
      items,
    });
  }

  return { parent, groups };
}

/**
 * Returns owning parent and child for a given pathname and optional search params.
 * Longest matching route and exact matchers take precedence.
 */
export function getSectionForPath(
  pathname: string,
  searchParams?:
    | { type?: string | null; side?: string | null; flow?: string | null }
    | URLSearchParams
    | string,
): { parent: NavEntry; child?: NavEntry } | null {
  let typeParam: string | null = null;
  let sideParam: string | null = null;
  let flowParam: string | null = null;
  let fullQuery = "";

  if (typeof searchParams === "string") {
    const usp = new URLSearchParams(searchParams);
    typeParam = usp.get("type");
    sideParam = usp.get("side");
    flowParam = usp.get("flow");
    fullQuery = searchParams;
  } else if (searchParams instanceof URLSearchParams) {
    typeParam = searchParams.get("type");
    sideParam = searchParams.get("side");
    flowParam = searchParams.get("flow");
    fullQuery = searchParams.toString();
  } else if (searchParams) {
    typeParam = searchParams.type ?? null;
    sideParam = searchParams.side ?? null;
    flowParam = searchParams.flow ?? null;
  }

  const searchParamsObj = { type: typeParam, side: sideParam };
  const fullPath = fullQuery ? `${pathname}?${fullQuery}` : pathname;

  type Candidate = { entry: NavEntry; score: number };
  const candidates: Candidate[] = [];

  for (const entry of NAV_MANIFEST) {
    if (entry.sidebarHidden && !entry.parentId) continue;

    let score = 0;

    // 1. Explicit matchers check
    if (entry.matchers && entry.matchers.length > 0) {
      for (const m of entry.matchers) {
        if (m.includes("?")) {
          if (fullPath === m || fullPath.startsWith(`${m}&`)) {
            score = Math.max(score, 1000 + m.length);
          }
        } else if (pathname === m || pathname.startsWith(`${m}/`)) {
          score = Math.max(score, 800 + m.length);
        }
      }
    }

    // 2. Query param matching
    if (entry.matchType && pathname === "/vouchers") {
      const normalized = typeParam === "purchase" ? "purchases" : typeParam;
      if (normalized === entry.matchType) {
        score = Math.max(score, 900);
      }
    }

    if (entry.matchSide && pathname === "/parties") {
      if (sideParam === entry.matchSide) {
        score = Math.max(score, 900);
      }
    }

    // 3. Path prefix matching
    if (entry.matchPathPrefix) {
      if (
        pathname === entry.matchPathPrefix ||
        pathname.startsWith(`${entry.matchPathPrefix}/`)
      ) {
        score = Math.max(score, 500 + entry.matchPathPrefix.length);
      }
    }

    // 4. Standard href matching
    if (entry.href) {
      const [basePath, queryPart] = entry.href.split("?");
      if (basePath) {
        if (queryPart) {
          if (basePath === pathname) {
            const required = new URLSearchParams(queryPart);
            let match = true;
            for (const [k, v] of required.entries()) {
              if (k === "type" && typeParam !== v) match = false;
              if (k === "side" && sideParam !== v) match = false;
              if (k === "flow" && flowParam !== v) match = false;
            }
            if (match) {
              score = Math.max(score, 700 + entry.href.length);
            }
          }
        } else if (basePath === "/" && pathname === "/") {
          score = Math.max(score, 100);
        } else if (basePath !== "/" && (pathname === basePath || pathname.startsWith(`${basePath}/`))) {
          score = Math.max(score, 200 + basePath.length);
        }
      }
    }

    if (score > 0) {
      candidates.push({ entry, score });
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0]!.entry;

  if (best.parentId) {
    const parent = NAV_BY_ID.get(best.parentId);
    if (parent) {
      return { parent, child: best };
    }
  }

  return { parent: best, child: undefined };
}

export function getSettingsEntries(includeBilling = true): NavEntry[] {
  return NAV_MANIFEST.filter(
    (e) =>
      e.kind === "setting" &&
      e.section === "settings" &&
      (includeBilling || e.id !== "settings.billing"),
  );
}

export function resolveSettingsEntry(rawSection?: string): NavEntry {
  const entries = getSettingsEntries(true);
  if (!rawSection) return entries[0]!;
  const slug = rawSection.toLowerCase();
  const found = entries.find(
    (e) =>
      e.id === `settings.${slug}` ||
      e.href === `/settings/${slug}` ||
      e.aliases?.includes(slug),
  );
  return found ?? entries[0]!;
}

export function isNavEntryActive(
  entry: NavEntry,
  pathname: string,
  searchParams?: { type?: string | null; side?: string | null },
): boolean {
  const currentType = searchParams?.type ?? null;
  const currentSide = searchParams?.side ?? null;

  if (entry.matchType) {
    const normalized = currentType === "purchase" ? "purchases" : currentType;
    return pathname === "/vouchers" && normalized === entry.matchType;
  }
  if (entry.matchSide) {
    return pathname === "/parties" && currentSide === entry.matchSide;
  }
  if (entry.matchPathPrefix) {
    return (
      pathname === entry.matchPathPrefix ||
      pathname.startsWith(`${entry.matchPathPrefix}/`)
    );
  }
  if (!entry.href) return false;
  const [basePath] = entry.href.split("?");
  if (!basePath) return false;
  if (basePath === "/") return pathname === "/";
  if (basePath === "/vouchers" && !entry.href.includes("?")) {
    return pathname === "/vouchers" && !currentType;
  }
  if (basePath === "/parties" && !entry.href.includes("?")) {
    return pathname === "/parties" && !currentSide;
  }
  return pathname === basePath || pathname.startsWith(`${basePath}/`);
}

export function getCompactManifestForAi(hideAdvanced = false) {
  return NAV_MANIFEST.filter((e) => !hideAdvanced || !e.advanced).map((e) => ({
    id: e.id,
    kind: e.kind,
    title: e.title,
    description: e.description,
    keywords: e.keywords.slice(0, 6),
  }));
}
