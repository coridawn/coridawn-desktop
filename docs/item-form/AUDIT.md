# Audit & Reconnaissance Report: Rebuilding the "Add / Edit Item" Experience

**Author:** Autonomous Engineering Team (Principal Product Designer, Staff Full-Stack Engineer, Indian GST/Accounting Domain Specialist, AI Engineer, QA Lead)  
**Date:** November 4, 2026  
**Workspace:** `D:\wt-ui`  
**Branch:** `final-overhaul`  
**Phase:** Phase 0 — Reconnaissance & Audit

---

## 1. Monorepo Map & Technical Architecture

### Package Layout

- `apps/app`: Next.js 16.4.3 App Router with Turbopack, Tailwind CSS v4, Base UI (via coss), Hugeicons (stroke) + Phosphor/Lucide (fill/duotone). Main business application running under subdomain / app shell.
- `apps/accounts`: Next.js 16.4.3 App Router. Auth, onboarding wizard, membership, and billing.
- `apps/tally-bridge`: Go agent Windows CLI for local TallyPrime XML/HTTP interface over port 9000.
- `packages/contracts`: Pure TypeScript type definitions, domain interfaces, and Zod schemas (`ReportScope`, `Money`, `Quantity`, `IsoDate`, `StockMovement`, `StockLevel`).
- `packages/kernel`: The accounting core engine. Gapless sequence numbering, double-entry voucher posting (12 voucher types), bill allocation, inventory movement journals. All voucher writes pass exclusively through this package.
- `packages/db`: Drizzle ORM (`^0.45.4`) over `postgres.js` (`^3.4.9`) with Supabase Postgres. Multi-tenant RLS via `set_config('app.company_id', ...)` and `set_config('app.user_id', ...)`. Schema modules: `inventory.ts`, `tax.ts`, `kernel.ts`, `party.ts`, `company.ts`, `fiscal_year.ts`, `audit_log.ts`, `automation.ts`, `bank.ts`, `import.ts`, `plan.ts`, `user.ts`.
- `packages/services`: Business services layer: `stock/` (`masters.ts`, `postings.ts`, `valuation.ts`, `hsn-suggestions.ts`), `transactions/`, `ai/`, `billing/`, `reports/`.
- `packages/tax`: GST calculation engine (`engine.ts`), Mod-36 GSTIN validation (`gstin.ts`), state codes.
- `packages/ai`: Multi-provider router (`AiProviderRouter`) supporting Google Gemini (`GEMINI_API_KEY`), NVIDIA NIM (`NVIDIA_API_KEY`), OpenRouter, Groq, Cerebras, and local rule-based fallback.
- `packages/ui`: Design system using Base UI via coss, Tailwind v4 tokens, icons (`@indisoftpro/ui/components/ui/icons`), form inputs, dialogs, drawers, tables, money/quantity formatters.
- `packages/auth`: Better Auth configuration with session management and organization switching.
- `packages/i18n`: Indian numbering system formatter (`₹` lakh/crore formatting, words to numbers).
- `packages/identicon`: Zero-dependency GitHub-style SVG identicon generator.
- `packages/config`: Shared ESLint, Prettier, and TypeScript configurations.

### Key Scripts & Tooling

- `pnpm typecheck` (`turbo run typecheck`): Monorepo typechecking via `tsc --noEmit`.
- `pnpm lint` (`turbo run lint`): ESLint across all 13 packages.
- `pnpm test` (`turbo run test`): Vitest (`v5.0.5`) across all packages.
- `pnpm --filter @indisoftpro/app build`: Next.js production build with Turbopack.
- `pnpm db:migrate`: Drizzle migrations + lane migrations + HSN seed.
- `pnpm seed:demo`: Synthetic demo company generator.
- `pnpm gate`: 11-stage CI/CD verification gate.

### Core Conventions

- **ORM:** Drizzle ORM (`drizzle-orm@0.45.4`) with `postgres.js` client.
- **Tenant Context Resolution:** Handled via `resolveTenant()` in `apps/app/src/lib/tenant-context.ts`. Reads Better Auth session; in development mode falls back to first company in database (`SELECT id FROM company ORDER BY created_at LIMIT 1`).
- **Server Action Security Gates:** `readGate()` and `writeGate()` in `apps/app/src/lib/tenant-gate.ts`. Enforces authentication, tenant membership, and role checks (`viewer` role is blocked from writes with `ROLE_FORBIDDEN`). Actions execute within `attempt(gate, what, work)`.
- **Database Transactions:** `withTenantTx(pgClient, companyId, userId, callback)` sets session variables `app.company_id` and `app.user_id` inside an atomic transaction before executing Drizzle queries.
- **Money & Quantities:** Strictly handled as `numeric(18,2)` / `numeric(18,4)` in PostgreSQL and decimal strings via `decimal.js` in TypeScript. Floating-point arithmetic is forbidden.
- **UI Components:** Base UI via coss, strictly styled using Tailwind tokens (`bg-card`, `bg-surface`, `border-border`, `text-foreground`). No raw arbitrary pixel heights or hex colors in components.

---

## 2. Pre-Existing Baseline (Gate 0 Results)

All baseline commands were executed on Windows 11 (PowerShell) on branch `final-overhaul` before making feature code changes:

