# Product Navigation Map

> UX0 — P5.5 UI/UX Foundation. Maps every visible feature from ERPNext reference screenshots to simpler Indisoftpro labels, with user intent, phase, permissions, and discovery location.

## Design Principles

1. **Simpler labels** — use plain English, not ERPNext internal names
2. **Progressive disclosure** — show only what the user needs now; advanced features behind search or disclosure
3. **No feature silently dropped** — every ERPNext capability is mapped, even if deferred
4. **Workspace-based** — group by business area (Sales, Purchases, Accounting, etc.), not by document type
5. **Discovery via search** — advanced links discoverable via command palette, not buried in menus

---

## Workspace Map

### Home

| ERPNext   | Indisoftpro Label | User Intent                | Phase | Permission | Discovery   |
| --------- | ----------------- | -------------------------- | ----- | ---------- | ----------- |
| Home      | Home              | See business overview      | P6    | All roles  | Primary nav |
| Dashboard | Dashboard         | See KPIs and trends        | P6    | All roles  | Primary nav |
| Activity  | Activity          | See recent changes         | P6    | All roles  | Primary nav |
| Starred   | Starred           | Quick access to favourites | P6    | All roles  | Primary nav |

### Sales (ERPNext "Selling")

| ERPNext                 | Indisoftpro Label    | User Intent                  | Phase | Permission       | Discovery       |
| ----------------------- | -------------------- | ---------------------------- | ----- | ---------------- | --------------- |
| Customer                | Customers            | Manage buyer records         | P6    | Sales, Admin     | Accounting nav  |
| Quotation               | Quotes               | Send price proposals         | P6    | Sales, Admin     | Accounting nav  |
| Sales Order             | Sales orders         | Confirm customer orders      | P6    | Sales, Admin     | Accounting nav  |
| Sales Invoice           | Sales invoices       | Bill customers               | P6    | Sales, Admin     | Accounting nav  |
| Delivery Note           | Deliveries           | Record goods dispatched      | P6    | Sales, Warehouse | Accounting nav  |
| Sales Return            | Returns (sales)      | Record returned goods        | P6    | Sales, Admin     | Accounting nav  |
| Payment Entry (receipt) | Receipts             | Record customer payments     | P6    | Sales, Accounts  | Accounting nav  |
| Credit Note             | Credit notes (sales) | Issue credit to customers    | P6    | Sales, Admin     | Accounting nav  |
| Pricing Rule            | Pricing rules        | Set discount and price rules | P7    | Admin            | Settings search |
| Item Group              | Item categories      | Organize products            | P6    | Admin            | Settings search |
| Sales Partner           | Partners             | Track commission agents      | P8    | Admin            | Settings search |
| Lead                    | Leads                | Track potential customers    | P8    | Sales, Admin     | Defer           |
| Opportunity             | Opportunities        | Track qualified deals        | P8    | Sales, Admin     | Defer           |

### Purchases (ERPNext "Buying")

| ERPNext                 | Indisoftpro Label       | User Intent                | Phase | Permission          | Discovery       |
| ----------------------- | ----------------------- | -------------------------- | ----- | ------------------- | --------------- |
| Supplier                | Suppliers               | Manage vendor records      | P6    | Purchases, Admin    | Accounting nav  |
| Purchase Order          | Purchase orders         | Order from vendors         | P6    | Purchases, Admin    | Accounting nav  |
| Purchase Invoice        | Purchase bills          | Record vendor bills        | P6    | Purchases, Admin    | Accounting nav  |
| Purchase Return         | Returns (purchases)     | Return goods to vendors    | P6    | Purchases, Admin    | Accounting nav  |
| Payment Entry (payment) | Payments                | Pay vendors                | P6    | Purchases, Accounts | Accounting nav  |
| Debit Note              | Debit notes (purchases) | Issue debit to vendors     | P6    | Purchases, Admin    | Accounting nav  |
| Request for Quotation   | RFQs                    | Request vendor quotes      | P7    | Purchases, Admin    | Settings search |
| Supplier Quote          | Supplier quotes         | Compare vendor prices      | P7    | Purchases, Admin    | Settings search |
| Material Request        | Material requests       | Internal purchase requests | P8    | Admin               | Defer           |

### Accounting (ERPNext "Accounts")

