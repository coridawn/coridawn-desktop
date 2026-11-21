# Navigation Information Architecture (IA) Specification

This document serves as the single source of truth for the Indisoftpro application navigation hierarchy, canonical unique paths, primary grouping (`Home | Starred | Business | Books`), section secondary sidebar width rules, Starred (Favorites) data model, and interactive navigation patterns.

---

## 1. Canonical Information Architecture Table

Every navigation entry owns a **unique canonical pathname** (query strings never decide section ownership):

| ID                            | Title                       | Parent ID    | Primary / Sub-Group | Canonical Path (`href`)         | Icon               | Starrable | Advanced | Presentation |
| ----------------------------- | --------------------------- | ------------ | ------------------- | ------------------------------- | ------------------ | --------- | -------- | ------------ |
| `home`                        | Home                        | —            | `home`              | `/`                             | `home`             | No        | No       | `leaf`       |
| `sales`                       | Sales                       | —            | `business`          | _(landing: `/sales/invoices`)_  | `sales`            | No        | No       | `secondary`  |
| `sales.invoices`              | Invoices                    | `sales`      | Transactions        | `/sales/invoices`               | `file-text`        | Yes       | No       | —            |
| `sales.receipts`              | Payments received           | `sales`      | Transactions        | `/sales/payments-received`      | `money-in`         | Yes       | No       | —            |
| `sales.credit-notes`          | Credit notes                | `sales`      | Transactions        | `/sales/credit-notes`           | `receipt`          | Yes       | No       | —            |
| `sales.customers`             | Customers                   | `sales`      | Customers & records | `/sales/customers`              | `parties`          | Yes       | No       | —            |
| `sales.register`              | Sales register              | `sales`      | Customers & records | `/sales/register`               | `reports`          | Yes       | No       | —            |
| `purchases`                   | Purchases                   | —            | `business`          | _(landing: `/purchases/bills`)_ | `purchases`        | No        | No       | `secondary`  |
| `purchases.orders`            | Purchase orders             | `purchases`  | Transactions        | `/purchases/orders`             | `file-text`        | Yes       | No       | —            |
| `purchases.grn`               | Goods receipts (GRN)        | `purchases`  | Transactions        | `/purchases/grn`                | `package`          | Yes       | No       | —            |
| `purchases.bills`             | Bills                       | `purchases`  | Transactions        | `/purchases/bills`              | `bill`             | Yes       | No       | —            |
| `purchases.payments`          | Payments made               | `purchases`  | Transactions        | `/purchases/payments-made`      | `money-out`        | Yes       | No       | —            |
| `purchases.debit-notes`       | Debit notes                 | `purchases`  | Transactions        | `/purchases/debit-notes`        | `receipt`          | Yes       | No       | —            |
| `purchases.suppliers`         | Suppliers                   | `purchases`  | Suppliers & records | `/purchases/suppliers`          | `store`            | Yes       | No       | —            |
| `purchases.register`          | Purchase register           | `purchases`  | Suppliers & records | `/purchases/register`           | `reports`          | Yes       | No       | —            |
| `inventory`                   | Inventory                   | —            | `business`          | _(landing: `/items`)_           | `inventory`        | No        | No       | `inline`     |
| `inventory.items`             | Items                       | `inventory`  | Inventory           | `/items`                        | `items`            | Yes       | No       | —            |
| `inventory.stock`             | Stock                       | `inventory`  | Inventory           | `/stock`                        | `stock`            | Yes       | No       | —            |
| `banking`                     | Banking                     | —            | `business`          | `/banking`                      | `banking`          | Yes       | No       | `leaf`       |
| `automation`                  | Automations                 | —            | `business`          | `/automation`                   | `automations`      | Yes       | No       | `leaf`       |
| `accounting`                  | Accounting                  | —            | `books`             | _(landing: `/vouchers`)_        | `accounting`       | No        | No       | `secondary`  |
| `accounting.entries`          | All transactions            | `accounting` | Everyday            | `/vouchers`                     | `entries`          | Yes       | No       | —            |
| `accounting.gst`              | GST                         | `accounting` | Everyday            | `/gst`                          | `gst`              | Yes       | No       | —            |
| `accounting.imports`          | Import data                 | `accounting` | Everyday            | `/import`                       | `imports`          | Yes       | No       | —            |
| `accounting.accounts`         | Chart of accounts           | `accounting` | Accountant tools    | `/accounts`                     | `accounts`         | Yes       | Yes      | —            |
| `accounting.activity`         | Audit trail                 | `accounting` | Accountant tools    | `/activity`                     | `activity`         | Yes       | Yes      | —            |
| `accounting.cost-centres`     | Cost centres _(CPC ON)_     | `accounting` | Cost & profit       | `/accounting/cost-centres`      | `building`         | Yes       | Yes      | —            |
| `accounting.profit-centres`   | Profit centres _(CPC ON)_   | `accounting` | Cost & profit       | `/accounting/profit-centres`    | `store`            | Yes       | Yes      | —            |
| `accounting.budgets`          | Budgets _(CPC ON)_          | `accounting` | Cost & profit       | `/accounting/budgets`           | `wallet`           | Yes       | Yes      | —            |
| `accounting.cost-allocation`  | Cost allocation _(CPC ON)_  | `accounting` | Cost & profit       | `/accounting/cost-allocation`   | `arrow-left-right` | Yes       | Yes      | —            |
| `accounting.needs-allocation` | Needs allocation _(CPC ON)_ | `accounting` | Cost & profit       | `/reports/needs-allocation`     | `clipboard`        | Yes       | Yes      | —            |
| `reports`                     | Reports                     | `—`          | `books`             | `/reports`                      | `reports`          | Yes       | No       | `leaf`       |

