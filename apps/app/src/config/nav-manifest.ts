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
  "money-in",
  "money-out",
  "bill",
  "store",
  "clipboard",
  "truck",
  "table",
  "delivery-box",
  "repeat",
  "clock",
  "tag",
  "user",
  "cart",
  "calculator",
  "undo",
  "boxes",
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
  presentation: z
    .enum(["auto", "inline", "secondary"])
    .default("auto")
    .optional(),
  landingChildId: z.string().optional(),
  matchers: z.array(z.string()).optional(),
  badgeKey: z.string().optional(),
  requires: navPermissionSchema.optional(),
  badge: z.enum(["new", "beta"]).optional(),
  /** Hidden from sidebar tree (still indexed for search, breadcrumbs, AI, and route coverage). */
  sidebarHidden: z.boolean().optional(),
  /** Extra path prefixes (segment-aware, query ignored) owned by this entry. */
  matchPathPrefix: z.string().optional(),
  /** Keyboard shortcut display hint (e.g. "G H"). */
  shortcut: z.string().optional(),
  /** Whether this entry can be starred into Favorites (default: true for leaf pages & section children; false for Home, parents with children, and Settings). */
  starrable: z.boolean().optional(),
  /** Visible in sidebar navigation only when the tenant has enabled Cost & profit centres. */
  cpcOnly: z.boolean().optional(),
});

export type NavEntry = z.infer<typeof navEntrySchema>;

/** Minimum declared children threshold for automatic secondary sidebar presentation (> 5 sub-tabs). */
export const SECONDARY_NAV_MIN_CHILDREN = 6;