| Verification Suite           | Command                                    | Result                        | Notes / Pre-existing Failures                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------- | ------------------------------------------ | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **TypeScript Typecheck**     | `turbo run typecheck`                      | **PASS (13/13 packages)**     | 100% clean across all apps and packages.                                                                                                                                                                                                                                                                                                                                            |
| **Monorepo Lint**            | `turbo run lint`                           | **FAIL (Known pre-existing)** | `@indisoftpro/config`, `contracts`, `db`, `i18n`, `identicon`, `kernel`, `tax` are clean.<br>Known red in `@indisoftpro/ai` (44 problems: unused vars, any types), `@indisoftpro/app` (166 problems: unused vars, Date.now in render, raw button tags in plans), `@indisoftpro/services` (28 problems: unused vars), and `packages/ui` (87 errors owned by UI team per `STATE.md`). |
| **Unit & Engine Tests**      | `vitest run`                               | **PASS**                      | `@indisoftpro/i18n` (32/32 PASS), `@indisoftpro/identicon` (10/10 PASS), `@indisoftpro/accounts` (16/16 PASS), `@indisoftpro/config` (13/13 PASS), `@indisoftpro/contracts` (0 tests, PASS).                                                                                                                                                                                        |
| **Tax Core Tests**           | `pnpm --filter @indisoftpro/tax test`      | **PASS (18/18 PASS)**         | GST engine (10/10), GSTIN validation (8/8).                                                                                                                                                                                                                                                                                                                                         |
| **Kernel Accounting Tests**  | `pnpm --filter @indisoftpro/kernel test`   | **PASS (50/50 PASS)**         | 500 random valid postings tie-out (98s), voucher entry (11/11), golden dataset tie-out (1/1), migration parse/import (35/35).                                                                                                                                                                                                                                                       |
| **Database & Tenancy Tests** | `pnpm --filter @indisoftpro/db test`       | **PASS (18/18 PASS)**         | 50 concurrent cross-tenant RLS transactions repeated 20 times (PASS), smoke (2/2), QA target (7/7), RLS meta (4/4).                                                                                                                                                                                                                                                                 |
| **AI Package Tests**         | `pnpm --filter @indisoftpro/ai test`       | **FAIL (3 tests)**            | 23 passed, 3 failed in `providers.test.ts` (greeting text assertion expected literal 'Indisoftpro', but commit `bf988bd` changed greeting to Sidekick Munshi identity).                                                                                                                                                                                                             |
| **Services Tests**           | `pnpm --filter @indisoftpro/services test` | **FAIL (23 tests)**           | 312 passed, 23 failed (failures in `stock-valuation.test.ts` due to empty string in uuid parameter, `automation-jobs.test.ts`, and `ai-assistant.test.ts` golden question assertions).                                                                                                                                                                                              |
| **Production Build**         | `pnpm --filter @indisoftpro/app build`     | **PASS**                      | Next.js production build with Turbopack compiled successfully in 8.5s; all 31 routes generated cleanly.                                                                                                                                                                                                                                                                             |

---

## 3. Add / Edit Item Path Codebase Walkthrough

### Client-Side Architecture

- **Route File:** `apps/app/src/app/(shell)/items/new/page.tsx` (Add item) & `apps/app/src/app/(shell)/items/[itemId]/page.tsx` (Edit item via `?edit=true`).
- **Parent Component:** `apps/app/src/app/(shell)/items/item-form-client.tsx` (1,444 lines).
  - Contains ~90 discrete `useState` hooks.
  - Controls two primary layout columns: a left content area rendering `BasicTab`, `UnitsTab`, `TaxTab`, `HsnTab`, `InventoryTab`, or advanced tab components, and a right rail (`RightRail`, ~766 lines) housing a 6-step checklist, save buttons, and an "Organize" tab.
  - Uses `FORM_VIEWPORT_HEIGHT = "xl:h-[calc(100dvh-6rem)]"`.
  - Captures `Ctrl+S` (save) and `Ctrl+K` (opens category picker popover, colliding with global search).
  - Draft autosave runs in a `useEffect` on `[isDirty, ...]`, serializing only 11 fields to `item_form_draft`.
  - Banner notices for draft restore exist, but `bundle.draft` is **never hydrated** into the 90 state hooks.

### Server Actions

- `apps/app/src/app/(shell)/items/actions.ts`:
  - `getMastersAction`: Loads `items`, `units`, `godowns`, `groups`, `viewPreference`, and `draft`.
  - `saveItemAction`: Takes `ItemInput` and calls `masters.createItem` or `masters.updateItem`.
  - `suggestHsnAction`: Calls `suggestHsnAndTax(scope, title, description)`.
  - `validateHsnCodeAction`: Calls `validateHsnCode(code)`.
  - `saveDraftAction` / `loadDraftAction` / `clearDraftAction`: Persists/retrieves JSON draft string in table `item_form_draft`.
  - `saveViewPreferenceAction`: Stores mode (`standard` vs `advanced`) and active views array in `item_view_preference`.

### Service Layer (`@indisoftpro/services/stock`)

- `masters.ts`: Implements `StockMasters`. Creates, reads, updates, and deletes `stock_item`, `unit`, `godown`, `stock_group`, drafts, and view preferences.
- `postings.ts`: Perpetual inventory accounting engine. On item creation with `openingQuantity > 0`, invokes `postOpeningStock()`, which inserts a record into `stock_movement` and posts an atomic journal entry (`createAndPostVoucher`) crediting `openingAccountId` ("Stock opening") and debiting `stockAccountId` ("Stock-in-hand").
- `valuation.ts`: Computes weighted-average cost (AVCO) per item and godown across `stock_movement` rows.
- `hsn-suggestions.ts`: Hybrid candidate retrieval from `hsn_sac_master` using pg_trgm similarity and trade synonyms, followed by optional LLM re-ranking using `AiProviderRouter`.

---

## 4. Field Traceability Matrix

Every state variable in `item-form-client.tsx` and child tab components was mapped from UI input to database persistence:

