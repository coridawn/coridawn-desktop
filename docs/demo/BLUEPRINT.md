# Showcase Demo Company — Phase 1 Blueprint

This blueprint defines the complete, deterministic business story, master catalog, organisational structure, accounting parameters, showcase edge cases, and financial targets for **`Aranya Crafts & Gifting Private Limited`** (`is_demo = true`, slug `aranya-crafts`) and the companion beginner company **`Sharma Tiffin & Catering (Demo)`** (`is_demo = true`, slug `sharma-tiffin`).

---

## 1. Company Identity & Statutory Profile

| Attribute                           | Value (`Aranya Crafts & Gifting Private Limited`)                                                                                                                        |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Legal Name                          | Aranya Crafts & Gifting Private Limited                                                                                                                                  |
| Trade Name / Switcher Badge         | Aranya Crafts & Gifting _(Demo)_                                                                                                                                         |
| Slug                                | `aranya-crafts` (`is_demo = true`)                                                                                                                                       |
| Constitution                        | `pvt_ltd` (Private Limited Company)                                                                                                                                      |
| Home State                          | `06` — Haryana (`HR`)                                                                                                                                                    |
| Registered Office & Showroom        | Unit 14, Artisan Arcade, Sector 29, Gurugram, Haryana `122001`                                                                                                           |
| Factory & Raw Store                 | Plot C-18, Phase IV Craft Cluster, IMT Manesar, Haryana `122051`                                                                                                         |
| Distribution Unit                   | Plot B-9, Okhla Logistics Enclave Phase II, New Delhi (`07`) `110020` _(modeled via Delhi Distribution Godown + Corporate/Distributor PCs)_                              |
| Fictional GSTIN (Mod-36 valid)      | Format `06AABCA4128M1Z<chk>` (registered in repo mock GSTIN provider)                                                                                                    |
| Fictional PAN                       | `AABCA4128M`                                                                                                                                                             |
| Fictional Udyam / CIN               | `UDYAM-HR-05-0041289` (Small) · `U36999HR2022PTC098412`                                                                                                                  |
| Emails / Phones / Web               | `hello@aranya.demo.example` · `+91-98000-00100` · `https://aranya.demo.example`                                                                                          |
| Banking & UPI                       | `Demo Bank Ltd` · Sector 29 Gurugram · A/c `50200041008812` · IFSC `DEMO0000412` · UPI `aranyacrafts@demobank`                                                           |
| Logo & Signatory                    | Inline geometric lotus & craft vessel SVG stored as data/asset URI · Signatory: `Arjun Mehta, Managing Director`                                                         |
| Entitlements                        | Active `enterprise` plan (`multi_godown`, `einvoice`, `ewaybill`, `bank_matching`, `reminders`, `ai_assistant`, `api_access`, `999999` limits, zero trial banner)        |
| Time Horizon (`--as-of=YYYY-MM-DD`) | Default `--as-of` = today (`Asia/Kolkata`). `books_begin_date` = `01 Apr` of `currentFY - 1` (two consecutive FYs: closed Prior FY + active Current FY up to `--as-of`). |

---

## 2. Business Story, Channels & Macroeconomic Targets

Aranya Crafts manufactures handcrafted wood-and-brass home décor, curates festive/corporate hampers, resells curated gift electronics & gourmet assortments, and provides custom laser engraving and installation services across **4 profit centres**:

1. **Retail Showroom** (Sector 29 flagship store — walk-in tax-inclusive B2C bills & instant UPI/card receipts)
2. **Online D2C** (Website + online marketplaces — inter-state & intra-state parcels settled via Payment Gateway Clearing net of fees)
3. **Corporate B2B Gifting** (Large bespoke festival & onboarding hampers with engraving services & Net 30/45/60 terms)
4. **Distributors & Wholesale** (Multi-state trade dealers on slab pricing and credit limits)

### Seasonality Curve & Current-FY Financial Targets (`--scale=1.0`, `--as-of` default)

