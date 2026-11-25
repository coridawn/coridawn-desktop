# Phase 0 Audit — Universal Masters Import, XLSX Templates, Quick Item/Service Tax Form & Inventory Hierarchy

- **Worktree:** `D:\wt-masters`
- **Branch:** `feat/masters-inventory` (branched from `fix/production-readiness` at `cd05d18a`, ancestor `main` at `7975b364`)
- **Parallel Branch Audited:** `feat/gamification` (`899d5f7e` in `D:\wt-gamify`)
- **Date:** 2026-11-25

---

## 1. Inventory & Masters Schema Audit

### 1.1 Existing Core Inventory Tables (`packages/db/src/schema/inventory.ts`)

| Table | Key Existing Columns | Existing Constraints / Indexes | Missing for Target Spec |
| :--- | :--- | :--- | :--- |
| `unit` | `id`, `company_id`, `name`, `symbol`, `uqc`, `original_name`, `is_simple`, `decimal_places`, `base_unit` (text), `additional_unit` (text), `conversion` (`numeric(18,6)`), `tally_guid`, `import_job_id`, `seed_source` | `company_id` FK (`cascade`). `uqc` added in `202611240030_wave2_masters-parity.sql`. | Normalized `base_unit_id` & `secondary_unit_id` FKs (`unit.id`), `is_active`, cycle/compound-of-compound guard, formal UQC reference seed/validation. |
| `stock_group` | `id`, `company_id`, `name`, `parent_id` (uuid, no FK), `parent_name`, `alias`, `tally_guid`, `is_primary`, `default_cost_centre_id`, `default_profit_centre_id`, `import_job_id` | `company_id` FK (`cascade`). | Self-FK / hierarchy path & depth, `should_quantities_be_added` (boolean, default `true`), default `hsn_sac_code`, `default_gst_taxability`, `default_gst_rate`, `default_valuation_method`, `is_active`. |
| `stock_category` | `id`, `company_id`, `name`, `parent_name`, `alias`, `tally_guid`, `import_job_id` | `company_id` FK (`cascade`). | `parent_id` (uuid), `hierarchy_path`, `depth`, `description`, `is_active`. |
| `godown` | `id`, `company_id`, `name`, `code`, `address`, `state_code`, `parent_name`, `alias`, `tally_guid`, `default_cost_centre_id`, `default_profit_centre_id`, `import_job_id` | `company_id` FK (`cascade`). `code`, `address`, `state_code` added in `202611240030`. | `parent_id`, `hierarchy_path`, `depth`, `is_default` / `is_primary`, `godown_type`, `allow_direct_stock`, `include_in_stock_reports`, `include_in_available_stock`, `rollup_to_parent_reports`, `branch_gstin_id` (link to `company_gst_registration`), `city`, `pincode`, `manager_name`, `contact_phone`, `is_active`. |
| `stock_item` | `id`, `company_id`, `name`, `alias`, `description`, `stock_group_id`, `stock_category_id`, `unit_id`, `base_unit`, `alt_unit`, `alt_conversion`, `hsn_sac`, `gst_rate`, `gst_supply_type`, `mrp`, `reorder_level`, `minimum_order_qty`, `opening_quantity/rate/value`, `is_batch_wise`, `is_serial_wise`, `is_active`, `standard_cost`, `standard_selling_price`, `tax_inclusive`, `is_non_gst`, `is_nil_rated`, `is_exempt`, `reverse_charge`, `itc_eligibility`, `cess_rate`, `item_type` (`stock` / `service`), `barcode`, `mpn`, `brand`, `valuation_method`, `income_account_id`, `expense_account_id`, `asset_account_id`, `allow_negative_stock`, `min_sales_qty`, `max_sales_qty`, `default_sales_unit`, `default_purchase_unit`, `taxability`, `version`, `default_cost_centre_id`, `default_profit_centre_id` | `company_id` FK, `stock_group_id` FK, `stock_category_id` FK, `unit_id` FK, `income/expense/asset_account_id` FKs. | `sku` (distinct from `alias`), `hsn_description`, `tax_calculation_type` (`on_value` \| `on_item_rate_slab`), `cess_per_unit_paise`, `tax_effective_from`, `default_godown_id`, `alternate_unit_id`, `alt_unit_numerator`, `alt_unit_denominator`, `track_expiry`, `reorder_qty`, `min_stock_level`, `max_stock_level`, `is_tax_inclusive_purchase` (distinct from sales `tax_inclusive`). Plus optional `item_tax_slab` child table for value-slab GST items. |
| `stock_opening` | `id`, `company_id`, `stock_item_id`, `godown_id`, `godown_name`, `batch_name`, `serial_number`, `quantity`, `rate`, `value`, `manufacturing_date`, `expiry_date`, `import_job_id` | FKs to `company`, `stock_item`, `godown`. | Honoring `godown.allow_direct_stock` and `godown.is_active` before opening stock writes. |
| `item_form_draft`, `item_view_preference`, `item_variant`, `item_bom_line`, `item_supplier` | Item editor draft/view/variant/BOM/supplier tables | RLS enabled + `tenant_isolation` policies in `202611032100` & `202611042100`. | No schema changes required; keep compatible. |
| `price_list`, `price_list_line` | `id`, `company_id`, `name`, `applicable_from`, `is_active`; lines with `stock_item_id`, `rate`, `discount_percent`, `applicable_from` | FKs to `company`, `price_list`, `stock_item`. | Currently missing from Universal Import & XLSX templates. |