| ERPNext             | Indisoftpro Label   | User Intent                      | Phase | Permission      | Discovery                 |
| ------------------- | ------------------- | -------------------------------- | ----- | --------------- | ------------------------- |
| Voucher Entry       | Vouchers            | Record journal entries           | P6    | Accounts, Admin | Accounting nav            |
| Ledger              | Ledgers             | View account balances            | P6    | Accounts, Admin | Accounting nav            |
| Trial Balance       | Trial balance       | Verify debits = credits          | P6    | Accounts, Admin | Reports tab               |
| Profit & Loss       | Profit & loss       | See income and expenses          | P6    | All roles       | Reports tab               |
| Balance Sheet       | Balance sheet       | See assets, liabilities, capital | P6    | All roles       | Reports tab               |
| Cash Flow           | Cash flow           | See money in and out             | P6    | Accounts, Admin | Reports tab               |
| Bank Reconciliation | Bank reconciliation | Match bank statements            | P6    | Accounts, Admin | Accounting nav (Banking)  |
| Payment Entry       | Payments            | Record all payments              | P6    | Accounts, Admin | Accounting nav            |
| Journal Entry       | Journal             | Record adjusting entries         | P6    | Accounts, Admin | Accounting nav (Vouchers) |
| Payment Request     | Payment requests    | Request payments from parties    | P7    | Accounts, Admin | Settings search           |
| Account             | Accounts            | Manage chart of accounts         | P6    | Admin           | Settings search           |
| Cost Centre         | Cost centres        | Track expenses by department     | P7    | Admin           | Settings search           |
| Budget              | Budgets             | Set spending limits              | P8    | Admin           | Defer                     |
| Closing Balance     | Closing entries     | Close financial year             | P7    | Admin           | Settings search           |
| Taxes and Fees      | Tax templates       | Configure GST rates              | P6    | Admin           | Settings search           |
| Process Deferred    | Deferred revenue    | Recognize deferred amounts       | P8    | Admin           | Defer                     |

### Inventory (ERPNext "Stock")

| ERPNext              | Indisoftpro Label    | User Intent                 | Phase | Permission       | Discovery       |
| -------------------- | -------------------- | --------------------------- | ----- | ---------------- | --------------- |
| Item                 | Items                | Manage goods and services   | P6    | Warehouse, Admin | Accounting nav  |
| Stock Entry          | Stock adjustments    | Adjust inventory quantities | P6    | Warehouse, Admin | Defer           |
| Stock Ledger         | Stock ledger         | View inventory movements    | P6    | Warehouse, Admin | Reports tab     |
| Stock Balance        | Stock summary        | See current stock levels    | P6    | Warehouse, Admin | Reports tab     |
| Serial No            | Serial numbers       | Track individual units      | P7    | Warehouse, Admin | Settings search |
| Batch                | Batches              | Track batch lots            | P7    | Warehouse, Admin | Settings search |
| Warehouse            | Warehouses           | Manage storage locations    | P6    | Warehouse, Admin | Settings search |
| Stock Reconciliation | Stock reconciliation | Correct stock counts        | P7    | Warehouse, Admin | Settings search |
| Landed Cost          | Landed costs         | Add shipping, duty to stock | P7    | Warehouse, Admin | Settings search |
| Quality Inspection   | Quality checks       | Inspect received goods      | P8    | Warehouse, Admin | Defer           |
| Stock UOM Conversion | Units                | Manage measurement units    | P6    | Admin            | Settings search |

### Production (ERPNext "Manufacturing")

| ERPNext         | Indisoftpro Label | User Intent                | Phase | Permission        | Discovery |
| --------------- | ----------------- | -------------------------- | ----- | ----------------- | --------- |
| BOM             | Bill of materials | Define product recipes     | P8    | Production, Admin | Defer     |
| Work Order      | Production orders | Plan manufacturing runs    | P8    | Production, Admin | Defer     |
| Job Card        | Job cards         | Track production tasks     | P8    | Production, Admin | Defer     |
| Production Plan | Production plan   | Plan material requirements | P8    | Production, Admin | Defer     |

### Parties

| ERPNext    | Indisoftpro Label | User Intent                     | Phase | Permission | Discovery       |
| ---------- | ----------------- | ------------------------------- | ----- | ---------- | --------------- |
| Address    | Addresses         | Manage party addresses          | P6    | All roles  | Inline on party |
| Contact    | Contacts          | Manage party contacts           | P6    | All roles  | Inline on party |
| Party Type | Party types       | Classify customers vs suppliers | P6    | Admin      | Settings search |

### Banking