| Field Name / React State     | UI Location                  | In Save Payload?  | Action / Zod Validation             | Service Function                        | DB Table & Column                   | Read-Mapper (`mapItem`)       | Edit Prefill (`useState`)             | In Draft? | Gap Status & Work Item                                                                                             |
| ---------------------------- | ---------------------------- | ----------------- | ----------------------------------- | --------------------------------------- | ----------------------------------- | ----------------------------- | ------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------ |
| `name`                       | Item Title (inline)          | Yes               | None (manual `if (!name)`)          | `createItem`/`updateItem`               | `stock_item.name`                   | Yes (`name`)                  | Yes (`item?.name`)                    | Yes       | OK. Needs Zod schema + uniqueness check.                                                                           |
| `alias`                      | Details / SKU                | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.alias`                  | Yes (`alias`)                 | Yes (`item?.alias`)                   | Yes       | Muddled as SKU. Define Alias vs SKU.                                                                               |
| `description`                | Rich Editor                  | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.description`            | Yes (`description`)           | Yes (`item?.description`)             | Yes       | OK. Rich HTML must be sanitized & plain-text stripped for AI.                                                      |
| `media`                      | MediaUploader                | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.media` (text[])         | Yes (`media`)                 | Yes (`item?.media`)                   | No        | G-01: Not in draft. Verify URL persistence.                                                                        |
| `status`                     | Right Rail                   | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.status`                 | Yes (`status`)                | Yes (`item?.status`)                  | Yes       | Map to real domain statuses (active/draft/archived).                                                               |
| `itemType`                   | Right Rail                   | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.item_type`              | Yes (`itemType`)              | Yes (`item?.itemType`)                | Yes       | OK. Needs UI segmented control on top bar.                                                                         |
| `stockGroupId`               | Right Rail / Category        | Yes               | None (silent fallback `groups[0]`)  | `createItem`/`updateItem`               | `stock_item.stock_group_id`         | Yes (`stockGroupId`)          | Fallback `bundle.groups[0]?.id`       | Yes       | G-02: Silent fallback to first group. No company default check.                                                    |
| `stockCategoryId`            | Not in UI (aliased to group) | **NO**            | None                                | Not passed to SQL                       | `stock_item.stock_category_id`      | **NO** (omitted in `mapItem`) | **NO**                                | No        | G-03: `stock_category` master exists in DB schema but omitted in UI, actions, and `masters.ts`.                    |
| `unitId`                     | UnitsTab                     | Yes               | None (silent fallback `units[0]`)   | `createItem`/`updateItem`               | `stock_item.unit_id`                | Yes (`unitId`)                | Fallback `bundle.units[0]?.id`        | Yes       | G-04: Silent fallback to first unit.                                                                               |
| `hasAltUnit`                 | UnitsTab toggle              | Derived           | None                                | Not a DB col                            | Derived                             | Derived (`Boolean(altUnit)`)  | Yes                                   | No        | OK. Needs master-backed unit selection.                                                                            |
| `altUnit`                    | UnitsTab                     | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.alt_unit`               | Yes (`altUnit`)               | Hardcoded `"Piece"`                   | No        | G-05: Free text `"Piece"` instead of real Unit master.                                                             |
| `altConversion`              | UnitsTab                     | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.alt_conversion`         | Yes (`altConversion`)         | Hardcoded `"12"`                      | No        | G-06: Decimal safety, zero-check missing.                                                                          |
| `defaultSalesUnit`           | UnitsTab / SalesTab          | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.default_sales_unit`     | Yes (`defaultSalesUnit`)      | Yes (`item?.defaultSalesUnit`)        | No        | G-07: Not in draft.                                                                                                |
| `defaultPurchaseUnit`        | UnitsTab / Purchasing        | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.default_purchase_unit`  | Yes (`defaultPurchaseUnit`)   | Yes (`item?.defaultPurchaseUnit`)     | No        | G-08: Not in draft.                                                                                                |
| `sellingPrice`               | BasicTab / Pricing           | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.standard_selling_price` | Yes (`sellingPrice`)          | Yes (`item?.sellingPrice`)            | Yes       | OK. Add decimal format validation.                                                                                 |
| `buyingPrice`                | BasicTab / Pricing           | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.standard_cost`          | Yes (`buyingPrice`)           | Yes (`item?.buyingPrice`)             | Yes       | OK.                                                                                                                |
| `mrp`                        | BasicTab                     | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.mrp`                    | Yes (`mrp`)                   | Yes (`item?.mrp`)                     | No        | G-09: Missing from draft.                                                                                          |
| `chargeTax`                  | BasicTab toggle              | **NO**            | None                                | Omitted                                 | None (Shopify-ism)                  | **NO**                        | Hardcoded `true`                      | No        | G-10: State never saved; conflicts with taxability.                                                                |
| `taxInclusive`               | BasicTab / TaxTab            | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.tax_inclusive`          | Yes (`taxInclusive`)          | Yes (`item?.taxInclusive`)            | No        | G-11: Missing from draft.                                                                                          |
| `gstRate`                    | BasicTab / TaxTab            | Yes               | None (defaults `"18"`)              | `createItem`/`updateItem`               | `stock_item.gst_rate`               | Yes (`gstRate`)               | Hardcoded `"18"`                      | Yes       | G-12: Dangerous default 18% GST. Unknown items must show "Review needed".                                          |
| `cessRate`                   | TaxTab                       | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.cess_rate`              | Yes (`cessRate`)              | Hardcoded `"0"`                       | No        | G-13: Missing from draft.                                                                                          |
| `hsnSac`                     | BasicTab / HsnTab            | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.hsn_sac`                | Yes (`hsnSac`)                | Yes (`item?.hsnSac`)                  | Yes       | OK. Needs digit length validation by turnover.                                                                     |
| `taxability`                 | Not in UI (3 booleans)       | Derived           | None                                | Not stored as enum                      | None (columns `is_exempt`, etc.)    | Derived                       | Derived                               | No        | G-14: Contradictory booleans (`isNonGst`, `isNilRated`, `isExempt`). Unify to single Taxability enum.              |
| `isNonGst`                   | TaxTab                       | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.is_non_gst`             | Yes (`isNonGst`)              | Yes (`item?.isNonGst`)                | No        | G-15: Not in draft.                                                                                                |
| `isNilRated`                 | TaxTab                       | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.is_nil_rated`           | Yes (`isNilRated`)            | Yes (`item?.isNilRated`)              | No        | G-16: Not in draft.                                                                                                |
| `isExempt`                   | TaxTab                       | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.is_exempt`              | Yes (`isExempt`)              | Yes (`item?.isExempt`)                | No        | G-17: Not in draft.                                                                                                |
| `reverseCharge`              | TaxTab                       | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.reverse_charge`         | Yes (`reverseCharge`)         | Yes (`item?.reverseCharge`)           | No        | G-18: Not in draft.                                                                                                |
| `itcEligibility`             | TaxTab                       | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.itc_eligibility`        | Yes (`itcEligibility`)        | Hardcoded `"eligible"`                | No        | G-19: Not in draft.                                                                                                |
| `trackInventory`             | BasicTab / Inventory         | **NO**            | None                                | Ignored (uses `itemType !== 'service'`) | `stock_config.inventory_enabled`    | **NO**                        | Hardcoded `itemType !== 'service'`    | No        | G-20: Non-stock items default to tracked. Never saved on item.                                                     |
| `godownId`                   | InventoryTab                 | Yes               | None (silent fallback `godowns[0]`) | `postOpeningStock`                      | `stock_opening.godown_id`           | **NO** (not on item)          | Fallback `bundle.godowns[0]?.id`      | No        | G-21: Not reloaded on edit. Silent wrong godown default.                                                           |
| `openingQuantity`            | BasicTab & InventoryTab      | Yes               | None                                | `postOpeningStock`                      | `stock_item.opening_quantity`       | Yes (`openingQuantity`)       | Hardcoded `"0"`                       | No        | G-22: Duplicated in BasicTab and InventoryTab. Not in draft.                                                       |
| `openingRate`                | BasicTab & InventoryTab      | Yes               | None                                | `postOpeningStock`                      | `stock_item.opening_rate`           | Yes (`openingRate`)           | Hardcoded `"0.00"`                    | No        | G-23: Duplicated in BasicTab and InventoryTab.                                                                     |
| `openingDate`                | InventoryTab                 | Yes               | None                                | `postOpeningStock`                      | `stock_movement.occurred_on`        | **NO**                        | Hardcoded `"2026-04-01"`              | No        | G-24: Hardcoded date; cast `as unknown as undefined`. Must come from `company.books_begin_date`.                   |
| `reorderLevel`               | InventoryTab                 | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.reorder_level`          | Yes (`reorderLevel`)          | Yes (`item?.reorderLevel`)            | No        | G-25: Not in draft.                                                                                                |
| `reorderQuantity`            | StockControlTab              | **NO**            | None                                | Omitted                                 | `stock_item.minimum_order_qty`?     | **NO**                        | Empty string                          | No        | G-26: Present in state, completely omitted from payload.                                                           |
| `safetyStock`                | StockControlTab              | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Empty string                          | No        | G-27: Unpersisted.                                                                                                 |
| `minSalesQty`                | SalesTab                     | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.min_sales_qty`          | Yes (`minSalesQty`)           | Yes (`item?.minSalesQty`)             | No        | G-28: Not in draft.                                                                                                |
| `maxSalesQty`                | SalesTab                     | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.max_sales_qty`          | Yes (`maxSalesQty`)           | Yes (`item?.maxSalesQty`)             | No        | G-29: Not in draft. Min <= Max not validated.                                                                      |
| `minOrderQty`                | PurchasingTab                | **NO**            | None                                | Omitted                                 | `stock_item.minimum_order_qty`      | **NO**                        | Hardcoded `"1"` (no-op handler)       | No        | G-30: Hardcoded `"1"`; handler is empty `() => {}`. Column exists in DB!                                           |
| `leadTimeDays`               | PurchasingTab                | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.lead_time_days`         | Yes (`leadTimeDays`)          | Yes (`item?.leadTimeDays`)            | No        | G-31: Not in draft.                                                                                                |
| `allowNegativeStock`         | InventoryTab                 | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.allow_negative_stock`   | Yes (`allowNegativeStock`)    | Hardcoded `false`                     | No        | G-32: Duplicated with `sellOutOfStock`.                                                                            |
| `sellOutOfStock`             | BasicTab & InventoryTab      | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.sell_out_of_stock`      | Yes (`sellOutOfStock`)        | Hardcoded `false`                     | No        | G-33: Same state sent twice.                                                                                       |
| `salesDescription`           | SalesTab                     | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.sales_description`      | Yes (`salesDescription`)      | Yes (`item?.salesDescription`)        | No        | G-34: Not in draft.                                                                                                |
| `purchaseDescription`        | PurchasingTab                | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.purchase_description`   | Yes (`purchaseDescription`)   | Yes (`item?.purchaseDescription`)     | No        | G-35: Not in draft.                                                                                                |
| `vendor` / `preferredVendor` | Right Rail / Purchasing      | Yes (as string)   | None                                | `createItem`/`updateItem`               | `stock_item.vendor` (text)          | Yes (`vendor`)                | Hardcoded string list                 | No        | G-36: Stored as display name string with `"None"` sentinel. Real vendor master (`party`/`account`) not referenced. |
| `supplierPartNumber`         | PurchasingTab                | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Empty string                          | No        | G-37: Unpersisted.                                                                                                 |
| `incomeLedger`               | AccountingTab                | **NO**            | None                                | Omitted                                 | `stock_item.income_account_id`      | **NO**                        | Hardcoded `"Sales Accounts"`          | No        | G-38: Free text input; DB column `income_account_id` exists but never written.                                     |
| `expenseLedger`              | AccountingTab                | **NO**            | None                                | Omitted                                 | `stock_item.expense_account_id`     | **NO**                        | Hardcoded `"Cost of Goods Sold"`      | No        | G-39: Free text input; DB column `expense_account_id` exists but never written.                                    |
| `inventoryLedger`            | AccountingTab                | **NO**            | None                                | Omitted                                 | `stock_item.asset_account_id`       | **NO**                        | Hardcoded `"Stock-in-Hand"`           | No        | G-40: Free text input; DB column `asset_account_id` exists but never written.                                      |
| `valuationMethod`            | AccountingTab                | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.valuation_method`       | Yes (`valuationMethod`)       | Hardcoded `"fifo"`                    | No        | G-41: UI shows FIFO/Standard; engine only implements Weighted Average.                                             |
| `standardCost`               | AccountingTab                | **NO**            | None                                | Omitted                                 | `stock_item.standard_cost`          | **NO** (buyingPrice used)     | Empty string                          | No        | G-42: State exists in AccountingTab, never passed in payload.                                                      |
| `hasBatchTracking`           | StockControlTab              | **NO**            | None                                | Omitted                                 | `stock_item.is_batch_wise`          | **NO**                        | Hardcoded `false`                     | No        | G-43: Unpersisted. Column exists in DB.                                                                            |
| `hasSerialTracking`          | StockControlTab              | **NO**            | None                                | Omitted                                 | `stock_item.is_serial_wise`         | **NO**                        | Hardcoded `false`                     | No        | G-44: Unpersisted. Column exists in DB.                                                                            |
| `trackExpiry`                | StockControlTab              | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Hardcoded `false`                     | No        | G-45: Unpersisted.                                                                                                 |
| `shelfLifeDays`              | StockControlTab              | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Hardcoded `"365"`                     | No        | G-46: Fake default 365 days; unpersisted.                                                                          |
| `variants`                   | VariantsTab                  | **NO**            | None                                | Omitted                                 | `item_variant` table                | **NO**                        | `[]`                                  | No        | G-47: Table `item_variant` exists; UI generates rows, but action & service omit it.                                |
| `isBomActive`                | ManufacturingTab             | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Hardcoded `false`                     | No        | G-48: Unpersisted.                                                                                                 |
| `productionUnit`             | ManufacturingTab             | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Hardcoded `"1 Unit"`                  | No        | G-49: Fake default; unpersisted.                                                                                   |
| `byProducts`                 | ManufacturingTab             | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Empty string                          | No        | G-50: Unpersisted.                                                                                                 |
| `bomComponents`              | ManufacturingTab             | **NO**            | None                                | Omitted                                 | `item_bom_line` table               | **NO**                        | `[]`                                  | No        | G-51: Table `item_bom_line` exists; service omits writes and reads.                                                |
| `eInvoiceApplicable`         | ComplianceTab                | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Hardcoded `true`                      | No        | G-52: E-invoice is company turnover rule, not item level. Semantics muddled.                                       |
| `eWayBillThresholdOverride`  | ComplianceTab                | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Empty string                          | No        | G-53: Unpersisted.                                                                                                 |
| `countryOfOrigin`            | ComplianceTab                | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.country_of_origin`      | Yes (`countryOfOrigin`)       | Hardcoded `"IN"`                      | No        | G-54: Not in draft.                                                                                                |
| `customsTariffDuty`          | ComplianceTab                | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Empty string                          | No        | G-55: Unpersisted.                                                                                                 |
| `mrpBasedTax`                | ComplianceTab                | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Hardcoded `false`                     | No        | G-56: Section 4A valuation unpersisted.                                                                            |
| `abatementRate`              | ComplianceTab                | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Hardcoded `"0"`                       | No        | G-57: Unpersisted.                                                                                                 |
| `barcode`                    | BasicTab & Identifiers       | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.barcode`                | Yes (`barcode`)               | Yes (`item?.barcode`)                 | No        | G-58: Duplicated in BasicTab and IdentifiersTab.                                                                   |
| `eanUpc`                     | IdentifiersTab               | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Empty string                          | No        | G-59: Unpersisted.                                                                                                 |
| `mpn`                        | IdentifiersTab               | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.mpn`                    | Yes (`mpn`)                   | Yes (`item?.mpn`)                     | No        | G-60: Not in draft.                                                                                                |
| `brand`                      | IdentifiersTab               | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.brand`                  | Yes (`brand`)                 | Yes (`item?.brand`)                   | No        | G-61: Not in draft.                                                                                                |
| `asin`                       | IdentifiersTab               | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Empty string                          | No        | G-62: Unpersisted.                                                                                                 |
| `attachments`                | AttachmentsTab               | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | `[]`                                  | No        | G-63: UI allows file select, but nowhere to persist URLs.                                                          |
| `customFields`               | CustomFieldsTab              | Yes (JSON string) | None                                | `createItem`/`updateItem`               | `stock_item.custom_fields` (text)   | Yes (`customFields`)          | Not parsed back to array              | No        | G-64: Stored as JSON string; edit prefill fails to parse back to `CustomFieldRow[]`.                               |
| `notes`                      | NotesTab                     | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.notes`                  | Yes (`notes`)                 | Yes (`item?.notes`)                   | No        | G-65: Not in draft.                                                                                                |
| `tags`                       | Right Rail                   | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.tags` (text[])          | Yes (`tags`)                  | Hardcoded `["GST Ready", "Standard"]` | No        | G-66: Fake default tags shown as real.                                                                             |
| `invoiceTemplate`            | Right Rail                   | Yes               | None                                | `createItem`/`updateItem`               | `stock_item.invoice_template`       | Yes (`invoiceTemplate`)       | Hardcoded `"Standard Tax Invoice"`    | No        | G-67: Hardcoded e-commerce template.                                                                               |
| `collections`                | Right Rail                   | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Hardcoded `["Primary Item Group"]`    | No        | G-68: E-commerce decoration without backend semantics.                                                             |
| `fieldProvenance`            | Form state                   | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Lost on reload                        | No        | G-69: Only tracked inside apply/undo; typing never marks "user". Lost on save.                                     |
| `matchedCandidate`           | Form state                   | **NO**            | None                                | Omitted                                 | None                                | **NO**                        | Lost on edit                          | No        | G-70: HSN snapshot lost on save/edit.                                                                              |

---

## 5. Domain-Model Findings

1. **Stock Group vs. Stock Category:**
   - **Schema Status:** Table `stock_category` already exists in `packages/db/src/schema/inventory.ts` (`id`, `company_id`, `name`, `parent_name`, `alias`, `tallyGuid`, `importJobId`).
   - Table `stock_item` already has columns `stock_category_id: uuid` (FK to `stock_category.id`) and `stock_category_name: text`!
   - **Gap:** In `StockMasters` (`masters.ts`), methods `listStockCategories`, `createStockCategory`, and `deleteStockCategory` were never implemented. The SQL in `createItem` and `updateItem` completely omitted `stock_category_id` and `stock_category_name`. The UI treated "Category" as an alias for `stockGroup.name`.
   - **Solution:** Add `listStockCategories`, `createStockCategory` to `StockMasters`, wire `stockCategoryId` into `ItemInput` and SQL queries, and make Stock Group and Stock Category independent fields on the Overview tab.

2. **Sales / Purchasing Person and Employees:**
   - **Schema Status:** Table `salesperson` exists in `packages/db/src/schema/party.ts` (`id`, `company_id`, `name`, `code`, `email`, `phone`, `target`, `isActive`).
   - Table `user` / `membership` exists for company members.
   - **Gap:** `stock_item` does not currently store a `salesperson_id` foreign key.
   - **Solution:** Add additive nullable column `salesperson_id: uuid` to `stock_item` referencing `salesperson.id` (or company membership).

3. **Vendors & Preferred Supplier:**
   - **Schema Status:** There is a unified `party` table in `packages/db/src/schema/party.ts` with `role: "customer" | "supplier" | "both" | "other"`. In addition, `account` table in `kernel.ts` tracks creditors with `party_type = 'creditor'`.
   - `stock_item` currently only has `vendor: text` (storing a freeform text string).
   - **Solution:** Add additive nullable column `preferred_supplier_id: uuid` to `stock_item` referencing `party.id` (or `account.id`) and `supplier_part_number: text`. In addition, create an additive join table `item_supplier` (`company_id`, `stock_item_id`, `supplier_party_id`, `supplier_part_number`, `lead_time_days`, `purchase_cost`, `is_preferred`) for multi-supplier tracking.

4. **Inventory Valuation & Costing:**
   - **Engine Status:** `packages/services/src/stock/valuation.ts` and `postings.ts` exclusively implement **Weighted-Average Cost (AVCO)**. Every inbound and outbound movement updates running weighted-average levels per godown.
   - **Gap:** UI exposed FIFO, Standard Cost, etc., none of which the posting engine computes.
   - **Solution:** The primary statutory valuation method is Weighted Average (AS-2 / Ind AS 2 compliant). Only expose valuation options supported by the engine, with standard cost available for pricing/benchmark purposes.

5. **Opening Stock & Books Beginning Date:**
   - **Engine Status:** `postOpeningStock()` in `postings.ts` records an inbound movement (`kind: 'opening'`) and posts a journal voucher (Dr Stock-in-hand / Cr Stock opening).
   - **Date Source:** `company.books_begin_date` (`booksBeginDate` in `company` table).
   - **Gap:** UI hardcoded `"2026-04-01"` and cast it as `undefined`.
   - **Solution:** Default opening date to `company.booksBeginDate`. Validate that opening date is within the financial year and >= `booksBeginDate`.

6. **GST Rates & HSN/SAC Master:**
   - **Schema Status:** Table `hsn_sac_master` in `packages/db/src/schema/tax.ts` contains official HSN/SAC records with `code`, `description`, `unit`, `is_service`, `cgst_rate`, `sgst_rate`, `igst_rate`, `cess_rate`, `effective_from`, `effective_to`, `notification_ref`.
   - `tax_rate` and `gst_rate_schedule` tables provide rate schedules.
   - **Current Seed Size:** Currently 31 curated official HSN/SAC items in `OFFICIAL_HSN_SAC_SEED`.
   - **Rules:** Universal default 18% is prohibited. Unknown HSN must trigger a visible "Review needed" state with manual acknowledgment.

7. **Unit Master:**
   - **Schema Status:** Table `unit` in `inventory.ts` contains `symbol` (statutory UQC like Nos, Kg, Pcs), `decimalPlaces`, `isSimple`, `baseUnit`, `additionalUnit`, and `conversion`.
   - **Gap:** Alternate unit was captured as free text `"Piece"` with hardcoded conversion `"12"`.
   - **Solution:** Select alternate unit from the real unit master; calculate conversion using `Decimal` math.

8. **Variants & Bill of Materials (BOM):**
   - **Schema Status:** Tables `item_variant` and `item_bom_line` already exist in `packages/db/src/schema/inventory.ts`!
   - `item_variant`: `id`, `company_id`, `stock_item_id`, `title`, `option_values` (JSON), `sku`, `barcode`, `selling_price`, `buying_price`, `opening_quantity`, `is_active`.
   - `item_bom_line`: `id`, `company_id`, `parent_item_id`, `component_item_id`, `quantity`, `scrap_percent`, `unit_name`, `notes`.
   - **Gap:** `StockMasters` never had create/update/read methods for variants or BOM lines.
   - **Solution:** Add variant and BOM child row persistence in `StockMasters` within the same transaction.

---

## 6. NVIDIA Integration Findings

1. **Client Implementation:**
   - Lives in `packages/ai/src/adapters/openai-compatible.ts` via `OpenAiCompatibleAdapter`.
   - Configured in `packages/ai/src/models-config.ts` under `AI_PROVIDERS_CONFIG.nvidia`.
   - Endpoints:
     - Base URL: `https://integrate.api.nvidia.com/v1`
     - Model List: `https://integrate.api.nvidia.com/v1/models`
     - Chat Completions: `https://integrate.api.nvidia.com/v1/chat/completions`

