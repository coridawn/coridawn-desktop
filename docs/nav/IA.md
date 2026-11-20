# Navigation Information Architecture (IA) Specification

This document serves as the single source of truth for the Indisoftpro application navigation hierarchy, presentation rules, search aliases, and developer guidelines for adding or modifying navigation items.

---

## 1. Information Architecture Table

| ID | Title | Parent ID | Group | Aliases | Advanced | Presentation | Landing Route / Href |
|---|---|---|---|---|---|---|---|
| `home` | Home | — | — | `dashboard`, `overview`, `summary` | No | `leaf` | `/` |
| `sales` | Sales | — | — | — | No | `secondary` | `/vouchers?type=sales` (landing: `sales.invoices`) |
| `sales.invoices` | Invoices | `sales` | Transactions | `bills`, `tax invoice` | No | — | `/vouchers?type=sales` |
| `sales.receipts` | Payments received | `sales` | Transactions | `receipts`, `receipt voucher`, `money in` | No | — | `/vouchers?type=receipt` |
| `sales.credit-notes` | Credit notes | `sales` | Transactions | `sales return`, `refund` | No | — | `/vouchers?type=credit_note` |
| `sales.customers` | Customers | `sales` | Customers & records | `clients`, `debtors` | No | — | `/parties?side=debtor` |
| `sales.register` | Sales register | `sales` | Customers & records | `sales book`, `sales report` | No | — | `/reports/sales-register` |
| `purchases` | Purchases | — | — | — | No | `secondary` | `/vouchers?type=purchases` (landing: `purchases.bills`) |
| `purchases.orders` | Purchase orders | `purchases` | Transactions | `po`, `order` | No | — | `/purchase-orders` |
| `purchases.grn` | Goods receipts (GRN) | `purchases` | Transactions | `goods received note`, `inward`, `receive stock` | No | — | `/goods-receipts` |
| `purchases.bills` | Bills | `purchases` | Transactions | `purchase invoice`, `supplier invoice`, `expense` | No | — | `/vouchers?type=purchases` |
| `purchases.payments` | Payments made | `purchases` | Transactions | `vendor payment`, `pay supplier`, `money out` | No | — | `/vouchers?type=payment` |
| `purchases.debit-notes` | Debit notes | `purchases` | Transactions | `purchase return` | No | — | `/vouchers?type=debit_note` |
| `purchases.suppliers` | Suppliers | `purchases` | Suppliers & records | `vendors` | No | — | `/parties?side=creditor` |
| `purchases.register` | Purchase register | `purchases` | Suppliers & records | `purchase book` | No | — | `/reports/purchase-register` |
| `banking` | Banking | — | — | `bank`, `cash`, `upi`, `reconciliation`, `statement` | No | `leaf` | `/banking` |
| `inventory` | Inventory | — | — | `warehouse`, `godown` | No | `inline` | `/items` (landing: `inventory.items`) |
| `inventory.items` | Items | `inventory` | Inventory | `products`, `services`, `stock items` | No | — | `/items` |
| `inventory.stock` | Stock | `inventory` | Inventory | `inventory balance`, `godown stock` | No | — | `/stock` |
| `accounting` | Accounting | — | — | `daybook`, `books` | No | `secondary` | `/vouchers` (landing: `accounting.entries`) |
| `accounting.entries` | All transactions | `accounting` | Everyday | `day book`, `vouchers`, `journal`, `entries` | No | — | `/vouchers` |
| `accounting.gst` | GST | `accounting` | Everyday | `gstr`, `returns`, `tax`, `e-invoice`, `e-way bill` | No | — | `/gst` |
| `accounting.imports` | Import data | `accounting` | Everyday | `upload`, `excel`, `tally import` | No | — | `/imports` |
| `accounting.accounts` | Chart of accounts | `accounting` | Accountant tools | `ledgers`, `groups`, `coa` | Yes | — | `/accounts` |
| `accounting.activity` | Audit trail | `accounting` | Accountant tools | `activity`, `log`, `history`, `changes` | Yes | — | `/activity` |
| `reports` | Reports | — | — | `financial statements`, `mis`, `balance sheet` | No | `leaf` | `/reports` |
| `automations` | Automations | — | — | `workflows`, `schedules` | No | `leaf` | `/automation` |

---

## 2. The 5-Item Threshold Rule

1. **Threshold Constant**: `SECONDARY_NAV_MIN_CHILDREN = 5` defined in `@/config/nav-manifest.ts`.
2. **Behavior**:
   - Any primary parent entry with **5 or more declared visible sub-items** automatically resolves to `presentation: "secondary"`.
   - In desktop expanded mode, clicking a secondary parent navigates directly to its landing child (`entry.href`) and opens a dedicated secondary sidebar (240px / `w-nav-secondary`).
   - The primary sidebar collapses automatically to a compact rail (`w-nav-rail`).
   - Any primary parent with **fewer than 5 sub-items** (e.g. `Inventory`, with 2 items) resolves to `presentation: "inline"`, rendering as an expandable inline accordion in the primary sidebar.
3. **Beginner Mode (Hide Advanced)**:
   - When the user enables Beginner mode ("Hide advanced"), items marked with `advanced: true` (e.g. Chart of accounts, Audit trail) are hidden from the secondary menu.
   - However, the parent's presentation **remains stable** as `secondary` based on its total declared children, preventing layout jumping or navigation disorientation.

---

## 3. Checklist: How to Add a New Navigation Item or Section

When adding a new route, destination, or feature to Indisoftpro, follow this step-by-step checklist:

1. **Update `apps/app/src/config/nav-manifest.ts`**:
   - Assign a unique, namespaced `id` (e.g. `sales.estimates` or `payroll`).
   - Set a user-friendly, task-first `title` (maximum 24 characters, sentence case).
   - Write a clear, 1-line `description` explaining what the page does.
   - Specify `href` with canonical route and query parameters.
   - Provide an icon name matching `NavIconName`.
   - If the item belongs under an existing parent, specify `parentId` and `group`.
   - Add search `aliases` (common accountant terms, abbreviations, and informal names).
   - Add route `matchers` or `matchPathPrefix` if the item matches child or detail screens.
   - If the item is intended only for professional accountants, set `advanced: true`.

2. **Verify Icon Mapping**:
   - Check `apps/app/src/components/shell/nav-icons.tsx`.
   - If introducing a new icon, ensure it adheres to the stroke/lucide rule in `@indisoftpro/ui/components/ui/icons`.

3. **Check Threshold & Presentation**:
   - If adding a child to a parent that crosses the 5-item threshold (e.g. 4 -> 5), verify that the parent seamlessly transitions to `secondary` presentation.

4. **Verify Dynamic Page Section Hints**:
   - If the new route contains dynamic IDs or sub-views (e.g. `/vouchers/:id` or `/estimates/new`), call `useNavSectionHint("sales")` in the client component to ensure the section secondary sidebar stays sticky.

5. **Run Verification Commands**:
   - `pnpm exec tsx --test apps/app/src/config/__tests__/nav-manifest.test.ts`
   - `pnpm exec tsx --test apps/app/src/lib/search/__tests__/local-search.test.ts`
   - `pnpm exec tsx --test apps/app/src/components/shell/__tests__/sidebar-logic.test.ts`
   - `pnpm --filter @indisoftpro/app typecheck`
   - `pnpm --filter @indisoftpro/app lint`