- **Seasonal Multiplier by Fiscal Month**:
  - `Apr–Jul` (`M1–M4`): `0.85x – 0.95x` steady corporate & retail run rate
  - `Aug` (`M5`): `1.20x` Raksha Bandhan gift hamper lift
  - `Sep–Dec` (`M6–M9`): `1.45x – 1.85x` peak Diwali, corporate gifting & wedding season
  - `Jan–Mar` (`M10–M12`): `0.70x – 0.85x` post-festive slowdown & year-end clearance
- **Prior FY**: ~65% of Current FY run rate (~1,050–1,300 vouchers), fully closed via `closeFiscalYearAndCarryForward` with `lockPeriod: true`.
- **Current FY YTD Targets** (`01 Apr` to `--as-of`):
  - Revenue: **₹2.70 Cr – ₹3.20 Cr** (~15–20% YoY run-rate growth vs prior FY equivalent period)
  - Gross Margin: **36% – 40%**
  - Net Profit Margin: **8% – 11%**
  - Receivables DSO: **45 – 55 days** (populated across `Current`, `1–30`, `31–60`, `61–90`, `90+` buckets)
  - Payables DPO: **35 – 45 days**
  - Stock DSI: **60 – 75 days**
  - Invariants: zero negative stock in any item/godown; zero negative cash; CC/OD facility stays within ₹25,00,000 limit; net GST payable positive in most months; opening Balance Sheet strictly balanced (`Debits = Credits`).
  - Volume: **~2,600–3,200 vouchers total** across both FYs at `scale=1.0` (~1,350–1,650 at `scale=0.5`), seeding within `< 5 min`.

---

## 3. Personas & Access Control (8 Users, `@aranya.demo.example`)

All passwords come from `process.env.DEMO_PASSWORD` (or are randomly generated once per seed run and printed only by `demo:credentials`; never hardcoded or committed).

| #   | Name            | Email                                 | App Role     | Ownership / Scope / Persona Favourites                                                                                                                                 |
| --- | --------------- | ------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Arjun Mehta     | `arjun.mehta@aranya.demo.example`     | `owner`      | MD & Presenter · Full access + Demo Persona Switcher · Stars: `Profit centre P&L`, `Budget vs Actual`, `Receivables` (`Customers owe you`), `Purchase orders`          |
| 2   | Kavita Rao      | `kavita.rao@aranya.demo.example`      | `admin`      | Senior Manager – Operations · L2 PO Approver · Stars: `Purchase orders`, `Profit centre P&L`, `Cost allocation`, `Stock summary`                                       |
| 3   | Rohan Verma     | `rohan.verma@aranya.demo.example`     | `accountant` | Assistant Manager – Purchase · L1 PO Approver · Stars: `Purchase orders`, `Goods receipts (GRN)`, `Pending purchase orders`, `Suppliers`                               |
| 4   | Priya Nair      | `priya.nair@aranya.demo.example`      | `accountant` | Senior Accountant · GL, GST, Bank Reco, CPC, Budgets · Stars: `Bills`, `Payments made`, `GST`, `Banking`, `Needs allocation`                                           |
| 5   | Vikram Singh    | `vikram.singh@aranya.demo.example`    | `staff`      | Sales Executive · Sales & Receipts (no `budget.override`) · Stars: `Invoices`, `Payments received`, `Customers`, `Credit notes`                                        |
| 6   | Suresh Yadav    | `suresh.yadav@aranya.demo.example`    | `staff`      | Store Keeper · GRNs, Stock Transfers & Adjustments · Stars: `Stock`, `Goods receipts (GRN)`, `Items`, `Stock summary`                                                  |
| 7   | Devendra Sharma | `devendra.sharma@aranya.demo.example` | `staff`      | **Production Head · `user_analysis_access` restricted strictly to `Production` cost-centre subtree** · Stars: `Cost centres`, `Cost centre summary`, `Stock`           |
| 8   | CA Rajesh Gupta | `ca.rajesh.gupta@aranya.demo.example` | `ca_auditor` | External CA / Auditor · Read-only Reports, GST & Chained Audit Trail · Stars: `Account balances check`, `Did I make money?`, `Audit trail`, `CPC vs GL reconciliation` |