2. **Environment Variables:**
   - `NVIDIA_API_KEY`: Checked and verified present in `.env`.
   - `GEMINI_API_KEY`: Checked and verified present in `.env`.

3. **Configured Candidate Models:**
   - Strong: `nvidia/nemotron-3-ultra-550b-a55b`, `meta/llama-3.3-70b-instruct`, `meta/llama-3.1-70b-instruct`, `qwen/qwen2.5-72b-instruct`, `google/gemma-4-31b-it`.
   - Fast: `openai/gpt-oss-20b`, `meta/llama-3.1-8b-instruct`, `google/gemma-4-31b-it`.
   - Vision: `meta/llama-3.2-90b-vision-instruct`, `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`.

4. **Reachability & Diagnostic Discovery:**
   - Testing NVIDIA NIM from Node.js on Windows initially threw:
     `Error: unable to verify the first certificate (code: UNABLE_TO_VERIFY_LEAF_SIGNATURE)`
     because local Windows SSL security interception/proxies require the system certificate store.
   - Running Node.js with `--use-system-ca` (or setting `NODE_OPTIONS="--use-system-ca"`) resolves the leaf certificate cleanly.
   - Upon using `--use-system-ca`, `https://integrate.api.nvidia.com/v1/models` returned HTTP `200 OK`, and a test prompt completed successfully using model `nvidia/nemotron-3-ultra-550b-a55b`.
   - `AiProviderRouter` features circuit-breaker logic: after 3 consecutive failures or HTTP 429, it gracefully trips the breaker and falls back to local fallback.