### 1.2 Other Masters & Sub-Masters in Schema

- **Accounting Masters (`packages/db/src/schema/kernel.ts`):** `account_group` (hierarchical `parent_id`, `nature`, `reserved_key`, `is_primary`, `is_party_group`, `schedule_iii_head`, `cost_centre_mode`, `profit_centre_mode`), `account` (general ledgers & party ledgers with `ledger_kind`, `is_party`, `party_type`, `gstin`, `pan`, `msme_number`, `state_code`, `bill_wise_enabled`, `credit_period_days`, `credit_limit`, `opening_balance`), `account_opening_bill`, `voucher_type`, `currency_master`.
- **Party Sub-Masters (`packages/db/src/schema/party.ts`):** `party`, `party_address`, `party_contact`, `party_bank_detail`, `customer_category`, `supplier_category`, `region`, `salesperson`, `tag`.
- **CPC Masters (`packages/db/src/schema/inventory.ts` + `cpc.ts`):** `cost_category`, `cost_centre`, `reporting_segment`, `profit_centre`, `allocation_template`, `statistical_key_figure`.
- **Tax & GST Masters (`packages/db/src/schema/tax.ts`):** `hsn_sac_master` (global, effective-dated), `gst_rate_schedule` (global), `tax_rate` (company-scoped), `tax_category`, `tax_template`, `company_gst_registration` (company branches/GSTINs), `item_tax_rule`, `party_gst_profile`.

### 1.3 RLS & Tenancy Convention Check

- `withTenantTx` (`packages/db/src/index.ts:199-200`) sets transaction-local `app.company_id` and `app.user_id` via `set_config(..., true)`.
- `202610302114_w0_rls-all-company-tables.sql` and `202611240040_wave4_import-presets.sql` enforce:
  ```sql
  ALTER TABLE <table> ENABLE ROW LEVEL SECURITY;
  ALTER TABLE <table> FORCE ROW LEVEL SECURITY;
  CREATE POLICY <name> ON <table>
    USING (company_id::text = current_setting('app.company_id', true))
    WITH CHECK (company_id::text = current_setting('app.company_id', true));
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE <table> TO app;
  ```
- **Caveat observed:** `202611200030_v11_phase1-godown-integrity.sql:81` used `app.current_company_id` on `grn_purchase_order`. All new tables added in Phase 1 MUST use `current_setting('app.company_id', true)` to match `withTenantTx` and `rls-meta.test.ts`.

---

## 2. Import Pipeline & Spreadsheet Library Audit

