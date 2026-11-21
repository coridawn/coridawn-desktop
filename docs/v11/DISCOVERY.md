# Indisoftpro v11 — Accountant Review Discovery Map

Branch: `v11-accountant-review` (branched off `main` @ `46eeaadc`).

## (a) Multi-Godown Enablement

- **Current state**: No explicit `multi_godown_enabled` boolean column exists on `company` yet (`packages/db/src/schema/company.ts`); multi-godown behavior is inferred when `COUNT(godown) > 1` for a company.
- **v11 plan**: Add `multi_godown_enabled boolean NOT NULL DEFAULT false` on `company` (backfilled to `true` for any company that already has > 1 godown, and auto-enabled when a second godown is created). Expose in Company Settings & resolve consistently server-side: multi-godown mode = `company.multi_godown_enabled || godowns.length > 1`.

## (b) Godown Tables, Columns & Every Resolution / Fallback Site

- **Schema**:
  - `packages/db/src/schema/inventory.ts`: `godown` table (`id`, `company_id`, `name`, `parent_name`); `stock_opening.godown_id` (nullable FK); `stock_movement.godown_id` (nullable FK).
  - `packages/db/src/schema/procurement.ts`: `purchase_order.delivery_godown_id`; `purchase_order_line.godown_id`; `goods_receipt_note.godown_id`; `grn_line.godown_id`.
  - `packages/db/src/schema/kernel.ts`: `voucher_stock_line.godown_id`, `voucher_stock_line.godown_name`.
- **Silent fallback sites found (all must be eliminated in multi-godown mode)**:
  1. `apps/app/src/modules/procurement/purchase-order-editor.tsx:161,183` — defaults `deliveryGodownId` and line `godownId` to `masters.godowns[0]?.id`.
  2. `apps/app/src/modules/procurement/grn-editor.tsx:185,240,244,552` — defaults `godownId` to `masters.godowns[0]?.id` and uses single header `godownId` for all lines (no per-line Godown column).
  3. `apps/app/src/modules/transactions/entry-flow-form.tsx:439-440,458,1251` — `defaultGodown = godowns.find(/main/i) ?? godowns[0]` silently overrides line godowns on purchase bills/vouchers.
  4. `apps/app/src/modules/transactions/components/entry-flow/v3/inspector/DocumentTab.tsx:361` — `selectedGodownId || godowns[0]?.id`.
  5. `apps/app/src/components/vouchers/inventory-lines-table.tsx:44` — `firstGodown = godowns[0]`.
  6. `apps/app/src/modules/stock/item-chooser-dialog.tsx:75` — `useState(godowns[0]?.id ?? "")`.
  7. `packages/services/src/procurement/index.ts:1524` — `createGrn` falls back to `input.godownId || null` without enforcing per-line godown in multi-godown companies.
  8. `packages/services/src/transactions/index.ts:1283-1308` — outbound stock fallback picks godown by balance if `godownId` omitted.
  9. `apps/app/src/app/(shell)/vouchers/actions.ts:627-690` — `quickCreateItemAction` inserts `stock_item.opening_quantity` directly WITHOUT inserting `stock_opening` or `stock_movement (kind='opening')` rows, causing the S3→S4 opening-stock data loss!

## (c) Procurement, Stock Movement & Voucher Posting Modules

- `packages/db/src/schema/procurement.ts` — `purchase_order`, `purchase_order_line`, `goods_receipt_note`, `grn_line`, `purchase_bill_match`.
- `packages/services/src/procurement/index.ts` & `types.ts` — PO CRUD, approval, GRN creation/cancellation, 3-way match, billable sources.
- `packages/services/src/stock/masters.ts` & `valuation.ts` — Stock item CRUD, godown CRUD, opening stock, weighted-average valuation, movement history, reconciliation.
- `packages/services/src/transactions/index.ts`, `flows.ts`, `document-viewmodel.ts` — Voucher entry posting, bill allocations, stock lines, print viewmodel.
- `packages/kernel/src/index.ts` — Core double-entry & stock-line posting kernel.

## (d) Party / Ledger / Account-Group Model (v9/v10)

- `packages/db/src/schema/kernel.ts`: `account_group.is_party_group`, `account.is_party`, `account.party_type` (`debtor` | `creditor`), `account.is_system`, `account.gst_constitution`.
- **S5 root cause**: `packages/db/src/seeds/index.ts:536` seeds `OWNER_CAP` (`Owner / Proprietor`, group `Capital Account`) with `isParty: true`.
- `packages/services/src/parties/index.ts` — Party CRUD & listing (`WHERE is_party = true`).
- `apps/app/src/modules/accounts/` & `apps/app/src/app/(shell)/accounts/` — Chart of Accounts UI.

## (e) Existing GSTIN Lookup (v9)

- `packages/services/src/gst/gstin-lookup.ts` — Full server-side lookup with Mod-36 checksum validation, `INDI_GSTIN_PROVIDER` (`auto` | `mock` | `gsp`), `statutory_verification_cache` (7-day TTL), and GSP/Sandbox client (`packages/services/src/gst/sandbox-client.ts`).
- `apps/app/src/app/api/gstin/lookup/route.ts` — Authenticated API endpoint for GSTIN lookup.

## (f) Roles, Permissions & Team Model

- `packages/db/src/schema/company.ts` — `membership` (`company_id`, `user_id`, `role`, `is_active`, `permission_overrides`).
- `packages/services/src/security/rbac.ts` — `Permission` union, `ROLE_PRESETS`, `authorize()`, `assertAuthorized()`.

## (g) Notification / Reminder Infrastructure

- `packages/db/src/schema/automation.ts` — `notification`, `reminder_rule`, `reminder_log`, `scheduled_job`.
- `packages/services/src/automation/index.ts` — `createNotification()`, `listNotifications()`, `markRead()`, `markAllRead()`.
- `packages/services/src/communication/resend.ts` — Email delivery via Resend.
- `apps/app/src/app/(shell)/automation/actions.ts` — Server actions for notifications & reminders.

## (h) Company Creation Wizard

- `apps/app/src/app/onboarding/page.tsx` -> `apps/app/src/components/onboarding/dual-path-onboarding-wizard.tsx` (steps: Identity & GST, FY & Books, Banking & UPI, Launch).
- `apps/app/src/app/api/onboarding/finish/route.ts` & `packages/services/src/accounts/onboarding.ts`.

## (i) Test Setup

- **Unit & Integration (Vitest)**: `packages/services/src/__tests__/*.test.ts`, `packages/kernel/src/__tests__/*.test.ts`, `packages/tax/src/__tests__/*.test.ts` (run against QA Postgres `localhost:54340/hisab_qa`).
- **App Unit Tests (`tsx --test`)**: `apps/app/src/**/__tests__/*.test.ts`.
- **Playwright E2E**: `apps/app/e2e/*.spec.ts` (runs against production build on ports `3300`/`3301` with `QA_MODE=1`).