5. **Current Behaviour of `suggestHsnAction`:**
   - Strips nothing (HTML description is passed as-is).
   - Searches `stock_item` history and `hsn_sac_master` using pg_trgm.
   - Calls `reRankCandidates()` via `AiProviderRouter` with a 4s timeout.
   - If AI fails or times out, it falls back cleanly to lexical ranking.
   - **Flaw:** Fabricates `effectiveFrom: "2026-04-01"` and `score: 1.0` in the client when applied, overwriting fields without checking provenance.

---

## 7. Security & Tenancy Findings

1. **Multi-Tenant Scoping:**
   - Every table in `packages/db` has a `company_id: uuid` column with a foreign key to `company.id` (`onDelete: "cascade"`).
   - In `withTenantTx`, queries run under `SET LOCAL app.company_id = ...` and `SET LOCAL app.user_id = ...`.
   - Cross-tenant denial tests in `packages/db/src/__tests__/tenancy.test.ts` pass with 50 parallel transactions across 3 companies repeated 20 times.
2. **Server Action Authorization:**
   - `readGate()` verifies valid session and active company membership.
   - `writeGate()` prevents users with `role: "viewer"` from modifying or creating masters.
   - Master quick-create actions must strictly reuse `writeGate()` to prevent unauthorized writes.