### 2.1 Existing Import Architecture

- **Core Importers (`packages/importers/src/`):**
  - `index.ts`: `TallyXmlImporter`, `BusyBackupImporter`, `ExcelCsvImporter` (`ImportTemplateKind = "parties" | "items" | "opening_balances"`), formula-injection sanitizer `sanitizeImportedCell` / `formatSafeCsvCell`.
  - `universal-reader.ts`: `UniversalFileReader` parses `.xlsx` (pure-Node ZIP + XML parser), `.xls`, `.csv`, `.tsv`, `.xml`, `.txt`; automatically picks the first visible sheet that is neither `Start here` nor `_`-prefixed.
  - `field-mapper.ts`: `FieldMappingEngine` (`autoMapColumns`, `transformRows`) currently covers **only 4 entities**: `MappableEntityType = "parties" | "items" | "opening_balances" | "vouchers"`.
  - `smart-template.ts` & `exceljs-templates.ts`: `generateRichExcelTemplateXlsx` builds `.xlsx` with frozen Row 1 header, hidden `_Lists` sheet for dropdowns, `Status` formula column, and protected `Start here` sheet. Supports `mode: "blank" | "prefilled"` only — **no Basic vs Advanced mode**, no Row 3 format hints, no `Field Guide & Rules` table, and no `Reference Lists` tab.
  - `google-sheets.ts`: Fetches public Google Sheets CSV exports.
- **UI & Server Actions (`apps/app`):**
  - `apps/app/src/modules/import/import-hub-screen.tsx`: `/import` & `/imports` hub with Guided Wizard, Tally/BUSY XML upload, Live Tally Bridge, and Recent Imports undo.
  - `apps/app/src/components/import/guided-import-wizard.tsx`: 5/6-step wizard (`Source & template` -> `Upload & sheet` -> `Map columns` -> `Review & fix` -> `Import` -> `Summary` with Undo & Error Report `.xlsx`).
  - `apps/app/src/components/import/universal-import-dialog.tsx`: Contextual modal mounted ONLY on `/accounts` (`parties`), `/items` (`items`), `/stock` (`items`), and `/vouchers` (`vouchers`).
  - `apps/app/src/app/(shell)/import/actions.ts`: `previewUniversalImportAction`, `commitUniversalImportAction`, `downloadSmartXlsxTemplateAction`, `downloadImportErrorReportAction`, `rollbackImportJobAction`.
  - `packages/services/src/cpc/import-export.ts`: Separate CSV importer/exporter for Cost Centres & Profit Centres (not wired into `UniversalImportDialog` or `/import` hub).
  - `apps/accounts/src/lib/import/*`: Onboarding import adapters (`tally-xml`, `busy-xml`, `csv-template`).

### 2.2 Masters Missing from Universal Import & Excel Templates

| Master / Sub-Master | Current Status | Gap |
| :--- | :--- | :--- |
| Stock Items (Goods) | Partial (`items` — 9 basic columns only) | Missing Services split, Stock Category, Alt Unit/Conversion, Taxability, Cess %/Per-Unit, RCM, ITC, Default Godown, Batch/Serial/Expiry, Reorder/Min/Max, Valuation Method, GL Ledgers, Multi-Godown Opening Stock. |
| Services | Merged awkwardly into `items` | Needs dedicated `services` entity/template with SAC validation (`99xxxx`), service units, RCM/ITC, and no physical godown/opening-stock noise. |
| Stock Units | Missing | Needs `units` entity (Simple & Compound + GST UQC validation + decimal range 0–4 + conversion math). |
| Stock Groups | Missing | Needs `stock_groups` entity (topological parent sort, `should_quantities_be_added`, default HSN/taxability/GST%/valuation inheritance). |
| Stock Categories | Missing | Needs `stock_categories` entity (topological parent sort, description, active flag). |
| Godowns / Warehouses | Missing | Needs `godowns` entity (topological parent sort, `godown_type`, container/reporting/available flags, branch/GSTIN link, dispatch address/state/PIN). |
| Account Groups | Missing | Needs `account_groups` entity (parent resolution, nature, Schedule III, cost/profit centre mode). |
| General Ledgers & Opening Balances | Partial (`opening_balances` — 4 columns) | Needs full `ledgers` + `opening_balances` fields (code, alias, GSTIN/TDS/TCS/CPC defaults, Dr/Cr). |
| Parties (Customers & Suppliers) | Partial (`parties` — 9 columns) | Needs Basic vs Advanced split (MSME/Udyam, TDS/TCS flags, Payment Terms/Credit Days, Billing/Shipping State & PIN, Bank Details, Category/Region). |
| Tax / HSN Masters | Missing | Needs `tax_hsn` entity (`tax_rate` / `item_tax_rule` / `hsn_sac` rate mappings with effective-from date & RCM/ITC). |
| Cost & Profit Centres | Isolated in `cpc/import-export.ts` | Needs wiring into Universal Import Hub + Basic/Advanced `.xlsx` templates. |
| Price Lists & Opening Stock by Godown | Missing | Needs `price_lists` and `opening_stock` (godown-wise multi-row opening stock) templates & importers. |