---

## 4. Chart of Accounts & Balanced Opening Balance Sheet (`01 Apr` Prior FY)

Uses `seedCompanyMasters` predefined groups/ledgers plus showcase ledgers across EVERY nature (`equity`, `liability`, `asset`, `income`, `expense`), verifying **no capital, cash, bank, tax, or control ledger is flagged `is_party = true`**:

- **Equity (`Cr`)**: Share Capital (₹40,00,000), Securities Premium / Reserves & Surplus (₹18,50,000), Retained Earnings (system).
- **Liabilities (`Cr`)**: Demo Bank Term Loan – Machinery (₹18,00,000 opening, ₹48,500 monthly EMI split Principal + Interest), Demo Bank Cash Credit / OD (₹4,20,000 opening Cr within ₹25,00,000 limit), Duties & Taxes (`CGST Input/Output`, `SGST Input/Output`, `IGST Input/Output`, `CGST/SGST/IGST RCM Payable`, `TDS Payable 194C`, `TDS Payable 194J`, `TDS Payable 194I`), Provision for Expenses / Statutory Dues (`PF/ESIC Payable`), Opening Sundry Creditors (₹9,40,000 across 5 opening supplier bills).
- **Fixed Assets & Non-Current Assets (`Dr`)**: Workshop Machinery & Brass Furnaces (₹24,00,000 gross / ₹3,60,000 Accum Dep), Showroom Furniture & Displays (₹8,50,000 / ₹1,10,000 Accum Dep), Office Computers & Laser Engravers (₹5,40,000 / ₹1,35,000 Accum Dep), Delivery Van — Haryana (₹9,20,000 / ₹1,65,000 Accum Dep), Security Deposit — Sector 29 Showroom (₹4,50,000), Security Deposit — Manesar Factory (₹3,00,000), Advance Income Tax FY Prev (₹1,80,000).
- **Current Assets (`Dr`)**: Demo Bank Current A/c 0041 (₹12,60,000), DemoPay Gateway Clearing (₹85,000), Cash on Hand (₹95,000), Petty Cash (₹18,000), Opening Sundry Debtors (₹14,62,000 across 7 opening customer bills), Opening Inventory (`Stock-in-hand` via godown opening sync = ₹26,10,000).
- **Balancing Check**: `Total Opening Assets = Total Opening Equity + Liabilities = ₹97,80,000.00` (exact ₹0.00 trial balance drift).
- **Income & Expense Heads**:
  - Sales by Channel / Type (`Domestic Sales - Goods`, `Inter-state Sales - Goods`, `Retail Counter Sales`, `Service Income - Engraving & Wrapping`, `Shipping & Freight Recovery`, `Other Income - Scrap & Interest`)
  - Direct Cost / COGS (`Raw Material Consumed`, `Purchase Accounts`, `Cost of Goods Sold`, `Job Work & Artisan Charges`, `Inbound Freight & Cartage`)
  - Indirect Expenses (`Salaries & Wages` **[CC Mandatory]**, `Factory & Showroom Rent` **[CC Mandatory]**, `Electricity & Furnace Fuel`, `Digital & Performance Ads`, `Outbound Logistics & Courier`, `Packaging Supplies Expensed`, `IT & SaaS Subscriptions`, `Professional & CA Fees`, `Interest on Term Loan & OD`, `Payment Gateway Fees`, `Bank Charges`, `Depreciation`, `Stock Differences / Damage`).

---

## 5. Multi-Godown Inventory & Catalog Blueprint (~123 Items)

### 5 Godowns

1. `Factory Raw-Material Store` (`Manesar`, RM & Packaging inflows + Production issue)
2. `Finished Goods Warehouse (Gurugram)` (Default FG hub + Production output + B2B dispatch)
3. `Retail Showroom Stock` (Sector 29 flagship store transfers + POS retail sales)
4. `Delhi Distribution Godown` (Okhla hub — Distributor dispatches & inter-godown transfers)
5. `Quarantine / Damaged` (Rejected GRN receipts + transit damage stock adjustments)