3. **Secrets Handling:**
   - No API keys or secrets are committed or passed to the client. Server actions execute exclusively server-side.

---

## 8. Root Cause Analysis of Identified Defects (A1–F3)

- **A1 (Mode never rendered):** `const [mode] = useState(...)` in `item-form-client.tsx` is never passed to `<RightRail>`, defaulting `RightRail` to `"standard"`. Consequently, advanced steps are unreachable.
- **A2 (Ctrl+K hijacked):** `keydown` listener in `item-form-client.tsx` captures `e.key === 'k'` and opens `CategoryPickerPopover`, overriding global search.
- **B1 (Missing persistence):** 28 visible fields held in `useState` are omitted from `saveItemAction` payload and `ItemInput`.
- **B2 (`allowNegativeStock` duplicated):** Payload sends both `allowNegativeStock: sellOutOfStock` and `sellOutOfStock: sellOutOfStock`.
- **B3 (Edit prefill incomplete):** 20+ `useState` calls ignore `item` properties and use hardcoded defaults (`godownId = bundle.godowns[0]?.id`, `openingDate = "2026-04-01"`, ledgers = literal strings).
- **B4 (Vendor unpersisted):** Stored as text string with `"None"` sentinel; `preferredVendor` state is never saved.
- **B5 (Category aliased to Group):** Stock Category master exists in database schema but was bypassed in UI and service code.
- **B6 (SKU muddle):** `alias` is wired as SKU in BasicTab.
- **B7 (Duplicate opening stock):** Opening stock inputs appear in both BasicTab and InventoryTab with different handlers.
- **C1 (Autosave partial):** Draft writes only 11 fields; ignores other 30+ fields.
- **C2 (Draft restore broken):** Draft payload parses timestamp for a toast banner but never hydrates React state.
- **D1 (Universal 18% default):** `gstRate` defaults to `"18"` in state and payload (`gstRate || "18"`).
- **D2 (Fabricated dates):** `handleApplySuggestion` fabricates `effectiveFrom: "2026-04-01"` and `score: 1.0`.
- **D3 (Taxability booleans):** Three independent booleans can contradict each other and rate.
- **D4 (AI overwrites user edits):** Applying suggestions overwrites fields without checking if user entered them.
- **E1 (No submit idempotency):** Multiple Ctrl+S triggers parallel requests.
- **E2 (Save & add another stale):** Clears only 5 fields; leaves provenance, candidate, godown, unit stale.
- **E3 (Validation checks only name):** No format, range, or conversion validation.
- **E4 (Silent fallback to first master):** If `stockGroupId` or `unitId` is unset, code defaults to `bundle.groups[0]`.
- **E7 (Hardcoded viewport constant):** `xl:h-[calc(100dvh-6rem)]` forces clipping or awkward scroll.
- **F1 (Empty dropdowns in screenshots):** The company in the database (`indisoftpro`) was created without running master seeding, so `unit`, `godown`, `stock_group` had 0 rows.
- **F2 (Sidebar "Loading compa... / No company"):** In dev mode without active login session, server rendered using `devCompanies[0]`, but client `/api/memberships` returned `{ memberships: [] }`.
- **F3 (Next.js "1 Issue" badge):** Caused by duplicate key or hydration mismatch on hardcoded chips.

