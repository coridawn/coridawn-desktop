# Masters, Hierarchical Inventory, Quick Tax Dialog & Universal Import — Phase Summary

**Branch:** `fix/production-readiness` (merged from `feat/masters-inventory` Phase 0 audit `4734d3e2`)
**Scope:** Phases 0–6 complete with **zero gamification-file edits** and strictly additive migrations (`202611261010`–`202611261020`).

## Phase-by-Phase Delivery Summary

### Phase 0 — Codebase Audit (`masters-p0`, `4734d3e2`)

- Audited inventory schema (`godown`, `unit`, `stock_group`, `stock_category`, `stock_item`), ExcelJS template/importer pipelines, quick item creation drawers, valuation/stock reporting queries, and `feat/gamification` branch diff.
- Documented findings in `docs/masters-inventory/AUDIT.md` and `docs/masters-inventory/SHARED-EDITS.md`.

### Phase 1 — Schema, Hierarchy Engine & Integrity Guardrails (`masters-p1`, `a98a3689`)

- **Additive Migrations:**
  - `packages/db/migrations/202611261010_masters_p1-inventory-hierarchy.sql`: Extended `godown` (`parent_godown_id`, `hierarchy_path`, `godown_type`, `allow_direct_stock`, `include_in_stock_reports`, `include_in_available_stock`, `rollup_to_parent_reports`, `is_default`, `city`, `pincode`, `manager_name`, `contact_phone`, `branch_gstin`, `is_active`), `unit` (`unit_type`, `base_unit_id`, `secondary_unit_id`, `is_active`), `stock_group` (`should_quantities_be_added`, `default_hsn_sac`, `default_gst_taxability`, `default_gst_rate`, `default_valuation_method`, `is_active`), and `stock_category` (`parent_category_id`, `hierarchy_path`, `description`, `is_active`).
  - `packages/db/migrations/202611261020_masters_p1-item-tax-and-slabs.sql`: Extended `stock_item` with GST applicability, per-unit cess (`cess_per_unit_paise`), rate-slab calculation mode, alternate unit math, reorder/min/max levels, and created RLS-protected `item_tax_slab` table.
- **Contracts, Validation & Services:**
  - `packages/contracts/src/masters-hierarchy.ts`: 45 CBIC UQC entries, `GODOWN_TYPES` + presets, `MAX_MASTER_HIERARCHY_DEPTH = 6`, tax & valuation enums.
  - `packages/validation/src/masters/*` & `packages/services/src/stock/hierarchy.ts`: Pure & DB-enforced cycle detection (`A -> B -> A`), max-depth enforcement, container godown posting blocks, compound unit normalization, inherited Stock Group GST/HSN/Valuation resolution, `includeExcludedGodowns` & `availableOnly` stock report filtering, per-unit cess & slab-GST computation in `document-engine.ts`.

### Phase 2 — Inventory Masters UI & Stock Report Toggles (`masters-p2`, `3dacc81d`)

- Built collapsible Tree View (`apps/app/src/components/masters/hierarchy-tree-view.tsx`) with live direct + rolled-up godown quantities/values (`computeGodownRollupTotals`), Stock Group quantity-summation & inherited GST badges, and Stock Category tree indentation.
- Added Tree/Table view switch & Simple/Compound filter tabs to `apps/app/src/modules/stock/masters-workspace.tsx`, upgraded all 4 master forms (`godown-form.tsx`, `stock-unit-form.tsx`, `stock-group-form.tsx`, `stock-category-form.tsx`), and wired `includeExcludedGodowns` URL toggle across `/stock` and stock reports (`/reports/stock-*`).

### Phase 3 — Quick Stock Item / Service Dialog & GST Engine (`masters-p3`, `2ee1772c`)

- Created `apps/app/src/components/masters/quick-item-service-dialog.tsx` with Goods vs Service mode switcher, inline `+ Quick Add` for Unit & Stock Group, dedicated Indian GST/Tax card (HSN vs 99-SAC check, CGST+SGST/IGST live split, Group inheritance indicator, Cess % & per-unit ₹, interactive Rate-Slab builder, RCM & ITC eligibility), container-godown exclusion on opening stock, More Details sub-tabs, and `Ctrl/Cmd+Enter` / `Ctrl/Cmd+Shift+Enter` keyboard shortcuts.
- Extended `quickCreateItemAction` in `apps/app/src/app/(shell)/vouchers/actions.ts` and mounted across `QuickCreateItemDialog.tsx`, `entry-flow-form.tsx`, `ItemPicker`, and `items-screen.tsx`.

### Phase 4 — Basic & Advanced `.xlsx` Template Engine (`masters-p4`, `4f10c9fe`)

- Created `packages/importers/src/master-catalog.ts` defining Basic and Advanced modes across all 17 master & transaction entity types (`units`, `account_groups`, `stock_groups`, `stock_categories`, `godowns`, `ledgers`, `parties`, `tax_hsn`, `cost_centres`, `profit_centres`, `goods`, `services`, `items`, `price_lists`, `opening_stock`, `opening_balances`, `vouchers`).
- Upgraded `packages/importers/src/exceljs-templates.ts` (`generateMasterTemplateXlsx`) with multi-sheet styled workbooks (`Data Entry` w/ frozen Row 1 banner, tier-colored Row 2 headers, Row 3 format hints, live status formulas & `_Lookups` Excel Data Validation dropdowns; `Field Guide & Rules`; `Reference Lists` w/ 45 UQCs & Indian states) and upgraded `universal-reader.ts` to auto-strip banner/hint rows on upload.

### Phase 5 — Universal "Import Everything" Engine & Hub UI (`masters-p5`, `e4e61810`)

- Created `packages/importers/src/topological-sort.ts` (Kahn's algorithm parent-before-child ordering + self/multi-node cycle detection).
- Built `apps/app/src/app/(shell)/import/universal-master-commits.ts` + extended `apps/app/src/app/(shell)/import/actions.ts` (`downloadSmartXlsxTemplateAction`, `previewUniversalImportAction`, `commitUniversalImportAction`) across all 17 entities.
- Upgraded `guided-import-wizard.tsx` with dependency-ordered catalog, Basic/Advanced template mode pills, prefilled company exports, inline error editing & `.xlsx` error report download, contextual `<UniversalImportDialog>` triggers across master pages, and `en` + `hi` i18n keys.

### Phase 6 — Tests, E2E, Gates & Final Bundle

- Added `packages/importers/src/__tests__/all-masters-roundtrip.test.ts` (verifies all 17 entity types across Basic + Advanced workbooks, HSN-vs-SAC validation, and topological cycle detection) and `apps/app/e2e/launch-masters-import.spec.ts`.
- Documented merge readiness & verified gates in `PRE_MERGE_MASTERS_REPORT.md` and updated `SHARED-EDITS.md`.