### Catalog Mix (~123 Items using Verified Repo HSN/SAC & Active Tax Rates)

| Group                    | Count  | Sample SKUs & Tracking                                                                                                                                                                                                   | Verified HSN/SAC & Rate Basis                                    |
| ------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| **Wooden Décor**         | 14 FG  | Carved Sheesham Wall Panel, Mango Wood Urli Bowl, Rosewood Jewelry Chest, Spice Box 9-Partition, Sculpted Elephant Pair                                                                                                  | `9403` (18% GST; `4420` noted in `CA-REVIEW.md`)                 |
| **Brass & Puja**         | 14 FG  | Moradabad Diya Stand, Panchdhatu Shankh Aarti, Hammered Brass Urli, Antique Tea Light Lantern, Brass Ganesha Murti                                                                                                       | `9403` / `7318` benchmark rates (`8306` noted in `CA-REVIEW.md`) |
| **Ceramic & Serveware**  | 10 FG  | Indigo Glazed Kulhad Set (6 Pcs), Terracotta Wine Cooler, Matte Ceramic Grazing Platter                                                                                                                                  | Active 18% slab (`6912` noted in `CA-REVIEW.md`)                 |
| **Festive Hampers**      | 12 FG  | Royal Diwali Sovereign Hamper, Shubh Labh Puja Kit, Luxury Dry-Fruit & Brass Tray Box _(Box of 6 alt unit)_                                                                                                              | `4819` / `1905` / `9403`                                         |
| **Corporate Gift Sets**  | 12 FG  | Executive Leatherette Desk & Brass Pen Set, Welcome Onboarding Crate, Eco-Luxe Bamboo & Cup Box _(Set/Box conversions)_                                                                                                  | `4820` (18%), `9608` (18%), `9403` (18%)                         |
| **Wedding Return Gifts** | 8 FG   | Silver-Plated Vermilion Potli Set, Embroidered Velvet Thali Cover, Satin Jewellery Box                                                                                                                                   | `5208` (5%), `3926` (18%), `9403` (18%)                          |
| **Trading Goods**        | 12 FG  | **Serial-tracked**: `Brass Bluetooth Lantern Speaker`, `Digital Brass Desk Clock`; **Batch/Expiry-tracked**: `Heritage Assam Chai & Almond Kit` _(B-2604/Exp)_, `Artisanal Rose & Cardamom Truffle Hamper`               | `8517`/`850760` (18%), `1905` (18%), `3401` (18%)                |
| **Raw Materials**        | 25 RM  | Seasoned Sheesham Planks (`CFT/Mtr`), Mango Wood Blocks, Brass Ingots (`KGS`), Embossed Brass Sheet (`KGS`), PU Wood Lacquer, Brass Antique Patina Chemical, Velvet Fabric (`MTR`), Wood Adhesive, Brass Hinges (`7318`) | `7214`/`7318`/`5208`/`3926`                                      |
| **Packaging**            | 10 PKG | Magnetic Rigid Gift Box (`4819`), 5-Ply Master Carton (`4819`), Kraft Bubble Mailer, Satin Ribbon Roll (`MTR`), BOPP Tape (`NOS`), Honey-comb Kraft Wrap                                                                 | `4819` (see `CA-REVIEW.md`), `4802`/`3923` (18%)                 |
| **Services (SAC)**       | 6 SVC  | `Laser Engraving & Monogramming`, `Corporate Logo Foil Printing`, `Luxury Gift Wrapping`, `Custom Prototype Design`, `Corporate Event Display Installation`, `Express Insured Handling`                                  | `998314`, `998311`, `9987` (18% SAC)                             |

- **Stock Health Showcase**:
  - ~108 items stocked cleanly above reorder level across FG/RM/Showroom/Delhi godowns.
  - **5 Low-Stock items** (current qty `2–8` below reorder level `15–25`) trigger Low Stock Alerts & Indi `get_low_stock`.
  - **3 Out-of-Stock items** (`0.0000` qty after full depletion via legitimate posted sales/transfers) visible on Stock Summary.