const REPORT_KEYWORDS: Record<string, string[]> = {
  "trial-balance": ["trial balance", "tb", "balances", "debit", "credit"],
  "profit-loss": ["p&l", "pnl", "profit and loss", "income statement"],
  "balance-sheet": [
    "bs",
    "balance sheet",
    "assets",
    "liabilities",
    "schedule iii",
  ],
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

const REPORT_ENTRIES: NavEntry[] = reportCatalogue
  .filter((r) => r.id !== "sales-register" && r.id !== "purchase-register")
  .map((r) => {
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
    matchers: ["/dashboard"],
    aliases: ["dashboard", "overview", "summary"],
    keywords: ["home", "start", "workspace", "overview", "today", "dashboard"],
    shortcut: "G H",
  },

  // 1b. Work Hub — leaf
  {
    id: "work",
    kind: "page",
    title: "Work Hub",
    description: "Team tasks, daily catch-up items, and live progress board.",
    href: "/work",
    icon: "clipboard",
    section: "main",
    group: "business",
    aliases: ["tasks", "kanban", "board", "workhub", "my day"],
    keywords: ["work", "tasks", "kanban", "todo", "my day", "team"],
    shortcut: "G W",
  },

  // 2. Sales — presentation: secondary, landing = Invoices
  {
    id: "sales",
    kind: "page",
    title: "Sales",
    description:
      "Sales invoices, credit notes, customer receipts, and register.",
    icon: "sales",
    section: "main",
    group: "business",
    presentation: "secondary",
    landingChildId: "sales.invoices",
    keywords: [
      "sales",
      "invoices",
      "billing",
      "outward",
      "revenue",
      "tax invoice",
    ],
  },
  {
    id: "sales.quotations",
    kind: "page",
    title: "Quotations",
    description: "Price quotes and proposals that convert into sales orders.",
    href: "/sales/quotations",
    icon: "clipboard",
    parentId: "sales",
    section: "main",
    group: "Orders & quotes",
    aliases: ["quotes", "estimates", "proposals"],
    keywords: ["quotation", "quote", "estimate", "proposal", "sales quote"],
  },
  {
    id: "sales.orders",
    kind: "page",
    title: "Sales orders",
    description:
      "Customer orders with approval workflow, stock reservation, and partial billing.",
    href: "/sales/orders",
    icon: "cart",
    parentId: "sales",
    section: "main",
    group: "Orders & quotes",
    aliases: ["so", "customer orders", "pending orders"],
    keywords: ["sales order", "order", "reservation", "backorder", "approval"],
  },
  {
    id: "sales.deliveries",
    kind: "page",
    title: "Delivery notes",
    description: "Dispatched shipments and challans linked to sales orders.",
    href: "/sales/deliveries",
    icon: "truck",
    parentId: "sales",
    section: "main",
    group: "Orders & quotes",
    aliases: ["delivery challan", "dn", "dispatch"],
    keywords: ["delivery note", "challan", "dispatch", "shipment", "dn"],
  },
  {
    id: "sales.invoices",
    kind: "page",
    title: "Invoices",
    description:
      "Create, send, and track GST tax invoices and bills of supply.",
    href: "/sales/invoices",
    matchers: ["/sales"],
    icon: "file-text",
    parentId: "sales",
    section: "main",
    group: "Transactions",
    shortcut: "G I",
    keywords: ["invoice", "sales", "bill", "tax invoice", "b2b", "b2c"],
  },
  {
    id: "sales.settle",
    kind: "page",
    title: "Settle bills",
    description:
      "Match open customer invoices against advances, receipts, and credit notes.",
    href: "/sales/settle",
    icon: "repeat",
    parentId: "sales",
    section: "main",
    group: "Transactions",
    aliases: ["settlement", "knock off", "reconcile bills", "against bill"],
    keywords: [
      "settle",
      "bill-wise",
      "knock off",
      "against reference",
      "advance adjustment",
    ],
  },
  {
    id: "sales.receipts",
    kind: "page",
    title: "Payments received",
    description: "Money received from customers against invoices or advance.",
    href: "/sales/payments-received",
    icon: "money-in",
    parentId: "sales",
    section: "main",
    group: "Transactions",
    shortcut: "G P",
    aliases: ["receipts", "receipt voucher", "money in", "payment receipts"],
    keywords: [
      "receipt",
      "money in",
      "collection",
      "customer payment",
      "upi",
      "payments received",
    ],
  },
  {
    id: "sales.credit-notes",
    kind: "page",
    title: "Credit notes",
    description: "Sales returns, rate adjustments, and GST credit notes.",
    href: "/sales/credit-notes",
    icon: "receipt",
    parentId: "sales",
    section: "main",
    group: "Transactions",
    aliases: ["sales return", "refund"],
    keywords: ["credit note", "sales return", "cdnr", "refund"],
  },
  {
    id: "sales.customers",
    kind: "page",
    title: "Customers",
    description: "Customer directory, GSTINs, credit limits, and receivables.",
    href: "/sales/customers",
    icon: "user",
    parentId: "sales",
    section: "main",
    group: "Customers & records",
    shortcut: "G C",
    matchers: ["/parties"],
    keywords: ["customers", "clients", "debtors", "sundry debtors", "buyers"],
  },
  {
    id: "sales.register",
    kind: "page",
    title: "Sales register",
    description: "Chronological register of all posted sales invoices.",
    href: "/sales/register",
    matchers: ["/reports/sales-register"],
    icon: "table",
    parentId: "sales",
    section: "main",
    group: "Customers & records",
    aliases: ["sales book", "sales report"],
    keywords: [
      "sales register",
      "gstr-1",
      "outward register",
      "sales book",
      "sales report",
    ],
  },

  // 3. Purchases — presentation: secondary, landing = Bills
  {
    id: "purchases",
    kind: "page",
    title: "Purchases",
    description:
      "Supplier bills, purchase orders, GRNs, debit notes, and payouts.",
    icon: "purchases",
    section: "main",
    group: "business",
    presentation: "secondary",
    landingChildId: "purchases.bills",
    keywords: [
      "purchases",
      "bills",
      "procurement",
      "vendors",
      "expenses",
      "inward",
    ],
  },
  {
    id: "purchases.orders",
    kind: "page",
    title: "Purchase orders",
    description: "Issue and approve supplier purchase orders before delivery.",
    href: "/purchases/orders",
    icon: "clipboard",
    parentId: "purchases",
    section: "main",
    group: "Transactions",
    aliases: ["po", "order"],
    badgeKey: "poNeedsMyApproval",
    shortcut: "G O",
    keywords: ["po", "purchase order", "procurement", "order"],
  },
  {
    id: "purchases.grn",
    kind: "page",
    title: "Goods receipts (GRN)",
    description:
      "Log physical inward deliveries, challans, and quality inspection.",
    href: "/purchases/grn",
    icon: "delivery-box",
    parentId: "purchases",
    section: "main",
    group: "Transactions",
    aliases: ["goods received note", "inward", "receive stock"],
    keywords: ["grn", "goods receipt", "challan", "dc", "inward", "delivery"],
  },
  {
    id: "purchases.bills",
    kind: "page",
    title: "Bills",
    description: "Record and match supplier purchase bills and input GST.",
    href: "/purchases/bills",
    matchers: ["/purchases"],
    icon: "file-text",
    parentId: "purchases",
    section: "main",
    group: "Transactions",
    shortcut: "G B",
    aliases: ["purchase invoice", "supplier invoice", "expense"],
    keywords: [
      "purchase bill",
      "vendor bill",
      "inward invoice",
      "itc",
      "bills",
    ],
  },
  {
    id: "purchases.payments",
    kind: "page",
    title: "Payments made",
    description: "Record payouts to suppliers and allocate against open bills.",
    href: "/purchases/payments-made",
    icon: "money-out",
    parentId: "purchases",
    section: "main",
    group: "Transactions",
    aliases: [
      "vendor payment",
      "pay supplier",
      "money out",
      "supplier payments",
    ],
    keywords: [
      "supplier payment",
      "money out",
      "payout",
      "neft",
      "rtgs",
      "payments made",
    ],
  },
  {
    id: "purchases.debit-notes",
    kind: "page",
    title: "Debit notes",
    description: "Purchase returns and supplier debit note adjustments.",
    href: "/purchases/debit-notes",
    icon: "undo",
    parentId: "purchases",
    section: "main",
    group: "Transactions",
    aliases: ["purchase return"],
    keywords: ["debit note", "purchase return", "vendor claim"],
  },
  {
    id: "purchases.suppliers",
    kind: "page",
    title: "Suppliers",
    description: "Supplier directory, GSTINs, payment terms, and payables.",
    href: "/purchases/suppliers",
    icon: "parties",
    parentId: "purchases",
    section: "main",
    group: "Suppliers & records",
    shortcut: "G S",
    aliases: ["vendors"],
    keywords: ["suppliers", "vendors", "creditors", "sundry creditors"],
  },
  {
    id: "purchases.register",
    kind: "page",
    title: "Purchase register",
    description: "Chronological register of all posted purchase bills.",
    href: "/purchases/register",
    matchers: ["/reports/purchase-register"],
    icon: "table",
    parentId: "purchases",
    section: "main",
    group: "Suppliers & records",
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
    group: "business",
    shortcut: "G K",
    aliases: ["bank", "cash", "upi", "reconciliation", "statement"],
    keywords: [
      "banking",
      "money",
      "bank",
      "cash",
      "reconciliation",
      "brs",
      "upi",
      "statement",
    ],
  },

  // 5. Inventory — parent, secondary (7 children)
  {
    id: "inventory",
    kind: "page",
    title: "Inventory",
    description: "Product catalog, godowns, warehouse stock, and valuation.",
    icon: "inventory",
    section: "main",
    group: "business",
    presentation: "secondary",
    landingChildId: "inventory.items",
    keywords: [
      "inventory",
      "items",
      "products",
      "stock",
      "warehouse",
      "godown",
    ],
  },
  {
    id: "inventory.items",
    kind: "page",
    title: "Items",
    description:
      "Product & service catalog with HSN/SAC codes, GST rates, and pricing.",
    href: "/items",
    icon: "items",
    parentId: "inventory",
    section: "main",
    group: "Catalog & stock",
    shortcut: "G E",
    aliases: ["products", "services", "catalogue", "sku"],
    keywords: ["items", "products", "services", "sku", "hsn", "sac", "catalog"],
  },
  {
    id: "inventory.stock",
    kind: "page",
    title: "Stock",
    description:
      "Godown-wise inventory levels, batches, serials, and valuation.",
    href: "/stock",
    icon: "store",
    parentId: "inventory",
    section: "main",
    group: "Catalog & stock",
    aliases: ["godown", "warehouse", "stock levels"],
    keywords: [
      "stock",
      "inventory",
      "godown",
      "warehouse",
      "batch",
      "valuation",
    ],
  },
  {
    id: "inventory.batches",
    kind: "page",
    title: "Batch & expiry",
    description: "Batch-wise stock quantities and expiry status tracking.",
    href: "/inventory/batches",
    icon: "clock",
    parentId: "inventory",
    section: "main",
    group: "Catalog & stock",
    aliases: ["batches", "expiry"],
    keywords: ["batch", "expiry", "lot", "shelf life"],
  },
  {
    id: "inventory.units",
    kind: "page",
    title: "Units",
    description: "Measurement units with GST UQC codes and compound ratios.",
    href: "/inventory/units",
    icon: "sliders",
    parentId: "inventory",
    section: "main",
    group: "Masters & locations",
    aliases: ["uqc", "uom", "units of measure"],
    keywords: ["unit", "uqc", "nos", "kgs", "compound unit"],
  },
  {
    id: "inventory.groups",
    kind: "page",
    title: "Stock groups",
    description: "Hierarchical item groups and cost/profit defaults.",
    href: "/inventory/groups",
    icon: "boxes",
    parentId: "inventory",
    section: "main",
    group: "Masters & locations",
    aliases: ["item groups"],
    keywords: ["stock group", "group", "hierarchy"],
  },
  {
    id: "inventory.categories",
    kind: "page",
    title: "Categories",
    description: "Parallel item classification categories and brands.",
    href: "/inventory/categories",
    icon: "tag",
    parentId: "inventory",
    section: "main",
    group: "Masters & locations",
    aliases: ["stock categories"],
    keywords: ["category", "stock category", "classification"],
  },
  {
    id: "inventory.godowns",
    kind: "page",
    title: "Godowns",
    description: "Warehouses, store locations, state codes, and addresses.",
    href: "/inventory/godowns",
    icon: "building",
    parentId: "inventory",
    section: "main",
    group: "Masters & locations",
    aliases: ["warehouses", "locations"],
    keywords: ["godown", "warehouse", "location", "branch"],
  },

  // 6. Accounting — replaces the "Books" group; parent, secondary (5 children)
  {
    id: "accounting",
    kind: "page",
    title: "Accounting",
    description:
      "All transactions, day book, chart of accounts, GST, and audit trail.",
    icon: "entries",
    section: "main",
    group: "books",
    presentation: "secondary",
    landingChildId: "accounting.entries",
    keywords: [
      "accounting",
      "books",
      "vouchers",
      "journal",
      "entries",
      "ledgers",
      "gst",
    ],
  },
  {
    id: "accounting.entries",
    kind: "page",
    title: "All transactions",
    description:
      "Complete voucher daybook across sales, purchases, receipts, and journals.",
    href: "/vouchers",
    icon: "calculator",
    parentId: "accounting",
    section: "main",
    group: "Books",
    badgeKey: "draftCount",
    shortcut: "G A",
    aliases: ["day book", "vouchers", "journal", "entries", "all entries"],
    keywords: [
      "entries",
      "vouchers",
      "daybook",
      "journal",
      "transactions",
      "all transactions",
    ],
  },
  {
    id: "accounting.gst",
    kind: "page",
    title: "GST",
    description:
      "GSTR-1, GSTR-3B, e-Invoices, TDS/TCS, and tax compliance hub.",
    href: "/gst",
    icon: "gst",
    parentId: "accounting",
    section: "main",
    group: "Tax & Audit",
    shortcut: "G T",
    aliases: ["gstr", "returns", "tax", "e-invoice", "e-way bill"],
    keywords: [
      "gst",
      "gstr-1",
      "gstr-3b",
      "tax",
      "compliance",
      "e-invoice",
      "tds",
      "tcs",
    ],
  },
  {
    id: "accounting.imports",
    kind: "page",
    title: "Import data",
    description:
      "Import masters and vouchers from Tally XML, Busy, Excel, or CSV.",
    href: "/import",
    icon: "imports",
    parentId: "accounting",
    section: "main",
    group: "Data",
    matchers: ["/imports"],
    aliases: ["upload", "excel", "tally import", "imports"],
    keywords: [
      "imports",
      "tally",
      "busy",
      "excel",
      "csv",
      "migration",
      "import data",
    ],
  },
  {
    id: "accounting.captureInbox",
    kind: "page",
    title: "Capture inbox",
    description:
      "Review scanned supplier bills, PDFs, QR invoices, and phone photos before posting.",
    href: "/capture/inbox",
    icon: "imports",
    parentId: "accounting",
    section: "main",
    group: "Data",
    matchers: ["/capture", "/capture/inbox"],
    aliases: ["capture", "scan bill", "inbox", "ocr"],
    keywords: [
      "capture",
      "scan",
      "bill upload",
      "e-invoice qr",
      "share target",
      "inbox",
    ],
  },
  {
    id: "accounting.accounts",
    kind: "page",
    title: "Chart of accounts",
    description:
      "Account groups, ledgers, Schedule III heads, and opening balances.",
    href: "/accounts",
    icon: "accounts",
    parentId: "accounting",
    section: "main",
    group: "Books",
    advanced: true,
    matchers: ["/books/accounts", "/money/chart-of-accounts"],
    aliases: ["ledgers", "accounts", "account groups"],
    keywords: [
      "chart of accounts",
      "coa",
      "ledgers",
      "account groups",
      "schedule iii",
    ],
  },
  {
    id: "accounting.activity",
    kind: "page",
    title: "Audit trail",
    description:
      "Chronological audit trail of every accounting and settings change.",
    href: "/activity",
    icon: "activity",
    parentId: "accounting",
    section: "main",
    group: "Tax & Audit",
    advanced: true,
    aliases: ["activity", "log", "history", "changes"],
    keywords: ["activity", "audit trail", "logs", "history", "mca"],
  },
  {
    id: "accounting.cost-centres",
    kind: "page",
    title: "Cost centres",
    description: "Departments, projects, and overhead cost centre tree.",
    href: "/accounting/cost-centres",
    icon: "building",
    parentId: "accounting",
    section: "main",
    group: "Controlling",
    advanced: true,
    cpcOnly: true,
    aliases: ["department", "project", "cost centre"],
    keywords: [
      "cost centre",
      "cost center",
      "department",
      "project",
      "overhead",
    ],
  },
  {
    id: "accounting.profit-centres",
    kind: "page",
    title: "Profit centres",
    description:
      "Branches, stores, channels, and business units judged on profit.",
    href: "/accounting/profit-centres",
    icon: "store",
    parentId: "accounting",
    section: "main",
    group: "Controlling",
    advanced: true,
    cpcOnly: true,
    aliases: ["branch", "division", "segment", "profit centre"],
    keywords: [
      "profit centre",
      "profit center",
      "branch",
      "division",
      "segment",
    ],
  },
  {
    id: "accounting.budgets",
    kind: "page",
    title: "Budgets",
    description:
      "Monthly cost-centre & profit-centre budgets with variance control.",
    href: "/accounting/budgets",
    icon: "wallet",
    parentId: "accounting",
    section: "main",
    group: "Controlling",
    advanced: true,
    cpcOnly: true,
    aliases: ["budget", "plan vs actual"],
    keywords: ["budget", "plan", "variance", "forecast", "control"],
  },
  {
    id: "accounting.cost-allocation",
    kind: "page",
    title: "Cost allocation",
    description: "Indirect cost allocation cycles and statistical key figures.",
    href: "/accounting/cost-allocation",
    icon: "arrow-left-right",
    parentId: "accounting",
    section: "main",
    group: "Controlling",
    advanced: true,
    cpcOnly: true,
    aliases: ["allocation", "overhead", "cycles"],
    keywords: [
      "allocation",
      "cycle",
      "key figure",
      "reclassification",
      "overhead",
    ],
  },
  {
    id: "accounting.needs-allocation",
    kind: "page",
    title: "Needs allocation",
    description:
      "Exception queue for P&L entries missing a cost or profit centre.",
    href: "/reports/needs-allocation",
    icon: "clipboard",
    parentId: "accounting",
    section: "main",
    group: "Controlling",
    advanced: true,
    cpcOnly: true,
    aliases: ["unallocated", "needs allocation", "missing centre"],
    keywords: [
      "unallocated",
      "needs allocation",
      "exception",
      "cost centre",
      "profit centre",
    ],
  },
  {
    id: "accounting.cpc-reports",
    kind: "page",
    title: "Cost & profit reports",
    description:
      "Profit centre P&L, cost centre summary, cross-allocation matrix, and audit.",
    href: "/reports/cost-profit-centres",
    icon: "reports",
    parentId: "accounting",
    section: "main",
    group: "Controlling",
    advanced: true,
    cpcOnly: true,
    aliases: ["cpc reports", "profit centre p&l", "cost centre summary"],
    keywords: [
      "cost centre report",
      "profit centre p&l",
      "allocation matrix",
      "cpc",
      "audit",
    ],
  },
  {
    id: "accounting.cost-centres.wizard",
    kind: "page",
    title: "Cost & profit wizard",
    description:
      "3-step guided setup for cost centres, profit centres, and rules.",
    href: "/accounting/cost-centres/wizard",
    icon: "sliders",
    parentId: "accounting",
    section: "main",
    sidebarHidden: true,
    keywords: ["wizard", "setup", "cost centres", "profit centres"],
  },
  {
    id: "accounting.fixed-assets",
    kind: "page",
    title: "Fixed assets",
    description:
      "Fixed Asset Register comparing Companies Act SLM/WDV and Income Tax Act blocks.",
    href: "/accounting/fixed-assets",
    icon: "building",
    parentId: "accounting",
    section: "main",
    group: "Assets & Ops",
    advanced: true,
    keywords: ["fixed assets", "depreciation", "slm", "wdv", "schedule iii"],
  },
  {
    id: "accounting.amortization",
    kind: "page",
    title: "Amortization",
    description:
      "Prepaid expense and deferred revenue amortization draft schedules.",
    href: "/accounting/amortization",
    icon: "repeat",
    parentId: "accounting",
    section: "main",
    group: "Assets & Ops",
    advanced: true,
    keywords: ["amortization", "prepaid", "deferred", "month-end"],
  },
  {
    id: "accounting.approvals",
    kind: "page",
    title: "Approvals",
    description: "Maker-Checker approval inbox enforcing separation of duties.",
    href: "/approvals",
    icon: "clipboard",
    parentId: "accounting",
    section: "main",
    group: "Assets & Ops",
    keywords: ["approvals", "maker-checker", "rbac", "audit"],
  },
  {
    id: "accounting.integrations",
    kind: "page",
    title: "Integrations",
    description:
      "WhatsApp, Meta Commerce, Slack approvals, and TallyPrime sync hub.",
    href: "/integrations",
    icon: "arrow-left-right",
    parentId: "accounting",
    section: "main",
    group: "Data",
    keywords: ["integrations", "whatsapp", "meta", "slack", "tally", "webhook"],
  },
  {
    id: "accounting.manufacturing",
    kind: "page",
    title: "BOM",
    description:
      "Bill of Materials calculator, scrap allowance, and draft stock journals.",
    href: "/manufacturing",
    icon: "boxes",
    parentId: "accounting",
    section: "main",
    group: "Assets & Ops",
    advanced: true,
    keywords: ["manufacturing", "bom", "production", "scrap"],
  },
  {
    id: "purchases.three-way-match",
    kind: "page",
    title: "3-way match",
    description:
      "PO, GRN, and supplier invoice variance matching with draft debit notes.",
    href: "/purchases/three-way-match",
    icon: "clipboard",
    parentId: "purchases",
    section: "main",
    group: "business",
    advanced: true,
    keywords: ["3-way match", "po", "grn", "variance", "debit note"],
  },
  {
    id: "banking.reconcile",
    kind: "page",
    title: "Bank reconcile",
    description:
      "CSV/OFX statement upload, Sahamati AA consent, and draft recon matcher.",
    href: "/banking/reconcile",
    icon: "banking",
    parentId: "accounting",
    section: "main",
    group: "Assets & Ops",
    keywords: ["reconcile", "bank", "csv", "ofx", "account aggregator"],
  },
  {
    id: "banking.cashflow",
    kind: "page",
    title: "Cash flow forecast",
    description:
      "Rolling 30/60/90-day cash flow runway with MSME 45-day alerts.",
    href: "/banking/cashflow",
    icon: "wallet",
    parentId: "accounting",
    section: "main",
    group: "Assets & Ops",
    keywords: ["cash flow", "forecast", "runway", "msme", "43b"],
  },
  {
    id: "reports.consolidation",
    kind: "page",
    title: "Consolidation",
    description:
      "Multi-entity Trial Balance, P&L, Balance Sheet, and IC eliminations.",
    href: "/reports/consolidation",
    icon: "building",
    parentId: "reports",
    section: "main",
    group: "Insights & Live",
    advanced: true,
    keywords: ["consolidation", "multi-entity", "inter-company", "group"],
  },

  // 7. Reports — leaf
  {
    id: "reports",
    kind: "page",
    title: "Reports",
    description:
      "Financial statements, registers, ageing, and GST/TDS reports.",
    href: "/reports",
    icon: "reports",
    section: "main",
    group: "books",
    shortcut: "G R",
    aliases: ["p&l", "balance sheet", "trial balance", "ageing", "gst report"],
    keywords: [
      "reports",
      "statements",
      "analytics",
      "trial balance",
      "p&l",
      "balance sheet",
    ],
  },
  {
    id: "reports.analytics",
    kind: "page",
    title: "Analytics dashboard",
    description:
      "KPI sparklines, revenue trends, GST ITC vs output, and collection cohorts.",
    href: "/analytics",
    icon: "dashboard",
    parentId: "reports",
    section: "main",
    group: "Insights & Live",
    aliases: ["analytics", "kpis", "cohorts", "trends"],
    keywords: ["analytics", "kpi", "cohort", "sparkline", "revenue"],
  },
  {
    id: "reports.live",
    kind: "page",
    title: "Live view",
    description: "Real-time today's vouchers, collections, and cash position.",
    href: "/analytics/live",
    icon: "activity",
    parentId: "reports",
    section: "main",
    group: "Insights & Live",
    aliases: ["live analytics", "live view", "real-time"],
    keywords: ["live", "today", "pulse", "cash"],
  },
  // ── Curated TallyPrime-aligned Reports Secondary Sidebar (> 5 sub-tabs) ──
  {
    id: "reports.balance-sheet",
    kind: "page",
    title: "Balance Sheet",
    description:
      "Assets, liabilities, and equity with multi-level group drill-down.",
    href: "/reports/balance-sheet",
    icon: "reports",
    parentId: "reports",
    section: "main",
    group: "Final Accounts",
    keywords: ["balance sheet", "assets", "liabilities", "capital"],
  },
  {
    id: "reports.pnl",
    kind: "page",
    title: "Trading & P&L",
    description:
      "Trading Account (Gross Profit) and Profit & Loss (Net Profit).",
    href: "/reports/profit-loss",
    icon: "reports",
    parentId: "reports",
    section: "main",
    group: "Final Accounts",
    keywords: [
      "profit and loss",
      "trading account",
      "pnl",
      "gross profit",
      "net profit",
    ],
  },
  {
    id: "reports.trial-balance",
    kind: "page",
    title: "Trial Balance",
    description:
      "Group-wise and ledger-wise Opening, Period, and Closing Dr/Cr.",
    href: "/reports/trial-balance",
    icon: "calculator",
    parentId: "reports",
    section: "main",
    group: "Final Accounts",
    keywords: ["trial balance", "tb", "opening", "closing"],
  },
  {
    id: "reports.cash-flow",
    kind: "page",
    title: "Cash Flow",
    description: "Operating, investing, and financing cash flow statement.",
    href: "/reports/cash-flow",
    icon: "wallet",
    parentId: "reports",
    section: "main",
    group: "Final Accounts",
    keywords: ["cash flow", "inflow", "outflow", "operating"],
  },
  {
    id: "reports.ratios",
    kind: "page",
    title: "Ratio Analysis",
    description: "Liquidity, profitability, solvency, and turnover ratios.",
    href: "/reports/ratio-analysis",
    icon: "activity",
    parentId: "reports",
    section: "main",
    group: "Final Accounts",
    keywords: [
      "ratio analysis",
      "current ratio",
      "quick ratio",
      "gross margin",
    ],
  },
  {
    id: "reports.day-book",
    kind: "page",
    title: "Day Book",
    description: "Chronological register of posted vouchers.",
    href: "/reports/day-book",
    icon: "clipboard",
    parentId: "reports",
    section: "main",
    group: "Registers & Books",
    keywords: ["day book", "daybook", "vouchers"],
  },
  {
    id: "reports.ledger",
    kind: "page",
    title: "Ledger",
    description: "Ledger vouchers and monthly summary with running balance.",
    href: "/reports/ledger",
    icon: "accounts",
    parentId: "reports",
    section: "main",
    group: "Registers & Books",
    keywords: ["ledger", "account history", "statement"],
  },
  {
    id: "reports.cash-bank",
    kind: "page",
    title: "Cash & Bank",
    description: "Cash and bank book summary with monthly drill-down.",
    href: "/reports/cash-bank",
    icon: "banking",
    parentId: "reports",
    section: "main",
    group: "Registers & Books",
    keywords: ["cash book", "bank book", "cash and bank"],
  },
  {
    id: "reports.sales-reg",
    kind: "page",
    title: "Sales Register",
    description: "Monthly sales summary and invoice register.",
    href: "/reports/sales-register",
    icon: "sales",
    parentId: "reports",
    section: "main",
    group: "Registers & Books",
    keywords: ["sales register", "monthly sales"],
  },
  {
    id: "reports.purchase-reg",
    kind: "page",
    title: "Purchase Register",
    description: "Monthly purchase summary and bill register.",
    href: "/reports/purchase-register",
    icon: "purchases",
    parentId: "reports",
    section: "main",
    group: "Registers & Books",
    keywords: ["purchase register", "monthly purchases"],
  },
  {
    id: "reports.journal-reg",
    kind: "page",
    title: "Journal Register",
    description: "Monthly journal voucher register.",
    href: "/reports/journal-register",
    icon: "calculator",
    parentId: "reports",
    section: "main",
    group: "Registers & Books",
    keywords: ["journal register", "jv"],
  },
  {
    id: "reports.notes-reg",
    kind: "page",
    title: "Debit / Credit Notes",
    description: "Debit note and credit note registers.",
    href: "/reports/debit-note-register",
    icon: "arrow-left-right",
    parentId: "reports",
    section: "main",
    group: "Registers & Books",
    keywords: ["debit note", "credit note", "returns"],
  },
  {
    id: "reports.receivables",
    kind: "page",
    title: "Receivables",
    description: "Bills receivable and customer ageing buckets.",
    href: "/reports/receivables",
    icon: "clock",
    parentId: "reports",
    section: "main",
    group: "Outstandings",
    keywords: ["receivables", "debtors", "ageing"],
  },
  {
    id: "reports.payables",
    kind: "page",
    title: "Payables",
    description: "Bills payable and supplier ageing buckets.",
    href: "/reports/payables",
    icon: "clock",
    parentId: "reports",
    section: "main",
    group: "Outstandings",
    keywords: ["payables", "creditors", "ageing"],
  },
  {
    id: "reports.billwise",
    kind: "page",
    title: "Bill-wise & ageing",
    description:
      "Receivables & payables bill ageing, MSME 43B(h) 45-day tracker, and party statements.",
    href: "/reports/billwise",
    icon: "clock",
    parentId: "reports",
    section: "main",
    group: "Outstandings",
    aliases: [
      "billwise",
      "ageing",
      "outstanding",
      "msme 43b(h)",
      "43bh",
      "receivables ageing",
      "payables ageing",
    ],
    keywords: [
      "bill-wise",
      "outstanding",
      "ageing",
      "msme",
      "43b(h)",
      "overdue",
      "credit control",
    ],
  },
  {
    id: "reports.stock-summary",
    kind: "page",
    title: "Stock Summary",
    description:
      "Group-wise Opening, Inwards, Outwards, and Closing stock valuation.",
    href: "/reports/stock-summary",
    icon: "boxes",
    parentId: "reports",
    section: "main",
    group: "Inventory",
    keywords: ["stock summary", "closing stock", "inventory valuation"],
  },
  {
    id: "reports.godowns",
    kind: "page",
    title: "Godowns",
    description: "Location and godown-wise stock summary.",
    href: "/reports/godown-summary",
    icon: "building",
    parentId: "reports",
    section: "main",
    group: "Inventory",
    keywords: ["godown", "warehouse", "location"],
  },
  {
    id: "reports.stock-ageing",
    kind: "page",
    title: "Stock Ageing",
    description: "Slow-moving and aged stock buckets.",
    href: "/reports/stock-ageing",
    icon: "clock",
    parentId: "reports",
    section: "main",
    group: "Inventory",
    keywords: ["stock ageing", "slow moving"],
  },
  {
    id: "reports.reorder",
    kind: "page",
    title: "Reorder Status",
    description: "Items below minimum reorder threshold.",
    href: "/reports/reorder-status",
    icon: "boxes",
    parentId: "reports",
    section: "main",
    group: "Inventory",
    keywords: ["reorder", "shortage", "low stock"],
  },
  {
    id: "reports.gstr1",
    kind: "page",
    title: "GSTR-1",
    description: "Outward supplies summary and filing view.",
    href: "/gst?tab=gstr1",
    icon: "gst",
    parentId: "reports",
    section: "main",
    group: "GST & Statutory",
    keywords: ["gstr-1", "outward", "gst"],
  },
  {
    id: "reports.gstr2b",
    kind: "page",
    title: "GSTR-2B",
    description: "Inward ITC reconciliation.",
    href: "/gst?tab=gstr2b",
    icon: "gst",
    parentId: "reports",
    section: "main",
    group: "GST & Statutory",
    keywords: ["gstr-2b", "itc", "reconciliation"],
  },
  {
    id: "reports.gstr3b",
    kind: "page",
    title: "GSTR-3B",
    description: "Monthly tax liability summary.",
    href: "/gst?tab=gstr3b",
    icon: "gst",
    parentId: "reports",
    section: "main",
    group: "GST & Statutory",
    keywords: ["gstr-3b", "summary", "gst"],
  },
  {
    id: "reports.hsn",
    kind: "page",
    title: "HSN Summary",
    description: "HSN / SAC-wise outward and inward tax summary.",
    href: "/gst?tab=hsn",
    icon: "gst",
    parentId: "reports",
    section: "main",
    group: "GST & Statutory",
    keywords: ["hsn", "sac", "gst summary"],
  },
  {
    id: "reports.studio",
    kind: "page",
    title: "Report Studio",
    description: "Custom report builder and saved views.",
    href: "/reports/studio",
    icon: "sparkles",
    parentId: "reports",
    section: "main",
    group: "Custom & Audit",
    keywords: ["report studio", "custom report"],
  },
  {
    id: "reports.exceptions",
    kind: "page",
    title: "Exception Reports",
    description:
      "Negative ledgers, negative stock, and draft/optional vouchers.",
    href: "/reports/exceptions",
    icon: "activity",
    parentId: "reports",
    section: "main",
    group: "Custom & Audit",
    keywords: ["exceptions", "negative stock", "negative ledgers", "drafts"],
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
    group: "business",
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
    id: "books.imports",
    kind: "page",
    title: "Imports",
    description: "Imports alias.",
    href: "/imports",
    icon: "imports",
    sidebarHidden: true,
    keywords: ["imports"],
  },

  // ── Additional static routes (searchable & route-coverage verified) ─────
  {
    id: "gst.compliance",
    kind: "page",
    title: "GST Compliance & Filings",
    description:
      "Period-wise GSTR-1 and GSTR-3B filing readiness and due dates.",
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
    description:
      "Configure GSTIN, filing frequency, composition, and RCM defaults.",
    href: "/gst/settings",
    icon: "gst",
    keywords: ["gst settings", "gstin", "composition", "rcm"],
    sidebarHidden: true,
  },
  {
    id: "gst.tds-tcs",
    kind: "page",
    title: "TDS & TCS",
    description:
      "Section-wise TDS deductions, TCS collections, and challan tracking.",
    href: "/gst/tds-tcs",
    icon: "gst",
    keywords: ["tds", "tcs", "194c", "194j", "206c", "income tax"],
    sidebarHidden: true,
  },
  {
    id: "billing",
    kind: "page",
    title: "Billing & Subscription",
    description: "Manage your Coridawn plan, trial status, and invoices.",
    href: "/billing",
    icon: "wallet",
    keywords: [
      "billing",
      "subscription",
      "plan",
      "trial",
      "upgrade",
      "cashfree",
    ],
    sidebarHidden: true,
  },
  {
    id: "billing.plans",
    kind: "page",
    title: "Plans & Pricing",
    description:
      "Compare Growth and Enterprise plans and upgrade your workspace.",
    href: "/billing/plans",
    icon: "wallet",
    keywords: ["plans", "pricing", "upgrade", "subscribe"],
    sidebarHidden: true,
  },
  {
    id: "billing.checkout",
    kind: "page",
    title: "Billing Checkout",
    description: "Complete subscription checkout with Cashfree UPI or Card.",
    href: "/billing/checkout",
    icon: "credit-card",
    keywords: ["checkout", "subscribe", "payment", "cashfree"],
    sidebarHidden: true,
  },
  {
    id: "billing.checkout.return",
    kind: "page",
    title: "Payment Status",
    description: "Subscription checkout confirmation and mandate status.",
    href: "/billing/checkout/return",
    icon: "wallet",
    keywords: ["checkout return", "payment status", "mandate"],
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
    title: "Scout AI Assistant",
    description:
      "Chat with Scout to draft entries, query books, and check GST.",
    href: "/assistant",
    icon: "sparkles",
    keywords: ["scout", "ai", "assistant", "copilot", "chat"],
    sidebarHidden: true,
  },
  {
    id: "reports.ai",
    kind: "page",
    title: "AI Reports",
    description: "AI-generated narrative insights and anomaly summaries.",
    href: "/reports/ai",
    icon: "sparkles",
    keywords: ["ai reports", "insights", "scout reports"],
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
    id: "vouchers.new",
    kind: "page",
    title: "New Voucher Entry",
    description:
      "Create a new sales, purchase, receipt, payment, or journal entry.",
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
    id: "settings.account",
    kind: "setting",
    title: "Profile",
    description: "Your personal name, phone, role, default mode, and security.",
    href: "/settings/account",
    icon: "user",
    section: "settings",
    group: "Your account",
    keywords: ["personal", "account", "user", "name", "phone", "security"],
    aliases: ["account", "me"],
  },
  {
    id: "settings.appearance",
    kind: "setting",
    title: "Appearance",
    description:
      "Theme, density, reduced motion, and contrast display preferences.",
    href: "/settings/appearance",
    icon: "sliders",
    section: "settings",
    group: "Your account",
    keywords: ["appearance", "theme", "dark mode", "reduced motion"],
    aliases: ["theme"],
  },
  {
    id: "settings.accessibility",
    kind: "setting",
    title: "Accessibility",
    description:
      "High contrast, motion reduction, text scale, focus rings, color-vision support, and Scout voice captions.",
    href: "/settings/accessibility",
    icon: "sliders",
    section: "settings",
    group: "Your account",
    keywords: [
      "accessibility",
      "a11y",
      "wcag",
      "contrast",
      "font scale",
      "text size",
      "focus ring",
      "captions",
      "screen reader",
    ],
    aliases: ["a11y", "accessibility"],
  },

  // Group: "Business"
  {
    id: "settings.profile",
    kind: "setting",
    title: "Company profile",
    description: "Company identity, contact info, and legal registration.",
    href: "/settings/company",
    icon: "building",
    section: "settings",
    group: "Business",
    keywords: [
      "business profile",
      "company",
      "gstin",
      "pan",
      "address",
      "general",
    ],
    aliases: ["general", "profile", "company"],
  },
  {
    id: "settings.books",
    kind: "setting",
    title: "Books & periods",
    description:
      "Financial years, numbering series, procurement, and GST defaults.",
    href: "/settings/books",
    icon: "books",
    section: "settings",
    group: "Business",
    keywords: [
      "books",
      "financial year",
      "fy",
      "numbering",
      "series",
      "invoicing",
      "tax",
      "godowns",
    ],
    aliases: ["financial-year", "numbering", "tax", "godowns"],
  },
  {
    id: "settings.templates",
    kind: "setting",
    title: "Templates",
    description:
      "Document header, branding, bank details, UPI QR, and footer notes.",
    href: "/settings/templates",
    icon: "printer",
    section: "settings",
    group: "Business",
    keywords: [
      "print",
      "pdf",
      "templates",
      "branding",
      "logo",
      "signature",
      "bank details",
    ],
    aliases: ["branding", "print"],
  },
  {
    id: "settings.cpc",
    kind: "setting",
    title: "Cost & profit centres",
    description:
      "Enable cost/profit centres, mandatory group rules, budget control, and wizard.",
    href: "/settings/cost-profit-centres",
    icon: "sliders",
    section: "settings",
    group: "Business",
    keywords: [
      "cost centre",
      "profit centre",
      "budget",
      "allocation",
      "management accounting",
    ],
    aliases: ["cost-profit-centres", "cost-centres", "profit-centres"],
  },

  // Group: "People & approvals"
  {
    id: "settings.team",
    kind: "setting",
    title: "Team & roles",
    description: "Team members, role permissions, and user invites.",
    href: "/settings/team",
    icon: "users",
    section: "settings",
    group: "People & approvals",
    keywords: ["users", "roles", "team", "members", "invite", "rbac"],
    aliases: ["members", "roles"],
  },
  {
    id: "settings.security",
    kind: "setting",
    title: "Security",
    description:
      "Company authentication recommendations and member security coverage.",
    href: "/settings/security",
    icon: "settings",
    section: "settings",
    group: "People & approvals",
    keywords: [
      "security",
      "2fa",
      "two-factor",
      "passkey",
      "authentication",
      "sign-in",
    ],
    aliases: ["company-security", "sign-in-security"],
  },
  {
    id: "settings.procurement.release-strategy",
    kind: "setting",
    title: "PO approval rules",
    description:
      "Multi-level purchase order release and approval workflow strategy.",
    href: "/settings/procurement/release-strategy",
    icon: "file-text",
    section: "settings",
    group: "People & approvals",
    keywords: [
      "po approvals",
      "release strategy",
      "procurement rules",
      "approvals",
    ],
    aliases: ["release-strategy", "po-approval-rules", "approvals"],
  },

  // Group: "Money"
  {
    id: "settings.billing",
    kind: "setting",
    title: "Billing & plan",
    description:
      "Subscription tier, usage quotas, payment methods, and receipts.",
    href: "/settings/billing",
    icon: "wallet",
    section: "settings",
    group: "Money",
    keywords: ["plans", "billing", "subscription", "upgrade", "payment method"],
    aliases: ["subscription", "plans"],
  },
  {
    id: "settings.document-types",
    kind: "setting",
    title: "Document types",
    description:
      "Paid-plan custom vouchers & forms built with a 12-column drag-and-drop designer.",
    href: "/settings/document-types",
    icon: "file-text",
    section: "settings",
    group: "Money",
    requires: "settings.write",
    keywords: [
      "custom document types",
      "custom voucher",
      "petty cash",
      "form builder",
      "templates",
    ],
    aliases: ["document-types", "custom-documents"],
  },

  // Group: "Data & connections"
  {
    id: "settings.bridge",
    kind: "setting",
    title: "Desktop Bridge",
    description:
      "Connect local desktop books, inspect pending sync approvals, and manage devices.",
    href: "/settings/bridge",
    icon: "arrow-left-right",
    section: "settings",
    group: "Data & connections",
    requires: "settings.write",
    keywords: [
      "bridge",
      "desktop bridge",
      "sync",
      "pairing",
      "devices",
      "approvals",
    ],
    aliases: ["bridge", "desktop-bridge", "sync-bridge"],
  },
  {
    id: "settings.migration",
    kind: "setting",
    title: "Data Import & Migration",
    description:
      "TallyPrime live bridge, Tally/BUSY XML, Excel (.xlsx/.xls), CSV, and Google Sheets import.",
    href: "/settings/migration",
    icon: "imports",
    section: "settings",
    group: "Data & connections",
    keywords: [
      "migration",
      "import",
      "tally",
      "busy",
      "vyapar",
      "excel",
      "csv",
      "google sheets",
    ],
    aliases: ["migration", "import", "imports", "tally"],
  },
  {
    id: "settings.duplicates",
    kind: "setting",
    title: "Resolve Duplicates",
    description:
      "Review colliding master records and verify unique index health.",
    href: "/settings/duplicates",
    icon: "sliders",
    section: "settings",
    group: "Data & connections",
    requires: "settings.write",
    keywords: ["duplicates", "unique", "merge", "cleanup", "dedupe"],
    aliases: ["duplicates", "dedupe"],
  },
  {
    id: "settings.backup",
    kind: "setting",
    title: "Backups & feeds",
    description: "Automated backups, bank feeds, and export files.",
    href: "/settings/backup",
    icon: "download",
    section: "settings",
    group: "Data & connections",
    keywords: [
      "backup",
      "connected accounts",
      "integrations",
      "export",
      "restore",
    ],
    aliases: ["integrations", "export"],
  },
  {
    id: "settings.messaging",
    kind: "setting",
    title: "Messaging",
    description:
      "WhatsApp, Email (Resend), SMS DLT status, and payment notifications.",
    href: "/settings/messaging",
    icon: "message",
    section: "settings",
    group: "Data & connections",
    keywords: [
      "messaging",
      "reminders",
      "whatsapp",
      "email",
      "sms",
      "communication",
    ],
    aliases: ["communication", "reminders", "channels"],
  },
  {
    id: "settings.assistant",
    kind: "setting",
    title: "AI assistant",
    description:
      "Hosted model consent, quotas, confirmed business notes, and profile.",
    href: "/settings/assistant",
    icon: "sparkles",
    section: "settings",
    group: "Data & connections",
    keywords: ["ai assistant", "scout", "consent", "notes", "memory"],
    aliases: ["ai", "what-the-assistant-knows"],
  },

  // ── Reports (from reportCatalogue) ──────────────────────────────────────
  ...REPORT_ENTRIES,

  // ── Quick Actions ───────────────────────────────────────────────────────
  {
    id: "action.new.quotation",
    kind: "action",
    title: "New sales quotation",
    description: "Create a sales quote that can convert to a sales order.",
    href: "/sales/quotations",
    actionId: "entry.new.quotation",
    icon: "plus",
    keywords: ["new quote", "quotation", "estimate"],
  },
  {
    id: "action.new.sales-order",
    kind: "action",
    title: "New sales order",
    description: "Create a customer sales order with stock reservation.",
    href: "/sales/orders",
    actionId: "entry.new.sales-order",
    icon: "plus",
    keywords: ["new sales order", "create order", "so"],
  },
  {
    id: "action.settle.bills",
    kind: "action",
    title: "Settle customer bills",
    description:
      "Match open invoices against advances and on-account receipts.",
    href: "/sales/settle",
    actionId: "entry.settle.bills",
    icon: "repeat",
    keywords: ["settle bills", "knock off", "reconcile", "bill-wise"],
  },
  {
    id: "action.new.sale",
    kind: "action",
    title: "New sales invoice",
    description: "Create a GST-compliant tax invoice for a customer.",
    href: "/sales/invoices/new",
    actionId: "entry.new.sale",
    icon: "file-text",
    keywords: ["new invoice", "create sale", "bill customer"],
    shortcut: "N S",
  },
  {
    id: "action.new.purchase",
    kind: "action",
    title: "New purchase bill",
    description: "Record a vendor purchase bill or expense.",
    href: "/purchases/bills/new",
    actionId: "entry.new.purchase",
    icon: "file-text",
    keywords: ["new bill", "record purchase", "vendor invoice"],
    shortcut: "N P",
  },
  {
    id: "action.new.receipt",
    kind: "action",
    title: "Record receipt",
    description: "Record customer payment received against an open invoice.",
    href: "/sales/payments-received/new",
    actionId: "entry.new.receipt",
    icon: "money-in",
    keywords: ["money in", "receive payment", "customer receipt"],
    shortcut: "N R",
  },
  {
    id: "action.new.payment",
    kind: "action",
    title: "Record payment",
    description: "Record vendor payout against an open bill.",
    href: "/purchases/payments-made/new",
    actionId: "entry.new.payment",
    icon: "money-out",
    keywords: ["money out", "pay vendor", "supplier payment"],
  },
  {
    id: "action.new.journal",
    kind: "action",
    title: "New journal entry",
    description: "Post a manual double-entry journal adjustment.",
    href: "/vouchers/new?flow=journal",
    actionId: "entry.new.journal",
    icon: "calculator",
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
    icon: "clipboard",
    keywords: ["new po", "purchase order"],
  },
  {
    id: "action.new.grn",
    kind: "action",
    title: "New goods receipt (GRN)",
    description: "Receive goods against one or more purchase orders.",
    href: "/purchases/grn/new",
    actionId: "procurement.new.grn",
    icon: "delivery-box",
    keywords: ["new grn", "goods receipt", "challan"],
  },
  {
    id: "action.new.item",
    kind: "action",
    title: "Add item",
    description: "Create a new product or service with HSN/SAC and GST rate.",
    href: "/items/new",
    actionId: "master.new.item",
    icon: "items",
    keywords: ["add item", "new product", "create sku"],
  },
  {
    id: "action.new.party",
    kind: "action",
    title: "Add party",
    description: "Create a new customer or supplier ledger.",
    href: "/parties",
    actionId: "master.new.party",
    icon: "parties",
    keywords: ["add party", "new customer", "new supplier", "gstin"],
  },
  {
    id: "action.new.account",
    kind: "action",
    title: "Add account",
    description: "Create a new ledger account in the chart of accounts.",
    href: "/accounts",
    actionId: "master.new.account",
    icon: "accounts",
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
    description:
      "Invite an accountant, staff member, or viewer to your company.",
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
    title: "Ask Scout AI assistant",
    description:
      "Open the Scout side panel to ask accounting or GST questions.",
    actionId: "ai.ask",
    icon: "sparkles",
    keywords: ["scout", "ai", "assistant", "ask", "help"],
    shortcut: "Ctrl J",
  },
  {
    id: "action.cpc.enable",
    kind: "action",
    title: "Enable cost & profit",
    description:
      "Open the setup wizard to turn on cost centres and profit centres.",
    href: "/settings/cost-profit-centres",
    actionId: "cpc.enable",
    icon: "sliders",
    keywords: ["cost centre", "profit centre", "wizard", "turn on"],
  },
  {
    id: "action.cpc.new-cc",
    kind: "action",
    title: "Create cost centre",
    description: "Add a department, project, or cost centre.",
    href: "/accounting/cost-centres?new=1",
    actionId: "cpc.new-cc",
    icon: "building",
    keywords: ["create cost centre", "new department", "new project"],
    cpcOnly: true,
  },
  {
    id: "action.cpc.new-pc",
    kind: "action",
    title: "Create profit centre",
    description: "Add a branch, store, or channel profit centre.",
    href: "/accounting/profit-centres?new=1",
    actionId: "cpc.new-pc",
    icon: "store",
    keywords: ["create profit centre", "new branch", "new store"],
    cpcOnly: true,
  },
  {
    id: "action.cpc.allocation",
    kind: "action",
    title: "Run cost allocation",
    description: "Preview and run monthly indirect cost allocation cycles.",
    href: "/accounting/cost-allocation",
    actionId: "cpc.run-allocation",
    icon: "arrow-left-right",
    keywords: ["run cost allocation", "overhead distribution", "cycles"],
    cpcOnly: true,
  },
];

// Validate every manifest entry at module load time with zod
export const NAV_MANIFEST: readonly NavEntry[] = z
  .array(navEntrySchema)
  .parse(RAW_MANIFEST);

export const NAV_BY_ID: ReadonlyMap<string, NavEntry> = new Map(
  NAV_MANIFEST.map((entry) => [entry.id, entry]),
);

export type PrimaryGroupId = "home" | "business" | "books";

const BUSINESS_ORDER = [
  "sales",
  "purchases",
  "inventory",
  "banking",
  "automation",
];
const BOOKS_ORDER = ["accounting", "reports"];

export interface PrimaryGroup {
  id: PrimaryGroupId;
  /** Static heading (never collapsible). Home has none. */
  heading?: string;
  entries: NavEntry[];
}

/**
 * Primary navigation, grouped: Home | Business | Books. Order inside Business
 * and Books is explicit so reordering never depends on manifest layout.
 */
export function getPrimaryGroups(): PrimaryGroup[] {
  const top = NAV_MANIFEST.filter(
    (e) =>
      e.section === "main" &&
      !e.parentId &&
      !e.sidebarHidden &&
      e.kind === "page",
  );
  const byId = new Map(top.map((e) => [e.id, e]));
  const pick = (ids: string[]) =>
    ids.map((id) => byId.get(id)).filter((e): e is NavEntry => Boolean(e));
  return [
    { id: "home", entries: top.filter((e) => !e.group) },
    { id: "business", heading: "Business", entries: pick(BUSINESS_ORDER) },
    { id: "books", heading: "Books", entries: pick(BOOKS_ORDER) },
  ];
}

/** Flat primary entries in display order (Home, Business, Books). */
export function getSidebarMainEntries(): NavEntry[] {
  return getPrimaryGroups().flatMap((g) => g.entries);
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
 * Modules with <= 5 visible sub-tabs stay inline in the expanded Primary Sidebar;
 * modules with > 5 visible sub-tabs auto-collapse Primary Sidebar to an icon rail and
 * open the dedicated grouped Secondary Sidebar.
 */
export function resolvePresentation(
  parent: NavEntry,
  allEntries: readonly NavEntry[] = NAV_MANIFEST,
): "inline" | "secondary" {
  if (parent.presentation === "secondary") return "secondary";
  const count = allEntries.filter(
    (e) => e.parentId === parent.id && !e.sidebarHidden,
  ).length;
  return count >= SECONDARY_NAV_MIN_CHILDREN ? "secondary" : "inline";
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
  options?: {
    hideAdvanced?: boolean;
    permissions?: string[];
    cpcEnabled?: boolean;
  },
): ParentRenderMode {
  const hideAdvanced = options?.hideAdvanced ?? false;
  const cpcEnabled = options?.cpcEnabled ?? false;
  const userPerms = options?.permissions;

  const declared = getSidebarChildren(parent.id);
  if (declared.length === 0) {
    return { mode: "direct", child: parent };
  }

  const visibleChildren = declared.filter((e) => {
    if (e.cpcOnly && !cpcEnabled) return false;
    if (hideAdvanced && e.advanced) return false;
    if (e.requires && userPerms && !userPerms.includes(e.requires))
      return false;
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
    cpcEnabled?: boolean;
  },
): {
  parent: NavEntry;
  groups: Array<{ heading?: string; items: NavEntry[] }>;
} | null {
  const parent = NAV_BY_ID.get(parentId);
  if (!parent) return null;

  const hideAdvanced = options?.hideAdvanced ?? false;
  const cpcEnabled = options?.cpcEnabled ?? false;
  const userPerms = options?.permissions;

  const children = NAV_MANIFEST.filter((e) => {
    if (e.parentId !== parentId || e.sidebarHidden) return false;
    if (e.cpcOnly && !cpcEnabled) return false;
    if (hideAdvanced && e.advanced) return false;
    if (e.requires && userPerms && !userPerms.includes(e.requires))
      return false;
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

export interface ActiveNav {
  groupId: PrimaryGroupId;
  parentId: string;
  childId: string | null;
}

interface PathOwner {
  path: string;
  entry: NavEntry;
}

let ownersCache: PathOwner[] | null = null;

function ownedPaths(entry: NavEntry): string[] {
  const out: string[] = [];
  if (entry.href) out.push(entry.href.split("?")[0]!);
  if (entry.matchPathPrefix) out.push(entry.matchPathPrefix);
  for (const m of entry.matchers ?? []) out.push(m.split("?")[0]!);
  return out;
}

function owners(): PathOwner[] {
  if (ownersCache) return ownersCache;
  const list: PathOwner[] = [];
  for (const entry of NAV_MANIFEST) {
    if (
      entry.section !== "main" ||
      entry.sidebarHidden ||
      entry.kind !== "page"
    ) {
      continue;
    }
    for (const path of ownedPaths(entry)) list.push({ path, entry });
  }
  ownersCache = list;
  return list;
}

export function normalizeNavPath(input: string): string {
  const path = input.split(/[?#]/)[0] || "/";
  const trimmed = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return trimmed || "/";
}

function pathOwns(base: string, pathname: string): boolean {
  if (base === "/") return pathname === "/";
  return pathname === base || pathname.startsWith(`${base}/`);
}

/**
 * The single source of truth for "where am I". Pure function of the pathname:
 * exact canonical match, else the longest segment-aware prefix of an entry's
 * href or matchers. Query strings never participate.
 */
export function resolveActiveNav(pathname: string): ActiveNav | null {
  const p = normalizeNavPath(pathname);
  let best: PathOwner | null = null;
  for (const o of owners()) {
    if (!pathOwns(o.path, p)) continue;
    if (!best || o.path.length > best.path.length) best = o;
  }
  if (!best) return null;
  const entry = best.entry;
  const parent = entry.parentId ? NAV_BY_ID.get(entry.parentId) : entry;
  if (!parent) return null;
  const groupId: PrimaryGroupId =
    parent.group === "business" || parent.group === "books"
      ? parent.group
      : "home";
  return {
    groupId,
    parentId: parent.id,
    childId: entry.parentId ? entry.id : null,
  };
}

/**
 * Resolves the active parent and optional child NavEntry objects for a pathname.
 * Built strictly on resolveActiveNav(pathname); query params are ignored.
 */
export function getSectionForPath(
  pathname: string,
  _searchParams?: unknown,
): { parent: NavEntry; child?: NavEntry } | null {
  const active = resolveActiveNav(pathname);
  if (!active) return null;
  const parent = NAV_BY_ID.get(active.parentId);
  if (!parent) return null;
  const child = active.childId ? NAV_BY_ID.get(active.childId) : undefined;
  return { parent, child };
}

/** Real destination of an entry: its own href, or its landing child's href. */
export function resolveEntryHref(entry: NavEntry): string {
  if (entry.href) return entry.href;
  const landing = entry.landingChildId
    ? NAV_BY_ID.get(entry.landingChildId)
    : getSidebarChildren(entry.id)[0];
  return landing?.href ?? "/";
}

export interface NavMeta {
  entry: NavEntry;
  parent: NavEntry | null;
  title: string;
  description: string;
  /** "{Parent} / {Child}"; leaf parents show just their title. */
  breadcrumb: Array<{ label: string; href?: string }>;
  /** True when the pathname is deeper than the entry's own href (detail/new/edit). */
  isNested: boolean;
}

/** One helper for page title, H1, breadcrumb and description of nav-owned screens. */
export function getNavMeta(pathname: string): NavMeta | null {
  const active = resolveActiveNav(pathname);
  if (!active) return null;
  const parentEntry = NAV_BY_ID.get(active.parentId);
  if (!parentEntry) return null;
  const entry = active.childId ? NAV_BY_ID.get(active.childId) : parentEntry;
  if (!entry) return null;
  const own = normalizeNavPath(resolveEntryHref(entry));
  return {
    entry,
    parent: active.childId ? parentEntry : null,
    title: entry.title,
    description: entry.description,
    breadcrumb: active.childId
      ? [
          { label: parentEntry.title, href: resolveEntryHref(parentEntry) },
          { label: entry.title, href: resolveEntryHref(entry) },
        ]
      : [{ label: entry.title, href: resolveEntryHref(entry) }],
    isNested: normalizeNavPath(pathname) !== own,
  };
}

/** Title and description of a manifest entry by id (for pages that own one screen). */
export function getNavEntryMeta(id: string): {
  title: string;
  description: string;
} {
  const entry = NAV_BY_ID.get(id);
  if (!entry) throw new Error(`Unknown nav entry: ${id}`);
  return { title: entry.title, description: entry.description };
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

export function getCompactManifestForAi(hideAdvanced = false) {
  return NAV_MANIFEST.filter((e) => !hideAdvanced || !e.advanced).map((e) => ({
    id: e.id,
    kind: e.kind,
    title: e.title,
    description: e.description,
    keywords: e.keywords.slice(0, 6),
  }));
}

// ── Kill Switches (Part A §8.2 & Part B §B0.4) ─────────────────────────────

export function isSectionSidebarEnabled(): boolean {
  return process.env.NEXT_PUBLIC_SECTION_SIDEBAR !== "off";
}

export function isNavFavoritesEnabled(): boolean {
  return process.env.NEXT_PUBLIC_NAV_FAVORITES !== "off";
}

export function isNavShortcutsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_NAV_SHORTCUTS !== "off";
}

/**
 * Determines whether a manifest entry can be starred into Favorites (Part B §B0.3).
 * Default true for leaf pages, section children, and reports; false for Home,
 * parents with children, Settings, and actions.
 */
export function isEntryStarrable(entry: NavEntry): boolean {
  if (typeof entry.starrable === "boolean") return entry.starrable;
  if (entry.id === "home") return false;
  if (entry.kind === "setting" || entry.kind === "action") return false;
  if (entry.section === "settings") return false;
  if (entry.sidebarHidden && entry.kind !== "report") return false;
  const hasChildren = NAV_MANIFEST.some(
    (c) => c.parentId === entry.id && !c.sidebarHidden,
  );
  if (hasChildren) return false;
  return true;
}

/**
 * Pure active check built strictly on top of resolveActiveNav(pathname).
 */
export function isNavEntryActive(entry: NavEntry, pathname: string): boolean {
  const active = resolveActiveNav(pathname);
  if (!active) return false;
  if (entry.parentId) return active.childId === entry.id;
  return active.parentId === entry.id;
}

// ── Create Menu & Section Primary Actions (Part A §5.2 & Part B §B7.1) ────

export type CreateActionGroup =
  "Sales" | "Purchases" | "Contacts & items" | "Accounting";

export interface CreateActionDef {
  id: string;
  group: CreateActionGroup;
  /** Label shown in the sidebar "New" menu and command palette ">" filter. */
  label: string;
  /** Label shown on the owning page's primary header CTA button. */
  pageButtonLabel: string;
  /** Owning nav entry id whose page header uses this CTA. */
  entryId: string;
  href: string;
  icon: NavIconName;
  description: string;
  requires?: NavPermission;
  advanced?: boolean;
  /** True for page CTAs that are not listed in the global New menu. */
  pageOnly?: boolean;
}

export const CREATE_ACTIONS: readonly CreateActionDef[] = [
  // Sales
  {
    id: "create.invoice",
    group: "Sales",
    label: "Invoice",
    pageButtonLabel: "New invoice",
    entryId: "sales.invoices",
    href: "/sales/invoices/new",
    icon: "file-text",
    description: "Create a GST tax invoice or bill of supply for a customer.",
    requires: "company.write",
  },
  {
    id: "create.payment-received",
    group: "Sales",
    label: "Payment received",
    pageButtonLabel: "Record payment",
    entryId: "sales.receipts",
    href: "/sales/payments-received/new",
    icon: "money-in",
    description:
      "Record customer payment received against invoices or advance.",
    requires: "company.write",
  },
  {
    id: "create.credit-note",
    group: "Sales",
    label: "Credit note",
    pageButtonLabel: "New credit note",
    entryId: "sales.credit-notes",
    href: "/sales/credit-notes/new",
    icon: "receipt",
    description: "Issue a GST sales return or rate adjustment credit note.",
    requires: "company.write",
  },
  // Purchases
  {
    id: "create.purchase-order",
    group: "Purchases",
    label: "Purchase order",
    pageButtonLabel: "New purchase order",
    entryId: "purchases.orders",
    href: "/purchases/orders/new",
    icon: "clipboard",
    description: "Create and submit a supplier purchase order.",
    requires: "company.write",
  },
  {
    id: "create.grn",
    group: "Purchases",
    label: "Goods receipt (GRN)",
    pageButtonLabel: "New goods receipt",
    entryId: "purchases.grn",
    href: "/purchases/grn/new",
    icon: "delivery-box",
    description: "Record inward delivery against purchase orders.",
    requires: "company.write",
    pageOnly: true,
  },
  {
    id: "create.bill",
    group: "Purchases",
    label: "Bill",
    pageButtonLabel: "New bill",
    entryId: "purchases.bills",
    href: "/purchases/bills/new",
    icon: "file-text",
    description: "Record a supplier purchase bill or expense.",
    requires: "company.write",
  },
  {
    id: "create.payment-made",
    group: "Purchases",
    label: "Payment made",
    pageButtonLabel: "Record payment made",
    entryId: "purchases.payments",
    href: "/purchases/payments-made/new",
    icon: "money-out",
    description: "Record a payout to a supplier against open bills.",
    requires: "company.write",
  },
  {
    id: "create.debit-note",
    group: "Purchases",
    label: "Debit note",
    pageButtonLabel: "New debit note",
    entryId: "purchases.debit-notes",
    href: "/purchases/debit-notes/new",
    icon: "undo",
    description: "Issue a purchase return or supplier debit note.",
    requires: "company.write",
  },
  // Contacts & items
  {
    id: "create.customer",
    group: "Contacts & items",
    label: "Customer",
    pageButtonLabel: "Add customer",
    entryId: "sales.customers",
    href: "/sales/customers?new=1",
    icon: "user",
    description: "Add a customer ledger with GSTIN and credit terms.",
    requires: "company.write",
  },
  {
    id: "create.supplier",
    group: "Contacts & items",
    label: "Supplier",
    pageButtonLabel: "Add supplier",
    entryId: "purchases.suppliers",
    href: "/purchases/suppliers?new=1",
    icon: "parties",
    description: "Add a supplier ledger with GSTIN and payment terms.",
    requires: "company.write",
  },
  {
    id: "create.item",
    group: "Contacts & items",
    label: "Item",
    pageButtonLabel: "Add item",
    entryId: "inventory.items",
    href: "/items/new",
    icon: "items",
    description: "Add a product or service with HSN/SAC and GST rate.",
    requires: "company.write",
  },
  // Accounting
  {
    id: "create.journal",
    group: "Accounting",
    label: "Journal entry",
    pageButtonLabel: "New journal entry",
    entryId: "accounting.entries",
    href: "/vouchers/new?flow=adjustment",
    icon: "calculator",
    description: "Post a manual double-entry journal adjustment.",
    requires: "company.write",
    advanced: true,
  },
];

/** Canonical entity/action icon lookup backed by NAV_MANIFEST + CREATE_ACTIONS. */
export const ENTITY_ICON_MAP: Record<string, NavIconName> = {
  invoice: "file-text",
  sales_invoice: "file-text",
  sales_order: "cart",
  quotation: "clipboard",
  delivery_note: "truck",
  credit_note: "receipt",
  payment_received: "money-in",
  receipt: "money-in",
  purchase_order: "clipboard",
  grn: "delivery-box",
  bill: "file-text",
  purchase_bill: "file-text",
  payment_made: "money-out",
  payment: "money-out",
  debit_note: "undo",
  customer: "user",
  supplier: "parties",
  party: "parties",
  item: "items",
  stock: "store",
  unit: "sliders",
  stock_group: "boxes",
  category: "tag",
  godown: "building",
  batch: "clock",
  journal: "calculator",
  journal_entry: "calculator",
  contra: "arrow-left-right",
  bank_account: "banking",
  account: "accounts",
};

export function resolveCreateActionIcon(action: CreateActionDef): NavIconName {
  return NAV_BY_ID.get(action.entryId)?.icon ?? action.icon;
}

export function getVisibleCreateActions(options?: {
  hideAdvanced?: boolean;
  permissions?: readonly string[];
  includePageOnly?: boolean;
}): CreateActionDef[] {
  const hideAdv = options?.hideAdvanced ?? false;
  const perms = options?.permissions;
  const includePageOnly = options?.includePageOnly ?? false;
  return CREATE_ACTIONS.filter((a) => {
    if (!includePageOnly && a.pageOnly) return false;
    if (hideAdv && a.advanced) return false;
    if (a.requires && perms && !perms.includes(a.requires)) return false;
    return true;
  });
}

export function getPageCreateAction(
  entryId: string,
): CreateActionDef | undefined {
  return CREATE_ACTIONS.find((a) => a.entryId === entryId);
}

// ── Go-To Keyboard Shortcuts Registry (Part B §B7.4) ──────────────────────

export interface GoToShortcutDef {
  key: string;
  chord: string;
  entryId: string;
  title: string;
  href: string;
}

export const GO_TO_SHORTCUTS: readonly GoToShortcutDef[] = [
  { key: "h", chord: "G H", entryId: "home", title: "Home", href: "/" },
  {
    key: "i",
    chord: "G I",
    entryId: "sales.invoices",
    title: "Invoices",
    href: "/sales/invoices",
  },
  {
    key: "p",
    chord: "G P",
    entryId: "sales.receipts",
    title: "Payments received",
    href: "/sales/payments-received",
  },
  {
    key: "b",
    chord: "G B",
    entryId: "purchases.bills",
    title: "Bills",
    href: "/purchases/bills",
  },
  {
    key: "s",
    chord: "G S",
    entryId: "purchases.suppliers",
    title: "Suppliers",
    href: "/purchases/suppliers",
  },
  {
    key: "c",
    chord: "G C",
    entryId: "sales.customers",
    title: "Customers",
    href: "/sales/customers",
  },
  {
    key: "o",
    chord: "G O",
    entryId: "purchases.orders",
    title: "Purchase orders",
    href: "/purchases/orders",
  },
  {
    key: "r",
    chord: "G R",
    entryId: "reports",
    title: "Reports",
    href: "/reports",
  },
  {
    key: "t",
    chord: "G T",
    entryId: "accounting.gst",
    title: "GST",
    href: "/gst",
  },
  {
    key: "k",
    chord: "G K",
    entryId: "banking",
    title: "Banking",
    href: "/banking",
  },
  {
    key: "a",
    chord: "G A",
    entryId: "accounting.entries",
    title: "All transactions",
    href: "/vouchers",
  },
  {
    key: "e",
    chord: "G E",
    entryId: "inventory.items",
    title: "Items",
    href: "/items",
  },
];
