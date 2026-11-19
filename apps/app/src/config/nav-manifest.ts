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
  title: z.string().min(1),
  description: z.string().min(1),
  href: z.string().startsWith("/").optional(),
  actionId: z.string().min(1).optional(),
  icon: z.enum(NAV_ICON_NAMES),
  parentId: z.string().optional(),
  section: z.enum(["main", "business", "books", "settings"]).optional(),
  keywords: z.array(z.string()),
  advanced: z.boolean().optional(),
  requires: navPermissionSchema.optional(),
  badge: z.enum(["new", "beta"]).optional(),
  /** Hidden from sidebar tree (still indexed for search, breadcrumbs, AI, and route coverage). */
  sidebarHidden: z.boolean().optional(),
  /** Optional active-route matching helpers for query-based routes. */
  matchType: z.string().optional(),
  matchSide: z.string().optional(),
  matchPathPrefix: z.string().optional(),
  /** Settings section aliases (e.g. "general" -> "profile"). */
  aliases: z.array(z.string()).optional(),
  /** Keyboard shortcut display hint (e.g. "G H"). */
  shortcut: z.string().optional(),
});

export type NavEntry = z.infer<typeof navEntrySchema>;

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

const REPORT_ENTRIES: NavEntry[] = reportCatalogue.map((r) => ({
  id: `report.${r.id}`,
  kind: "report",
  title: r.name,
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
}));