> Note: Entries under the `Cost & profit` group (plus `/accounting/cost-centres/wizard` and CPC `/reports/*` slugs) carry `cpcOnly: true` and are completely hidden from sidebars, command palette suggestions, and report catalogues when `company.cost_profit_centres_enabled = false` or `NEXT_PUBLIC_CPC = "off"`.

---

## 2. Deterministic Active State & Zero Content Reflow

1. **Single Pure Resolver (`resolveActiveNav(pathname)`)**:
   - Located in `apps/app/src/config/nav-manifest.ts`.
   - Returns `{ groupId, parentId, childId } | null` by matching the exact canonical path or the longest segment-aware prefix (`pathOwns`).
   - Query strings never participate in section resolution.
   - Invariant: At most **one** primary entry carries `aria-current="page"` and `.shell-nav-active`; at most **one** secondary child carries `aria-current="page"`.
2. **Zero Horizontal Reflow (`--nav-section-w`)**:
   - `--nav-w: 13.75rem` (220px)
   - `--nav-rail-w: 3.5rem` (56px)
   - `--nav-section-w: calc(var(--nav-w) - var(--nav-rail-w))` (164px)
   - Because `rail (56px) + section (164px) = expanded primary (220px)`, entering or leaving a secondary section (`Sales`, `Purchases`, `Accounting`) changes the main content area width by **0px**.
   - Section sidebar rows are text-only (`h-nav-row`), while the section header displays the parent icon, title, and a distinct double-left chevron (`ChevronsLeftIcon`, `"Hide {Section} menu"`).

---

## 3. Starred (Favorites) & Interactive Navigation

1. **Persistence & RLS (`user_nav_favorites`)**:
   - Scoped to `(company_id, user_id)` with `ENABLE` and `FORCE ROW LEVEL SECURITY` checking both `company_id = current_setting('app.company_id', true)::uuid` and `user_id = current_setting('app.user_id', true)`.
   - Supports 4 target key formats (max 15 items per user per company):
     - `nav:<entryId>`
     - `report:<slug>`
     - `view:<viewId>`
     - `record:<customer|supplier|item|account>:<uuid>`
   - Loaded on the server in `apps/app/src/app/(shell)/layout.tsx` via `loadInitialNavFavoritesBundle` so SSR HTML matches hydrated client state.
2. **Active Marker Rule in Starred Group**:
   - Starred rows pointing to the current page use `aria-current="true"` and a subtle leading dot + white semibold text (never `.shell-nav-active`), preserving the single-highlight invariant for canonical `aria-current="page"`.
3. **Interactive Shortcuts & Quick Create**:
   - `"New"` button directly below Search (`+` in rail) opens `CreateMenuPopover` (`CREATE_ACTIONS`).
   - Command Palette (`Ctrl/Cmd+K` or `/`) opens with `Starred` -> `Recent` -> `Suggested actions` when empty, supports `>` prefix for action filtering, and `Ctrl/Cmd+Enter` to open in a new tab.
   - Go-to chords (`g h`, `g i`, `g p`, `g b`, `g s`, `g c`, `g o`, `g r`, `g t`, `g k`, `g a`, `g e` within 1000ms) and `?` keyboard shortcut guide modal with per-user on/off switch.
   - Breadcrumb parent segment (`Sales`, `Purchases`, `Accounting`) opens a sibling switcher menu.

---

## 4. Verification Commands

- `pnpm --filter @indisoftpro/app exec tsx --test src/config/__tests__/nav-manifest.test.ts src/components/shell/__tests__/sidebar-logic.test.ts src/components/shell/__tests__/favorites-logic.test.ts src/lib/search/__tests__/local-search.test.ts`
- `pnpm --filter @indisoftpro/services exec vitest run src/__tests__/nav-favorites.test.ts`
- `pnpm --filter @indisoftpro/app typecheck`
- `pnpm --filter @indisoftpro/app lint`
- `pnpm --filter @indisoftpro/app exec playwright test e2e/nav-defects-repro.spec.ts e2e/nav-secondary-sidebar.spec.ts`