---

## 6. Counterparties, GSTIN Mock Registry & Banking CSV

- **Customers (`~45` core + `~60` lazy D2C buyers)**:
  - **16 Corporate B2B** across HR, DL, MH, KA, TN, GJ, WB, RJ (e.g. `Apex Finserv India Pvt Ltd`, `Meridian Tech Parks Pvt Ltd`, `Saffron Hospitality Group`, `Indus Architecture Studios`).
  - **8 Distributors/Retailers** (e.g. `Rajdhani Décor Emporium (DL)`, `Deccan Heritage Stores (KA)`, `Marwar Lifestyle Palace (RJ)`).
  - **2 Marketplace Settlement Customers** (`DemoOnlineMart Marketplace`, `DemoCorp Gifting Portal`).
  - **Walk-in Cash Customer** (default showroom walk-in POS).
  - **Deliberate Showcase Customers**:
    - `Apex Finserv India Pvt Ltd`: Credit limit ₹8,00,000 — **currently over credit limit** (~₹9,45,000 open AR across aging invoices).
    - `Veda Boutique Emporium`: GSTIN registered with **`gstin_status = 'Cancelled'`** (triggers cancelled GSTIN warning banner).
    - `Kaveri Craft Gallery`: Valid-format GSTIN marked **`status = 'Not Found'`** in mock provider for manual-entry/warning showcase.
    - `Vanguard Global SEZ Solutions LLP`: **SEZ / Special Zero-Rated** corporate buyer (`06AABCV...`, IGST 0% LUT treatment flagged in `CA-REVIEW.md`).
- **Suppliers (`20`)**:
  - Timber Mill (`Satpura Hardwood Mill HR`), Brass Foundry (`Kansara Brass Casting Foundry UP`), Kiln (`Brij Glaze Ceramics UP`), Corrugated Packaging (`Surya Paperboard Packaging HR` — **MSME Small Udyam**), `Demo Freight Carriers` (**GTA `996511` 5% RCM**), Utilities (`Dakshin Grid Power HR`), Landlord (`Manesar Industrial Estates LLP` — **194I Rent TDS**), `Demo Ads Platform`, `CloudBook SaaS India`, `Haryana Brass Hardware Co` (**Composition Dealer**), `Kutch Artisans Samiti` (**Unregistered Supplier**), `Old Craft Finishing Co` (**Cancelled GSTIN warning**), plus statutory & packaging vendors.
- **GSTIN Mock Provider**: Every registered customer & supplier GSTIN + **5 spare presenter GSTINs** (listed in `DEMO-GUIDE.md`) resolve deterministically in `MOCK_GSTIN_FIXTURES` with zero external HTTP calls.
- **Banking**: `Demo Bank — Current A/c 0041` + `Demo Bank — CC/OD 8812` + `DemoPay Gateway Clearing`; 3 months of CSV bank lines (~120 rows): month `-2` and `-1` reconciled (~85% overall matched), current month partially matched leaving ~15–18 unmatched statement lines (`NEFT credits`, `bank charges`, `OD interest`, `PG payout`) for live matching.

---

## 7. Cost & Profit Centres, SKFs, Cycles, Budgets & PO Approvals

- **CPC Configuration**: `costProfitCentresEnabled = true`, `trackCostCentres = true`, `trackProfitCentres = true`, `trackCostCategories = true`, `allowMultiCentreSplits = true`, `budgetControlMode = "warn"`, `cpcApplyFromDate = <start of current FY>`.
- **Segments (`2`)**: `Direct-to-Consumer` (`Retail Showroom`, `Online D2C`) & `Business-to-Business` (`Corporate B2B Gifting`, `Distributors & Wholesale`), plus system `Unassigned`.
- **Cost Categories (`2`)**:
  - `Department` (`is_primary = true`):
    - `Production` _(Owner: Devendra Sharma)_ › `Woodworking`, `Brass Casting`, `Finishing & Polishing`, `Packaging`
    - `Quality & Stores` _(Owner: Suresh Yadav)_
    - `Procurement & Logistics` _(Owner: Rohan Verma)_ › `Inbound`, `Outbound`
    - `Sales & Marketing` › `Showroom Operations` _(PC: Retail Showroom)_, `Digital Marketing` _(PC: Online D2C)_, `Corporate Sales` _(PC: Corporate B2B Gifting)_
    - `Administration` › `HR & Admin`, `Accounts & Finance`, `IT`
    - `Design & R&D`
  - `Campaign / Project` (`is_primary = false`): `Diwali 2026 Campaign`, `Corporate Order – Apex Finserv`, `Manesar Workshop Expansion`.