| ERPNext        | Indisoftpro Label | User Intent              | Phase | Permission      | Discovery      |
| -------------- | ----------------- | ------------------------ | ----- | --------------- | -------------- |
| Bank Account   | Bank accounts     | Manage bank accounts     | P6    | Accounts, Admin | Accounting nav |
| Bank Statement | Bank statements   | Import bank feeds        | P6    | Accounts, Admin | Accounting nav |
| Payment Entry  | Payments          | Record bank transactions | P6    | Accounts, Admin | Accounting nav |

### GST (ERPNext "GST")

| ERPNext     | Indisoftpro Label  | User Intent                | Phase | Permission       | Discovery       |
| ----------- | ------------------ | -------------------------- | ----- | ---------------- | --------------- |
| GSTR-1      | GSTR-1 (sales)     | File sales GST return      | P7    | Accounts, Admin  | Reports tab     |
| GSTR-2      | GSTR-2B (purchase) | Reconcile purchase GST     | P7    | Accounts, Admin  | Reports tab     |
| E-Invoice   | E-invoices         | Generate IRN for invoices  | P7    | Accounts, Admin  | Settings search |
| E-Way Bill  | E-way bills        | Generate transport permits | P8    | Warehouse, Admin | Defer           |
| HSN Summary | HSN summary        | View GST by HSN code       | P7    | Accounts, Admin  | Reports tab     |

### Compliance

| ERPNext     | Indisoftpro Label | User Intent           | Phase | Permission      | Discovery       |
| ----------- | ----------------- | --------------------- | ----- | --------------- | --------------- |
| TDS         | TDS               | Deduct tax at source  | P7    | Accounts, Admin | Settings search |
| TCS         | TCS               | Collect tax at source | P7    | Accounts, Admin | Settings search |
| Audit Trail | Audit trail       | View change history   | P6    | Admin           | Settings search |
| Data Export | Data export       | Export for CA review  | P6    | Admin           | Settings search |

### Reports

| ERPNext             | Indisoftpro Label   | User Intent                   | Phase | Permission      | Discovery   |
| ------------------- | ------------------- | ----------------------------- | ----- | --------------- | ----------- |
| Day Book            | Day book            | See all vouchers in order     | P6    | All roles       | Reports tab |
| Trial Balance       | Trial balance       | Verify debits = credits       | P6    | All roles       | Reports tab |
| Profit & Loss       | Profit & loss       | See income and expenses       | P6    | All roles       | Reports tab |
| Balance Sheet       | Balance sheet       | See financial position        | P6    | All roles       | Reports tab |
| Cash Flow           | Cash flow           | See money movement            | P6    | All roles       | Reports tab |
| Receivables         | Receivables         | See outstanding customer dues | P6    | All roles       | Reports tab |
| Payables            | Payables            | See outstanding vendor dues   | P6    | All roles       | Reports tab |
| Stock Summary       | Stock summary       | See current inventory         | P6    | All roles       | Reports tab |
| Stock Ledger        | Stock ledger        | See inventory movements       | P6    | All roles       | Reports tab |
| Sales Register      | Sales register      | See all sales                 | P6    | All roles       | Reports tab |
| Purchase Register   | Purchase register   | See all purchases             | P6    | All roles       | Reports tab |
| Itemised Sales      | Itemised sales      | See sales by item             | P7    | All roles       | Reports tab |
| Itemised Purchase   | Itemised purchase   | See purchases by item         | P7    | All roles       | Reports tab |
| GST Returns         | GST returns         | File GST filings              | P7    | Accounts, Admin | Reports tab |
| Bank Reconciliation | Bank reconciliation | Match bank statements         | P6    | Accounts, Admin | Reports tab |

### Settings

| ERPNext        | Indisoftpro Label | User Intent              | Phase | Permission | Discovery |
| -------------- | ----------------- | ------------------------ | ----- | ---------- | --------- |
| Company        | Company           | Manage company details   | P6    | Admin      | Settings  |
| Financial Year | Financial year    | Set accounting period    | P6    | Admin      | Settings  |
| Users          | Users             | Manage team members      | P6    | Admin      | Settings  |
| Roles          | Roles             | Manage permissions       | P6    | Admin      | Settings  |
| Tax Rates      | Tax rates         | Configure GST rates      | P6    | Admin      | Settings  |
| Numbering      | Numbering         | Set document numbering   | P6    | Admin      | Settings  |
| Print Format   | Print formats     | Customize invoice prints | P7    | Admin      | Settings  |
| Integrations   | Integrations      | Connect bank, GSTN       | P7    | Admin      | Settings  |
| Import         | Import            | Import data from Tally   | P6    | Admin      | Settings  |
| Export         | Export            | Export data for CA       | P6    | Admin      | Settings  |