const RAW_MANIFEST: NavEntry[] = [
  // ── Main primary navigation ─────────────────────────────────────────────
  {
    id: "home",
    kind: "page",
    title: "Home",
    description: "Today's tasks, quick actions, and live business overview.",
    href: "/",
    icon: "home",
    section: "main",
    keywords: ["home", "start", "workspace", "overview", "today"],
    shortcut: "G H",
  },
  {
    id: "sales",
    kind: "page",
    title: "Sales",
    description: "Sales invoices, credit notes, customer receipts, and register.",
    href: "/vouchers?type=sales",
    icon: "sales",
    section: "main",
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
    keywords: ["invoice", "sales", "bill", "tax invoice", "b2b", "b2c"],
    matchType: "sales",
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
    keywords: ["credit note", "sales return", "cdnr", "refund"],
    matchType: "credit_note",
  },
  {
    id: "sales.receipts",
    kind: "page",
    title: "Payment receipts",
    description: "Money received from customers against invoices or advance.",
    href: "/vouchers?type=receipt",
    icon: "credit-card",
    parentId: "sales",
    section: "main",
    keywords: ["receipt", "money in", "collection", "customer payment", "upi"],
    matchType: "receipt",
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
    keywords: ["customers", "clients", "debtors", "sundry debtors", "buyers"],
    matchSide: "debtor",
    matchPathPrefix: "/parties",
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
    keywords: ["sales register", "gstr-1", "outward register"],
    matchPathPrefix: "/reports/sales-register",
  },

  {
    id: "purchases",
    kind: "page",
    title: "Purchases",
    description: "Supplier bills, purchase orders, GRNs, debit notes, and payouts.",
    href: "/vouchers?type=purchases",
    icon: "purchases",
    section: "main",
    keywords: ["purchases", "bills", "procurement", "vendors", "expenses", "inward"],
    shortcut: "G P",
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
    keywords: ["purchase bill", "vendor bill", "inward invoice", "itc"],
    matchType: "purchases",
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
    keywords: ["po", "purchase order", "procurement", "order"],
    matchPathPrefix: "/purchases/orders",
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
    keywords: ["grn", "goods receipt", "challan", "dc", "inward", "delivery"],
    matchPathPrefix: "/purchases/grn",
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
    keywords: ["debit note", "purchase return", "vendor claim"],
    matchType: "debit_note",
  },
  {
    id: "purchases.payments",
    kind: "page",
    title: "Supplier payments",
    description: "Record payouts to suppliers and allocate against open bills.",
    href: "/vouchers?type=payment",
    icon: "credit-card",
    parentId: "purchases",
    section: "main",
    keywords: ["supplier payment", "money out", "payout", "neft", "rtgs"],
    matchType: "payment",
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
    keywords: ["suppliers", "vendors", "creditors", "sundry creditors"],
    matchSide: "creditor",
    matchPathPrefix: "/parties",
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
    keywords: ["purchase register", "gstr-2b", "inward register"],
    matchPathPrefix: "/reports/purchase-register",
  },

  {
    id: "banking",
    kind: "page",
    title: "Banking",
    description: "Cash, bank accounts, statements, and bank reconciliation.",
    href: "/banking",
    icon: "banking",
    section: "main",
    keywords: ["banking", "money", "bank", "cash", "reconciliation", "brs", "upi", "statement"],
  },
  {
    id: "parties",
    kind: "page",
    title: "Customers & Suppliers",
    description: "Manage all customers, suppliers, GSTINs, and party ledgers.",
    href: "/parties",
    icon: "parties",
    section: "main",
    keywords: ["parties", "customers", "suppliers", "debtors", "creditors", "contacts", "khata"],
  },
  {
    id: "items",
    kind: "page",
    title: "Items",
    description: "Product & service catalog with HSN/SAC codes, GST rates, and pricing.",
    href: "/items",
    icon: "items",
    section: "main",
    keywords: ["items", "products", "services", "sku", "hsn", "sac", "catalog"],
    shortcut: "G I",
  },
  {
    id: "stock",
    kind: "page",
    title: "Stock",
    description: "Godown-wise inventory levels, batches, serials, and valuation.",
    href: "/stock",
    icon: "stock",
    section: "main",
    keywords: ["stock", "inventory", "godown", "warehouse", "batch", "valuation"],
  },
  {
    id: "reports",
    kind: "page",
    title: "Reports",
    description: "Financial statements, registers, ageing, and GST/TDS reports.",
    href: "/reports",
    icon: "reports",
    section: "main",
    keywords: ["reports", "statements", "analytics", "trial balance", "p&l", "balance sheet"],
  },
  {
    id: "automation",
    kind: "page",
    title: "Automations",
    description: "Scheduled reminders, recurring entries, and workflow rules.",
    href: "/automation",
    icon: "automation",
    section: "main",
    keywords: ["automations", "reminders", "recurring", "rules", "whatsapp"],
  },

  // ── Business group ──────────────────────────────────────────────────────
  {
    id: "business.dashboard",
    kind: "page",
    title: "Dashboard",
    description: "Business performance, cashflow trends, and KPI summary.",
    href: "/dashboard",
    icon: "dashboard",
    section: "business",
    keywords: ["dashboard", "overview", "kpi", "metrics", "cashflow", "business"],
  },

  // ── Books group ─────────────────────────────────────────────────────────
  {
    id: "books.entries",
    kind: "page",
    title: "All entries",
    description: "Complete voucher daybook across sales, purchases, receipts, and journals.",
    href: "/vouchers",
    icon: "entries",
    section: "books",
    keywords: ["entries", "vouchers", "daybook", "journal", "transactions"],
  },
  {
    id: "books.accounts",
    kind: "page",
    title: "Chart of accounts",
    description: "Account groups, ledgers, Schedule III heads, and opening balances.",
    href: "/accounts",
    icon: "accounts",
    section: "books",
    keywords: ["chart of accounts", "coa", "ledgers", "account groups", "schedule iii"],
  },
  {
    id: "books.gst",
    kind: "page",
    title: "GST",
    description: "GSTR-1, GSTR-3B, e-Invoices, TDS/TCS, and tax compliance hub.",
    href: "/gst",
    icon: "gst",
    section: "books",
    advanced: true,
    keywords: ["gst", "gstr-1", "gstr-3b", "tax", "compliance", "e-invoice", "tds", "tcs"],
  },
  {
    id: "books.imports",
    kind: "page",
    title: "Imports",
    description: "Import masters and vouchers from Tally XML, Busy, Excel, or CSV.",
    href: "/imports",
    icon: "imports",
    section: "books",
    advanced: true,
    keywords: ["imports", "tally", "busy", "excel", "csv", "migration"],
  },
  {
    id: "books.activity",
    kind: "page",
    title: "Activity",
    description: "Chronological audit trail of every accounting and settings change.",
    href: "/activity",
    icon: "activity",
    section: "books",
    advanced: true,
    keywords: ["activity", "audit trail", "logs", "history", "mca"],
  },

  // ── Additional routes (searchable & covered, hidden from sidebar tree) ──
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

  // ── Settings sections (flat list in secondary sidebar) ──────────────────
  {
    id: "settings.profile",
    kind: "setting",
    title: "Business profile",
    description: "Company identity, contact info, and legal registration.",
    href: "/settings/profile",
    icon: "building",
    section: "settings",
    keywords: ["business profile", "company", "gstin", "pan", "address", "general"],
    aliases: ["general"],
  },
  {
    id: "settings.books",
    kind: "setting",
    title: "Books & periods",
    description: "Financial years, numbering series, procurement, and GST defaults.",
    href: "/settings/books",
    icon: "books",
    section: "settings",
    keywords: ["books", "financial year", "fy", "numbering", "series", "invoicing", "tax"],
    aliases: ["invoicing", "numbering", "tax"],
  },
  {
    id: "settings.templates",
    kind: "setting",
    title: "Print & PDF templates",
    description: "Document header, branding, bank details, UPI QR, and footer notes.",
    href: "/settings/templates",
    icon: "printer",
    section: "settings",
    keywords: ["print", "pdf", "templates", "branding", "logo", "signature", "bank details"],
    aliases: ["branding"],
  },
  {
    id: "settings.messaging",
    kind: "setting",
    title: "Messaging & Reminders",
    description: "WhatsApp, Email (Resend), SMS DLT status, and payment notifications.",
    href: "/settings/messaging",
    icon: "message",
    section: "settings",
    keywords: ["messaging", "reminders", "whatsapp", "email", "sms", "communication"],
    aliases: ["communication", "reminders", "channels"],
  },
  {
    id: "settings.team",
    kind: "setting",
    title: "Users & roles",
    description: "Team members, role permissions, 2FA, and user invites.",
    href: "/settings/team",
    icon: "users",
    section: "settings",
    keywords: ["users", "roles", "team", "members", "invite", "rbac", "2fa"],
    aliases: ["members", "roles"],
  },
  {
    id: "settings.billing",
    kind: "setting",
    title: "Plans & billing",
    description: "Subscription tier, usage quotas, payment methods, and receipts.",
    href: "/settings/billing",
    icon: "wallet",
    section: "settings",
    keywords: ["plans", "billing", "subscription", "upgrade", "payment method"],
    aliases: ["subscription", "plans"],
  },
  {
    id: "settings.backup",
    kind: "setting",
    title: "Connected accounts & backup",
    description: "Automated backups, bank feeds, and export files.",
    href: "/settings/backup",
    icon: "download",
    section: "settings",
    keywords: ["backup", "connected accounts", "integrations", "export", "restore"],
    aliases: ["integrations"],
  },
  {
    id: "settings.assistant",
    kind: "setting",
    title: "AI assistant",
    description: "Hosted model consent, quotas, confirmed business notes, and profile.",
    href: "/settings/assistant",
    icon: "sparkles",
    section: "settings",
    keywords: ["ai assistant", "indi", "consent", "notes", "memory"],
    aliases: ["ai", "what-the-assistant-knows"],
  },
  {
    id: "settings.appearance",
    kind: "setting",
    title: "Appearance & Accessibility",
    description: "Theme, density, reduced motion, and contrast display preferences.",
    href: "/settings/appearance",
    icon: "sliders",
    section: "settings",
    keywords: ["appearance", "accessibility", "theme", "dark mode", "reduced motion"],
    aliases: ["theme", "accessibility"],
  },
  {
    id: "settings.developer",
    kind: "setting",
    title: "Developer & data",
    description: "Company identifiers, API tokens, and danger zone.",
    href: "/settings/developer",
    icon: "code",
    section: "settings",
    keywords: ["developer", "api", "tokens", "danger zone", "data"],
    aliases: ["danger"],
  },

  // ── Reports (from reportCatalogue) ──────────────────────────────────────
  ...REPORT_ENTRIES,

  // ── Quick Actions ───────────────────────────────────────────────────────
  {
    id: "action.new.sale",
    kind: "action",
    title: "Add sale",
    description: "Create a new GST sales invoice.",
    href: "/vouchers/new?flow=sale",
    actionId: "entry.new.sale",
    icon: "plus",
    keywords: ["add sale", "new invoice", "create invoice", "billing", "tax invoice"],
  },
  {
    id: "action.new.purchase",
    kind: "action",
    title: "Add purchase bill",
    description: "Record a new supplier purchase bill.",
    href: "/vouchers/new?flow=purchase",
    actionId: "entry.new.purchase",
    icon: "plus",
    keywords: ["add purchase", "new bill", "vendor bill", "expense"],
  },
  {
    id: "action.new.receipt",
    kind: "action",
    title: "Add receipt (Money in)",
    description: "Record payment received from a customer.",
    href: "/vouchers/new?flow=money-in",
    actionId: "entry.new.receipt",
    icon: "plus",
    keywords: ["add receipt", "money in", "customer payment", "collection"],
  },
  {
    id: "action.new.payment",
    kind: "action",
    title: "Add payment (Money out)",
    description: "Record payment made to a supplier or expense.",
    href: "/vouchers/new?flow=money-out",
    actionId: "entry.new.payment",
    icon: "plus",
    keywords: ["add payment", "money out", "supplier payout"],
  },
  {
    id: "action.new.credit-note",
    kind: "action",
    title: "Issue credit note",
    description: "Create a sales return or GST credit note.",
    href: "/vouchers/new?flow=sale-return",
    actionId: "entry.new.credit-note",
    icon: "plus",
    keywords: ["credit note", "sales return"],
  },
  {
    id: "action.new.debit-note",
    kind: "action",
    title: "Issue debit note",
    description: "Create a purchase return or supplier debit note.",
    href: "/vouchers/new?flow=purchase-return",
    actionId: "entry.new.debit-note",
    icon: "plus",
    keywords: ["debit note", "purchase return"],
  },
  {
    id: "action.new.journal",
    kind: "action",
    title: "Add journal entry",
    description: "Post a manual debit/credit adjustment voucher.",
    href: "/vouchers/new?flow=adjustment",
    actionId: "entry.new.journal",
    icon: "plus",
    keywords: ["journal", "adjustment", "jv", "manual entry"],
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

export function getSidebarMainEntries(): NavEntry[] {
  return NAV_MANIFEST.filter(
    (e) =>
      e.section === "main" &&
      !e.parentId &&
      !e.sidebarHidden &&
      e.kind === "page",
  );
}

export function getSidebarChildren(parentId: string): NavEntry[] {
  return NAV_MANIFEST.filter(
    (e) => e.parentId === parentId && !e.sidebarHidden,
  );
}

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