- **Deliberate CPC Showcase Data**:
  - **Needs Allocation Queue**: **4 P&L postings** dated on/after `cpcApplyFromDate` on optional accounts intentionally posted without CC/PC so `/reports/needs-allocation` and the Home warning alert render live work items.
  - **Audited Reclassification**: 1 posted Miscellaneous Expense journal reclassified from `HR & Admin` -> `Corporate Sales` with reason `"Reclassified client sample courier to Corporate Sales"` and immutable audit trail.
  - **Multi-Centre Splits**: 1 Packaging/Freight expense split **60/40** (`Inbound` / `Outbound`) and 1 Exhibition Display expense split equally **3 ways** across 3 sales cost centres summing strictly via `splitAmountPaise` (`10000.00` or `3,333.34 / 3,333.33 / 3,333.33` for ₹10,000.00!).
  - **SKFs (`3`)**: `SQFT` (Floor Area Sq Ft), `HEADCOUNT` (Staff Count), `MACHINE_HRS` (Furnace/Machine Hours), populated monthly and carried forward.
  - **Allocation Cycles (`3`)**:
    1. `Rent & Utilities (Area)` — includes exact worked **Admin HQ Rent ₹60,000.00** allocated `3,000 / 1,000 / 500 Sq Ft` -> **`₹40,000.00 / ₹13,333.33 / ₹6,666.67`**!
    2. `IT & Accounts Support (Headcount)`
    3. `Factory Power (Machine Hours)`
       _(All closed months of Current FY posted; current month previewed & ready for live click-to-run!)_
  - **Budgets**: `FY Original Budget` (by Department CC and Channel PC, phased seasonally for `Digital Marketing` peak Oct–Nov) + approved `FY Revised Budget`; `Digital Marketing` current month clearly in **over-budget breach** (e.g. `₹58,000` vs `₹50,000` warning + audited `budget.override` example); **>= 1 approved open PO** shown in `Committed` column of Budget vs Actual.
- **PO Release Strategy (All Lifecycle States Seeded Fresh Relative to `--as-of`)**:
  - `Draft` (2), `Auto-approved <= ₹5,000` (4+), `Pending Level 1 (Assistant Manager)` (2), **`Pending Level 2 (Senior Manager)` (2)**, **`Pending Level 3 (MD)` (1)**, `Approved after Edit (with revision diff)` (1), `Returned for Changes` (1), `Cancelled with Reason` (1), `Partially Received across 2 Godowns` (2), `Fully Received & 3-Way Billed` (15+), `Closed` (3), `Force-Approved by Owner with Reason` (1).

---

## 8. Companion Starter Company (`--company=starter`)

- **Legal / Display Name**: `Sharma Tiffin & Catering (Demo)` (`slug: sharma-tiffin`, `is_demo = true`)
- **Constitution**: `proprietorship`, State `06` Haryana, Simple Mode **ON**, Single Godown (`Main Kitchen Store`), Cost & Profit Centres **OFF**, PO Approvals **OFF**.
- **Scope**: 1 Owner persona (`mohan.sharma@sharma-tiffin.demo.example`), 4 Customers, 3 Suppliers, 8 Menu/Tiffin Items & Services (`5%` / `18%` / `0%`), ~40 clean Sales/Purchase/Receipt/Payment/Expense vouchers over the last 2 months showing a calm, uncluttered beginner experience.