### 2.3 Spreadsheet Library Verification

- `exceljs` (`^4.4.0`) is already installed in `packages/importers/package.json` and tested (`q4-exceljs-import-roundtrip.test.ts`).
- Supports multi-sheet workbooks, rich cell fills/fonts/borders/wrapText, frozen panes (`views: [{ state: "frozen", ySplit }]`), auto-filter, column widths, hidden `_Lookups` sheets for >255-char Excel Data Validation dropdowns, sheet protection, and streaming/fast buffer generation. **No additional spreadsheet library is needed.**

---

## 3. Quick Create Form & Tax Model Audit

### 3.1 Call Sites of Quick Item / Service Creation

1. `apps/app/src/modules/transactions/components/entry-flow/v3/dialogs/QuickCreateItemDialog.tsx` — the quick-create modal.
2. `apps/app/src/components/patterns/item-picker.tsx:137` — renders `<QuickCreateItemDialog>` inside PO, GRN, Quotation, Sales Order, Delivery Note, and generic pickers (**bug:** does not pass `units`, `godowns`, or `multiGodownEnabled` props!).
3. `apps/app/src/modules/transactions/entry-flow-form.tsx:3852` — renders `<QuickCreateItemDialog>` inside Invoice / Purchase / POS / Credit & Debit Note entry flow (passes `godowns`, `units`, `multiGodownEnabled`).
4. `apps/app/src/app/(shell)/vouchers/actions.ts:708` — `quickCreateItemAction`, also invoked directly by `AssistantBar.tsx:626` and `entry-flow-form.tsx:2900`.
5. Standalone full item editor: `/items/new` and `/items/[itemId]` (`apps/app/src/app/(shell)/items/item-editor/item-editor-main.tsx` + `tax-tab.tsx`), plus drawer in `items-screen.tsx`.

### 3.2 Quick Create Form & Tax Engine Gaps

- `QuickCreateItemDialog.tsx` currently lacks:
  - **Progressive layout & keyboard velocity:** No `Ctrl/Cmd + Enter` save or `Ctrl/Cmd + Shift + Enter` **Save & Create Another**, no inline `+ Quick Add` for Stock Group or Unit, no collapsed-by-default "More Details" accordions.
  - **Essentials & Tax Completeness:** Hardcoded fallback unit strings (`COMMON_UNITS_GOODS`/`COMMON_UNITS_SERVICE`), no Stock Group selector (nor inheritance preview of Group default HSN/Taxability/GST %), no Selling Price Tax-Inclusive/Exclusive toggle, no Taxability (`taxable | exempt | nil_rated | non_gst`), no quick GST rate chips + CGST/SGST/IGST live split, no expandable Advanced Tax section (Cess % + Cess per unit, RCM toggle, ITC Eligibility, Tax Effective-From date, Rate-Slab GST toggle).
  - **Inventory & Pricing Controls:** No MRP, Alternate Unit + conversion ratio (`1 [Alt] = [X] [Primary]`), Sales/Purchase Ledger selectors, Stock Category, Default Godown (filtered to `allow_direct_stock = true` & `is_active = true`), Barcode/SKU/Part No., Batch/Expiry/Serial toggles, Reorder/Min/Max levels, Valuation Method.
