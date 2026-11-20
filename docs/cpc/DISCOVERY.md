# Cost Centres, Profit Centres & Management Accounting — Phase 0 Discovery

Branch: `cost-profit-centres` (branched from `main` at `e7dd52cf`)

---

## (a) Existing Cost / Profit Centre / Segment / Tag / Budget Artifacts

1. **Schema (`packages/db/src/schema/inventory.ts`)**:
   - `costCentre` (`cost_centre` table, lines 237–249): `id`, `company_id`, `name`, `parent_name`, `alias`, `tally_guid`, `import_job_id`, `created_at`, `updated_at`.
   - `costCentreAllocation` (`cost_centre_allocation` table, lines 335–353): `id`, `company_id`, `voucher_id`, `voucher_line_id`, `cost_centre_id` (nullable FK → `cost_centre.id`), `cost_centre_name`, `amount` (`numeric(18,2)`), `import_job_id`, `created_at`.
   - Note: These tables were added in `packages/db/drizzle/0012_tally_migration.sql` strictly for Tally XML import storage; there is no hierarchy FK (`parent_id`), no cost categories, no profit centres, no budgets, no allocation templates/cycles, and no UI screens or reporting queries yet.
2. **Voucher Line (`packages/db/src/schema/kernel.ts`)**:
   - `voucherLine.costCentreName` (`cost_centre_name text`, line 247) stores a single flat optional label for legacy Tally imports.
3. **Kernel (`packages/kernel/src/index.ts`, `packages/kernel/src/client.ts`)**:
   - `costCentreAllocationSchema` (`{ id?, costCentreId?, costCentreName, amount }`) is already part of `voucherLineSchema` (`costCentreAllocations`).
   - `createAndPostVoucher`, `createDraftVoucher`, `updateDraftVoucher`, and `reverseVoucher` already insert `cost_centre_allocation` rows when `line.costCentreAllocations` is populated.
4. **Seeds (`packages/db/src/seeds/index.ts`)**:
   - `branch_divisions` (`"Branch/Divisions"`, `nature: "other"`, `isPrimary: true`, `sortOrder: 1`) exists as a standard seeded account group.
5. **Tally Bridge & Importer (`apps/tally-bridge/internal/tally/client.go`, `packages/kernel/src/migration/tally.ts`, `packages/kernel/src/migration/commit.ts`)**:
   - `List of Cost Centres` and `cost_centre_allocation` on voucher ledger entries are parsed (`mapCostCentres` in `tally.ts`) and committed (`commit.ts`), tested by `packages/kernel/src/__tests__/migration-import.test.ts` and `migration-parse.test.ts`.
   - **Migration strategy**: Extend `cost_centre` and `cost_centre_allocation` **in-place** (adding columns cleanly with safe defaults and backfills) rather than creating duplicate disconnected tables, and expose `posting_cost_allocations` as a compatibility SQL view/alias if queried directly. No Profit Centres, Cost Categories, Budgets, Allocation Cycles, or Statistical Key Figures currently exist anywhere.

---

## (b) Posting Engine & Journal / Voucher Tables

- **Schema**: `packages/db/src/schema/kernel.ts`
  - `voucher`: `id`, `company_id`, `voucher_type`, `voucher_number`, `date`, `narration`, `status` (`draft | posted | reversed | amended`), `reference_id`, `created_by`, `party_name`, `total_amount`, `round_off`, `is_invoice`, `is_cancelled`, `is_optional`, `purchase_order_id`, `grn_id`, etc.
  - `voucher_line`: `id`, `company_id`, `voucher_id`, `account_id`, `debit`, `credit`, `narration`, `ledger_name`, `is_party`, `gst_rate`, `tax_amount`, `cost_centre_name`.
  - `account_balance`: materialized running balance per `(company_id, account_id)`.
- **Kernel Posting**: `packages/kernel/src/index.ts`
  - `VOUCHER_TYPES`: `sales`, `purchase`, `receipt`, `payment`, `journal`, `contra`, `credit_note`, `debit_note`, `delivery_note`, `receipt_note`, `purchase_order`, `stock_journal`, `memorandum`.
  - `previewVoucher`, `previewVoucherLedgerEffects`, `createDraftVoucher`, `updateDraftVoucher`, `postVoucher`, `createAndPostVoucher`, `reverseVoucher`, `amendVoucher`.
- **Services Posting Layer**:
  - `packages/services/src/transactions/flows.ts`: `ENTRY_FLOWS` (`sale`, `purchase`, `money-in`, `money-out`, `adjustment`, `transfer`, `sale-return`, `purchase-return`), `buildFlowLines`, `POSTING_LEDGER_MAP`.
  - `packages/services/src/transactions/index.ts`: `createTransactionService()` (`previewFlow`, `postFlow`, `executePostInTx`, `amendFlow`, `saveFlowDraft`, `listAccounts`).

---

## (c) Voucher / Document UI & PO → GRN → Bill Propagation

- **Document UI (`apps/app/src/modules/transactions/`)**:
  - `entry-flow-form.tsx`: Main multi-mode voucher entry workspace (EntryStudio Paper/FormView/MobileForm), line grid (`LineTable`), party/details headers (`PartyBlock`, `DetailsGrid`), totals (`TotalsStack`), and preview (`AccountingImpactSheet.tsx` & `accounting-impact-section.tsx`).
  - `apps/app/src/app/(shell)/vouchers/flow-actions.ts`: Server actions bridging UI form submissions to `createTransactionService`.