---

## 9. Prioritised Gap List & Implementation Plan

### Prioritised Work Items

1. **P1 — Contracts & Database Foundation (Phase 1):**
   - Create unified Field Registry (`field-registry.ts`) as single source of truth.
   - Build shared Zod validation schema (`itemSchema`) for client and server.
   - Add additive migrations: `preferred_supplier_id`, `supplier_part_number`, `taxability`, `salesperson_id` on `stock_item`, plus `item_supplier` join table.
   - Wire `stock_category`, `item_variant`, `item_bom_line`, and ledger accounts into `StockMasters` in `masters.ts`.
   - Update `seedCompanyMasters` and create company bootstrap migration ensuring default stock group ("Primary"), default godown ("Main Location"), and standard units are always seeded.
2. **P2 — Master & Reference Data Services (Phase 2):**
   - Implement searchable server endpoints for stock categories, suppliers/parties, ledgers by group, salespersons.
   - Build Quick-Create actions for Stock Group, Stock Category, Unit, Godown, and Supplier with permission enforcement.
   - Implement HSN/SAC effective-dated classification lookup with turnover-based digit rule validation.
3. **P3 — State Engine & Form Store (Phase 3):**
   - Replace 90 `useState` hooks with a single unified reducer store.
   - Implement field-level provenance (`user`, `default`, `ai_suggested`, `verified_reference`).
   - Implement full draft serialization and true state restoration.
   - Implement dirty tracking via snapshot diffing and navigation loss prevention guard.