- `packages/services/src/transactions/document-engine.ts` & `packages/tax/src/engine.ts`:
  - Currently compute percentage GST + percentage Cess (`cessRatePct`). They need clean additive support for `cessPerUnitPaise` (quantity × per-unit cess) and optional value-slab GST lookup (`on_item_rate_slab`) when configured on an item.

---

## 4. Stock Reports & Valuation Audit

Every query/service computing stock levels, valuation, reorder alerts, and movements was located:

| File / Symbol | What It Computes | Current Godown / Group Gap |
| :--- | :--- | :--- |
| `packages/services/src/stock/valuation.ts` — `levelsAt()` | Sums `stock_movement` per `(stock_item_id, godown_id)` up to `asOf` | Joins `godown g` with NO filter on `include_in_stock_reports` or `include_in_available_stock`. |
| `valuation.ts` — `getLevels()`, `listStockValues()`, `getLowStock()`, `listStockAging()`, `reconcile()` | Stock levels, zero-stock items, low-stock reorder alerts, FIFO-layer aging, ledger tie-out | All rely on `levelsAt()`. `reconcile()` and `Balance Sheet` closing stock must honour `include_in_stock_reports`; `getLowStock()` & invoice/SO availability must honour `include_in_available_stock`; reports need an explicit `includeExcludedGodowns` toggle. |
| `valuation.ts` — `listStockMovements()`, `listBatchExpirySummary()` | Movement register & batch expiry report | Need optional `includeExcludedGodowns` filter and godown classification visibility. |
| `valuation.ts` — `levelAtInTx()` | Single `(item, godown)` stock level for COGS pricing | Unchanged for physical movement costing, while outbound availability checks should validate godown `allow_direct_stock` & `is_active`. |
| `packages/services/src/stock/postings.ts` — `syncOpeningStockByGodown()`, `recordStockMovementInTx()`, `transferStock()`, `postStockCount()` | All inventory writes | Must reject movements/opening stock into `allow_direct_stock = false` (container-only) or `is_active = false` godowns. |
| `apps/app/src/lib/report-data.ts` (`stock-summary`, `stock-by-godown`, `stock-aging`, `stock-movements`, `batch-expiry`) & `apps/app/src/app/(shell)/stock/actions.ts` & `packages/services/src/ai/executor.ts` | UI report grids, Stock screen, AI stock queries | Must expose/pass the *"Include excluded / quarantine / third-party godowns"* toggle and group-level `should_quantities_be_added` aggregation rules. |

---

## 5. Execution Blueprint (Phases 1–5)

### Additive Migrations (New UTC-timestamped files in `packages/db/migrations/`)
1. `202611261010_masters_p1-inventory-hierarchy.sql` — Extend `godown`, `unit`, `stock_group`, `stock_category` with hierarchy FKs (`parent_id`, `hierarchy_path`, `depth`), classification/reporting flags, `should_quantities_be_added`, default tax/valuation fields, normalized unit FKs, and indexes + backfills.
2. `202611261020_masters_p1-item-tax-and-slabs.sql` — Extend `stock_item` (`sku`, `hsn_description`, `tax_calculation_type`, `cess_per_unit_paise`, `tax_effective_from`, `default_godown_id`, `alternate_unit_id`, `alt_unit_numerator/denominator`, `track_expiry`, `reorder_qty`, `min_stock_level`, `max_stock_level`, `is_tax_inclusive_purchase`) + create `item_tax_slab` table with strict `app.company_id` RLS + `GRANT` to `app`.
3. `202611261030_masters_p4-import-audit-and-presets.sql` — Any additive indexes/columns on `import_job` / `import_mapping_preset` needed for template mode (`basic` / `advanced`) and multi-master dependency runs.