---

## Shell Design

### Compact App Rail

The left sidebar is a compact rail (collapsed: 48px icon-only; expanded: 260px) with:

1. **Header**: Account menu (company avatar + switcher) + command palette trigger (Ctrl+K)
2. **Tabbed navigation**: Apps / Reports / Chat tabs (visible only when expanded)
3. **Content area**:
   - **Apps tab**: Primary nav (Home, Dashboard, Activity), Accounting nav (Vouchers, Sales, Purchases, Banking, Parties, Items, Reports), Starred section (collapsible), "See all reports" link
   - **Reports tab**: Report catalogue (fetched from API, no mock data)
   - **Chat tab**: AI conversation placeholder (deferred)
4. **Footer**: Collapse sidebar (Ctrl+B), Notifications, Settings

### Workspace Switcher

- Company switcher in AccountMenu shows all companies user belongs to
- Selected company is persistently visible in the shell header
- Financial year selector appears in the page header or filter bar where relevant
- Company and FY changes require server confirmation — cannot be changed through untrusted client state alone

### Collapsible Secondary Navigation

- Sidebar collapses to icon-only rail (48px) preserving active state indicator
- Tooltips show label on hover in collapsed mode
- User preference persisted in localStorage
- On narrow viewport (<768px), sidebar becomes a drawer with focus trap

### Global Search / Command Palette

- Ctrl+K opens command palette dialog
- Searches navigation items, reports, and actions
- Grouped results with category column
- AI fallback for natural language queries
- Keyboard-hint footer (Ctrl+K to close)

### Breadcrumbs

- Below shell header, above page content
- Shows navigation path: Home > Sales > Invoices > INV-001
- Each crumb is clickable for navigation
- Uses coss Breadcrumb component

### Page Title + Action Region

- SceneHeader component provides: icon, title, description, actions
- Actions are right-aligned (e.g., "New invoice" button)
- Star button for favouriting pages (deferred)
- AI assistant toggle button

### Notification Centre

- Bell icon in sidebar footer
- Opens popover with recent notifications
- Grouped by type (system, activity, reminder)
- "Mark all as read" action
- Deep-link to source document on click

### Company Context

- Selected company name and logo visible in AccountMenu
- Financial year visible in page header where relevant
- Cannot be changed without server confirmation

### Account / Company Switcher

- AccountMenu popover shows: company list, account settings, profile, sign out
- Company list shows active company with checkmark
- "Add company" option for admin users

### Responsive Collapse

- **Desktop (>1024px)**: Expanded sidebar (260px) + main content + optional AI panel
- **Tablet (768–1024px)**: Collapsed sidebar (48px) + main content
- **Mobile (<768px)**: Drawer sidebar (280px) with overlay, full-width content
- AI panel becomes full-screen overlay on mobile

---

## Feature Classification

### Current Real Functionality (P5.5)

- Shell with collapsible sidebar, command palette, account menu
- Home page with setup checklist
- Settings tree navigation
- Voucher routes (list, new, detail) with loading/error states
- Import centre with loading/error states
- Generic module empty state
- /dev/ui gallery

### Future Work (P6+)

- All business features (Sales, Purchases, Accounting, Inventory, etc.)
- Real reports with server data
- Notification centre
- Breadcrumbs
- Company/FY persistent context
- AI panel functionality
- Chat conversations
- Export functionality
- Bank reconciliation
- GST filing

### Intentionally Deferred

- Lead and Opportunity management (P8)
- Budget management (P8)
- Quality inspection (P8)
- Production module (P8)
- E-way bills (P8)
- Sales partners (P8)
- Material requests (P8)
- Deferred revenue recognition (P8)

---

## Navigation Rules

1. **No feature dumped in sidebar** — use progressive disclosure; advanced features behind search
2. **No ERPNext internal names** — use plain English labels
3. **No hidden UI for authorization** — hide items based on server-side permissions, not client-side checks
4. **No disabled UI for authorization** — remove items entirely if user lacks permission
5. **Module enabled for company** — show only modules enabled for the selected company
6. **Module enabled for role** — show only items the user's role permits
7. **Concise labels** — max 20 characters per nav item
8. **Navigation search** — all advanced links discoverable via command palette
9. **Settings search** — settings items discoverable via settings search