4. **P4 — AI Pipeline & Reconciler (Phase 4):**
   - Retrieval-first HSN search with strict candidate validation.
   - Monotonic request IDs and AbortController for debounce and superseding.
   - AI and reference data never overwrite `user` provenance fields.
5. **P5 — UI Shell & Overview Tab (Phase 5):**
   - Single-page responsive grid layout (desktop >= 1280px) fitting on 1366x768 without page scroll.
   - Sticky top bar with item-type segmented control, live saved status, and actions.
   - Overview Tab containing Item, Units, Opening Stock (progressive), and GST cards.
   - Collapsible Assistant Panel with AI recommendations, real validation errors, and completion meter.
6. **P6 — Remaining Tabs & Clean-up (Phase 6):**
   - Sales, Purchasing, Accounting, Inventory, Tax & HSN, Variants & BOM, Compliance, Additional tabs.
   - Delete old tab components, old right rail, and remove `Ctrl+K` hijack.
7. **P7 — Polish & Verification (Phases 7 & 8):**
   - Responsive and zoom verification across 8 viewports.
   - Accessibility (WCAG 2.2 AA) checks.
   - Full persistence round-trip test and E2E scenarios.

---

## 10. Initial Decision Log

| ID          | Topic                       | Evidence                                                                                                            | Decision                                                                                                            | Rationale                                                                                                                      |
| ----------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| **DEC-001** | Valuation Method            | `valuation.ts` and `postings.ts` exclusively compute weighted-average cost. AS-2 prohibits LIFO.                    | Support Weighted Average (AVCO) as primary active method. Expose standard cost as pricing benchmark.                | Never pretend the engine does FIFO or standard-cost ledger posting when it strictly posts weighted-average perpetual journals. |
| **DEC-002** | Stock Category Architecture | `stock_category` table and `stock_item.stock_category_id` already exist in schema.                                  | Elevate Stock Category to a first-class master independent of Stock Group.                                          | Fully separates classification dimensions (Group = accounting classification, Category = product taxonomy).                    |
| **DEC-003** | Supplier Modeling           | `party` table exists with `role: 'supplier' \| 'both'`. `account` table tracks creditors.                           | Reference suppliers by UUID pointing to `party.id` (`preferred_supplier_id`) + additive `item_supplier` join table. | Replaces fragile text strings with foreign-key referential integrity.                                                          |
| **DEC-004** | Node TLS on Windows         | Node 25 built-in fetch fails with `UNABLE_TO_VERIFY_LEAF_SIGNATURE` on Windows unless `--use-system-ca` is passed.  | Use `NODE_OPTIONS="--use-system-ca"` in scripts and server runtime.                                                 | Allows NVIDIA NIM and external HTTPS calls to use Windows root certificate store reliably.                                     |
| **DEC-005** | Form State Architecture     | 1,444-line `item-form-client.tsx` with 90 `useState` hooks causes uncontrolled re-renders and unsynchronized state. | Refactor into single typed reducer store driven by Field Registry with selector subscriptions.                      | Prevents whole-form re-rendering on keystrokes and ensures 100% draft and persistence round-trip fidelity.                     |

---

**Exit Gate 0 Verdict:** COMPLETE. Baseline recorded, code audited, field traceability matrix completed, root causes isolated, and implementation plan established.