### Planned File Tree by Phase
- **Phase 1 (Schema, Hierarchy & Integrity Engine):**
  - `packages/db/src/schema/inventory.ts` (additive column definitions + `itemTaxSlab`)
  - `packages/db/src/seeds/uqc.ts` (complete official Indian GST UQC master list)
  - `packages/contracts/src/masters-hierarchy.ts` & `packages/contracts/src/index.ts`
  - `packages/validation/src/masters/{godown,stock-unit,stock-group,stock-category,stock-item}.ts`
  - `packages/services/src/stock/{hierarchy.ts,masters.ts,postings.ts,valuation.ts,index.ts}`
  - `packages/services/src/transactions/document-engine.ts` (per-unit cess + slab GST support)
  - Unit & DB RLS/integration tests in `packages/services/src/__tests__/` & `packages/validation/src/__tests__/`
- **Phase 2 (Inventory Masters Management UI):**
  - `apps/app/src/components/masters/{godown-form,stock-unit-form,stock-group-form,stock-category-form}.tsx`
  - `apps/app/src/components/masters/{godown-tree-view,hierarchy-tree-utils}.tsx`
  - `apps/app/src/modules/stock/masters-workspace.tsx`
  - `apps/app/src/app/(shell)/items/actions.ts` & `apps/app/src/app/(shell)/inventory/*/page.tsx`
  - `apps/app/src/lib/report-data.ts` & `apps/app/src/app/(shell)/stock/actions.ts` (report inclusion toggle)
- **Phase 3 (Redesigned Quick Item / Service Form + Full Tax Details):**
  - `apps/app/src/components/masters/quick-item-service-dialog.tsx` (shared redesigned Quick Create modal)
  - `apps/app/src/modules/transactions/components/entry-flow/v3/dialogs/QuickCreateItemDialog.tsx` (thin wrapper / upgraded dialog)
  - `apps/app/src/components/patterns/item-picker.tsx` & `apps/app/src/modules/transactions/entry-flow-form.tsx`
  - `apps/app/src/app/(shell)/vouchers/actions.ts` (`quickCreateItemAction` extended for full GST/tax/unit/godown fields)
  - `apps/app/src/modules/stock/items-screen.tsx`
- **Phase 4 (Basic & Advanced `.xlsx` Template Engine for ALL Masters):**
  - `packages/importers/src/master-catalog.ts` (definitions for all 12+ master/sub-master specs in Basic & Advanced modes)
  - `packages/importers/src/exceljs-templates.ts` (upgrade to 3+ sheets: `Data Entry` with banner/headers/hints/samples/live dropdowns, `Field Guide & Rules`, `Reference Lists`, hidden `_Lookups`)
  - `packages/importers/src/field-mapper.ts` (extend `MappableEntityType` & `ENTITY_TARGET_FIELDS` across all masters)
- **Phase 5 (Universal "Import Everything" Engine & Hub):**
  - `packages/importers/src/topological-sort.ts` (cycle detection + parent-before-child ordering for hierarchical imports)
  - `apps/app/src/app/(shell)/import/actions.ts` (all-master preview, dry-run validation, error `.xlsx`, transactional/idempotent commit, dependency order)
  - `apps/app/src/components/import/{guided-import-wizard,universal-import-dialog}.tsx`
  - `apps/app/src/modules/import/import-hub-screen.tsx` & mount `<UniversalImportDialog>` on Godowns, Units, Stock Groups, Stock Categories, Tax/Rates, Cost/Profit Centres, Parties, Ledgers
  - `packages/i18n/src/messages/{en,hi}.ts` (all new UI strings in `en` + `hi`)
- **Phase 6 (Verification, E2E & Docs):**
  - `packages/importers/src/__tests__/all-masters-roundtrip.test.ts`
  - `apps/app/e2e/launch-masters-import.spec.ts`
  - `docs/masters-inventory/PHASE-SUMMARY.md` & `PRE_MERGE_MASTERS_REPORT.md`