- **PO → GRN → Bill Propagation Pattern**:
  - Schema (`packages/db/src/schema/procurement.ts`): `purchase_order` (`delivery_godown_id`), `purchase_order_line` (`godown_id`), `goods_receipt_note` (`godown_id`, `purchase_order_id`), `grn_line` (`purchase_order_id`, `purchase_order_line_id`, `godown_id`).
  - Service (`packages/services/src/procurement/index.ts`): PO line carries explicit `godownId` → GRN creation copies `godownId` per `purchaseOrderLineId` → Purchase Bill inherits `godownId` from linked GRN line (`executePostInTx` in `packages/services/src/transactions/index.ts`). Reusing this exact per-line propagation pattern prevents silent defaulting bugs when moving `PO → GRN → Bill`.

---

## (d) Ledger, Account-Group Tree, Item, Item-Group & Party Masters

- **Account Groups & Ledgers**: `packages/services/src/accounts/index.ts` (`listAccountMasters`, `createAccountGroup`, `createLedger`, `updateLedger`, `moveGroup`) with recursive tree structure (`parent_id`, `path`, `nature`, `reserved_key`).
- **Parties**: `packages/services/src/parties/index.ts` (`createPartyService`, `listParties`, `createParty`, `updateParty`, backed by `account` with `is_party = true`, `ledger_kind IN ('customer','supplier')`).
- **Items, Item Groups & Godowns**: `packages/services/src/stock/masters.ts` (`createStockMasters`: `stock_group`, `stock_category`, `stock_item`, `godown`) and `packages/services/src/stock/postings.ts` (`postStockJournal`, `cogsContraInTx`, `recordStockMovementInTx`).

---

## (e) Reports Module & Report Chrome

- `apps/app/src/lib/report-catalogue.ts`: Central `reportCatalogue` (`Statements`, `Books`, `Money owed`, `Registers`, `GST & Tax`, `AI & Enterprise`).
- `packages/services/src/report-queries.ts`: `createReportQueries()` using `withTenantTx` + SQL aggregation + `decimal.js` arithmetic.
- `apps/app/src/modules/reports/`: Shared report chrome, filters, period selector, saved views/star support, customizable columns (`user_table_preference`), and Excel/PDF/CSV export (`packages/services/src/csv.ts`).

---

## (f) Settings, Nav Manifest, Simple Mode ("Hide advanced"), Starred

- **Manifest**: `apps/app/src/config/nav-manifest.ts` — single source of truth (`RAW_MANIFEST`, `getPrimaryGroups`, `getSecondaryNav`, `getSettingsEntries`, `resolveActiveNav`, `resolveSettingsEntry`), enforcing <= 24 char titles, unique canonical paths, unique sibling icons, and `docs/nav/IA.md`.
- **Sidebars**: `apps/app/src/components/shell/primary-sidebar.tsx`, `section-sidebar.tsx`, `settings-sidebar.tsx`, `shell-context.tsx` (`hideAdvanced` Simple-mode filter, `favorites-context.tsx` + `packages/services/src/nav-favorites.ts`).
- **Settings Pages**: `apps/app/src/app/(shell)/settings/[[...section]]/page.tsx` and `actions.ts`, plus `apps/app/src/modules/settings/company-settings-panels.tsx`.

---

## (g) Roles/Permissions, Audit Log, Approvals & Notifications

- **RBAC**: `packages/services/src/security/rbac.ts` (`AppRole`, `Permission`, `ROLE_MATRIX`, `normalizeRole`, `authorize`, `getPermissionsForRole`).
- **Audit Log**: `packages/db/src/schema/audit_log.ts` (`audit_log` table) + `packages/services/src/audit/` / `writeAudit` helper (`company_id`, `user_id`, `action`, `entity_type`, `entity_id`, `changes` JSONB).
- **Approval Engine**: `packages/db/migrations/202611200135_v11_phase6-po-release-strategy.sql` (`po_release_strategy`, `purchase_order_approval`) — pattern for owner/admin multi-step approvals.

---

## (h) Indi AI Agent Tools Layer

- `packages/services/src/ai/sdk-tools.ts`: Vercel AI SDK tools calling executor/services with `ReportScope` & role guards.
- `packages/services/src/ai/executor.ts`: Server-side structured queries formatting INR strings and returning `{ facts, blocks, sources }`.
- `packages/ai/src/knowledge/app-atlas.ts`: Route & concept knowledge base used by Indi AI.

---

## (i) Import / Export & Tally Bridge

- `packages/kernel/src/migration/tally.ts` & `commit.ts`: Tally XML import pipeline including `cost_centre` and `cost_centre_allocation`.
- `packages/services/src/tally/`: Tally export/round-trip utilities.
- `packages/importers/`: CSV/Excel upload parsers and validators.

---

## (j) Fiscal Year, Period Locks, Number Formatting & Tests

- `packages/db/src/schema/fiscal_year.ts`: `fiscal_year` (`April 1` – `March 31`, `is_closed`).
- `packages/db/src/schema/kernel.ts`: `period_lock` (`locked_upto_date`).
- Number formatting: `formatInr` in `apps/app/src/modules/transactions/components/entry-flow/indian-states.ts` and `formatInrString` in `packages/services/src/ai/executor.ts` (`₹1,00,000.00`, Indian numbering with tabular numerals).
- Migrations & Tests: Forward-only lane migrations via `packages/db/scripts/migrate-lanes.mjs` (`<UTC yyyymmddhhmm>_cpc_<name>.sql`); Vitest unit & integration tests across `packages/services/src/__tests__/` against local Postgres (`hisab_qa` / dev DB); Playwright E2E under `apps/app/e2e/`.
