# Work Hub Mission Decisions (`feat/workhub`)

**Branch:** `feat/workhub` (branched from merged `main` at `ed020dde` / tag `main-pre-workhub`)  
**Created:** 2026-11-26  
**Status:** M0 Initialized (awaiting `GO M1`)

---

## 1. Strategic Pivot & Milestone Order (Value per Cost)

The previous gamification attempt (`feat/gamification` in `D:\wt-gamify`) is archived untouched. This branch builds a leaner, higher-utility product in strict milestone order:

| Milestone | Deliverable                                                                                                                                                                             | Key Gate / Decision                                                                        |
| :-------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- |
| **M0**    | Repo hygiene, dev-overlay fixes, QA DB 60/60 reset, full serial gates, local merge of `fix/production-readiness` into `main`, fresh `feat/workhub` branch                               | STOP & report; wait for `GO M1`                                                            |
| **M1**    | **Duplicate Guard Core** (`packages/services/src/duplicates/`, `pg_advisory_xact_lock`, partial unique indexes post `duplicates:report`, `DuplicateHint`, `POST /api/duplicates/check`) | Deterministic SQL (`pg_trgm` if available else in-process ≤20k), 0 LLM tokens, p95 < 80 ms |
| **M2**    | **Import Review with Inline Fixing** (server dry-run report, virtualized DataGrid inline cell edit + filter chips + bulk actions, idempotent `import_job_id`)                           | 20k rows validated < 10 s; STOP & report with screenshots; wait for `GO M3`                |
| **M3**    | **Stock Master Structure + Dynamic Excel Templates** (built incrementally on `masters-p0..final`)                                                                                       | Dynamic `Lists`/`_meta` workbook, `item_unit_conversion`, round-trip tests                 |
| **M4**    | **Shopify-Grade Polaris v2 Form System** (`FormPage`, `FormCard`, `ContextualSaveBar`, `InlineTable`; pilot on `/items/new` + `/items/[itemId]`, quick create, party/master forms)      | STOP & report with 1440/1024/390 light+dark screenshots; wait for `GO M5`                  |
| **M5**    | **Work Hub Team Board** (`/work` Kanban + List + Peek panel + Owner Team counts view + Home `My day` card + deterministic daily Catch-Up auto-tasks + SSE realtime ≤ 2 s)               | RLS FORCE + RBAC + concurrent drag tests                                                   |
| **M6**    | **Sidekick Pal** (floating non-nosy helper over M1–M5 & Copilot, `assist-registry.ts`, strict field denylist + PII redaction, `ai_assist_log` without content)                          | Local checks first; LLM on click/high confidence                                           |
| **M7**    | **Verified Points, Business Score (0–1000), Badges & Hidden Team Pulse (`TEAM_PULSE_ENABLED=false`)**                                                                                   | Pure engine ported from gamification archive; zero old Play UI ported                      |

---

## 2. Standing Architectural & Engineering Constraints

- **Git & Remotes:** Never push (`AGENTS.md`); commit cleanly at every milestone end, tag `wh-m<N>`, and create `D:\backups\coridawn-wh-m<N>.bundle --all`.
- **Database & Security:** Isolated dev/QA Postgres only (`indisoftpro_test` / `hisab_qa`); `pg_dump` to `D:\backups\` before every migration; strictly additive timestamped lane migrations in `packages/db/migrations/`; `ENABLE + FORCE ROW LEVEL SECURITY` + `GRANT ... TO "app"` + `app:app` non-`BYPASSRLS` cross-tenant IDOR tests on every company table.
- **Duplicate Guard Invariants (M1–M2):**
  - Hard keys enforced inside transaction with `pg_advisory_xact_lock(hash(company, entity, normalizedKey))`.
  - Pre-migration `duplicates:report` required before adding partial unique indexes (`WHERE is_active`) so companies with existing duplicates never fail deploy (queue "Resolve duplicates" flow instead of deleting rows).
  - Soft duplicates require `acknowledgeSimilar: true` + matched IDs, logged to append-only `duplicate_override_log`.
- **UI & Design Tokens:** Polaris v2 look using existing semantic CSS tokens (`globals.css`), `@coridawn/ui` primitives, `Hugeicons` via `@coridawn/ui/components/ui/icons` (with non-chrome fill/duotone isolated), no raw hex, no arbitrary `px`, no `transition-all`, no `asChild`, `en` + `hi` i18n, mobile `390px` zero horizontal overflow, zero console errors, zero Next dev-overlay issues.
- **Reference Screenshots Location:** `docs/design-refs/` does not exist in the repo; existing Shopify/PostHog/ERP design references reside in `docs/reference/shopify/` and `docs/reference/`.

---

## 3. M3 Overlap & Gap Audit (Against Merged `fix/production-readiness` / `masters-p0..final`)

`fix/production-readiness` (merged into `main` at `ed020dde`) already includes `masters-p0` (`4734d3e2`) through `masters-final` (`0e0fbb1f`). (`D:\wt-masters` only holds `masters-p0`.) **M3 will NOT re-implement existing functionality** — it will build only the missing pieces below:

### Already Implemented in `main` (Reuse As-Is)

- `packages/db/src/schema/inventory.ts` & migrations `202611261010` / `202611261020`:
  - `stock_group` (`parent_id`, `parent_name`, `hierarchy_path`, `depth`, `alias`, `is_primary`, `should_quantities_be_added`, `default_hsn_sac`, `default_gst_taxability`, `default_gst_rate`, `default_valuation_method`, `is_active`, `default_cost_centre_id`, `default_profit_centre_id`).
  - `stock_category` (`parent_id`, `parent_name`, `hierarchy_path`, `depth`, `description`, `alias`, `is_active`).
  - `godown` (`parent_id`, `hierarchy_path`, `depth`, `godown_type`, `allow_direct_stock`, `include_in_stock_reports`, `include_in_available_stock`, `rollup_to_parent_reports`, `branch_gstin`, `city`, `pincode`, `manager_name`, `contact_phone`, `is_active`).
  - `unit` (`name`, `symbol`, `uqc`, `is_simple`, `decimal_places`, `base_unit_id`, `secondary_unit_id`, `conversion`, `is_active`) + 45 CBIC UQCs (`packages/contracts/src/masters-hierarchy.ts`).
  - `stock_item` fields: `sku`, `alias`, `brand`, `barcode`, `item_type`, `hsn_sac`, `hsn_description`, `gst_rate`, `gst_supply_type`, `taxability`, `cess_rate`, `cess_per_unit_paise`, `tax_calculation_type`, `tax_inclusive`, `is_tax_inclusive_purchase`, `reverse_charge`, `itc_eligibility`, `reorder_level`, `reorder_qty`, `min_stock_level`, `max_stock_level`, `is_batch_wise`, `track_expiry`, `default_cost_centre_id`, `default_profit_centre_id`, `alternate_unit_id`, `alt_conversion`, `alt_unit_numerator`, `alt_unit_denominator`.
  - `item_tax_slab` table with RLS FORCE.
- `packages/services/src/stock/hierarchy.ts` & `masters.ts`: parent/child cycle detection, descendant `hierarchy_path` cascade updates, group GST/valuation inheritance resolution.
- `packages/importers/src/exceljs-templates.ts` & `master-catalog.ts`: multi-sheet Basic/Advanced ExcelJS export (`Data Entry`, `Field Guide & Rules`, `Reference Lists`, veryHidden `_Lookups`).

### Missing / To Add in M3

1. **Normalized Alternate Unit Conversions Table:** Add `item_unit_conversion(item, alt_unit, base_unit, factor)` (`1 alt = factor × base`, factor > 0, up to 6 decimals, circular/duplicate guards, multiple alternate units per item). Confirm whether posting/stock valuation reports need UI exposure or conversion plumbing (if kernel/valuation changes would be required, report and confirm with founder first).
2. **Hierarchy Refinement:** Lift `MAX_MASTER_HIERARCHY_DEPTH = 6` to unlimited depth, enforce unique sibling names per parent (coordinated with M1 Duplicate Guard), add clean `full_path` helper using `>` separator alongside internal UUID path.
3. **Dynamic Catalog Workbook Spec:** Upgrade ExcelJS templates to match M3 spec (`README`, `Items`, `Stock Groups`, `Stock Categories`, `Units`, `Unit Conversions`, `Godowns`, veryHidden `Lists` with dynamic `=Lists!$A$2:INDEX(...)` named ranges, veryHidden `_meta` signature/version/mode/company-hash with tamper/foreign-template rejection, live `Level` & `Full path` (`>`) formulas on group/category sheets, Excel `COUNTIF` duplicate conditional formatting, catalog-version hash caching, and round-trip edit/import flow through M2's inline review grid).

---

## 4. M1 Duplicate Guard Core Findings & Measurements

- **Pre-migration `duplicates:report` Audit:**
  - `indisoftpro_test`: `5` companies, `duplicateGroupCount: 0` -> `11/11` partial unique indexes activated.
  - `hisab_qa` (`QA_MODE=1`): `31` companies, `duplicateGroupCount: 1` (`unit.symbol` `NOS` in `Stock Tenancy Other 1795697717610` between `Numbers (Nos)` and `Nos (Nos)`) -> `10/11` indexes activated cleanly; `ux_unit_company_norm_symbol_active` recorded as `pending_cleanup` in `duplicate_index_status` without failing migration, surfaced on `/settings/duplicates`.
- **Normalization & Unit Nuance:** `public.norm_dup_key` and `normalizeMasterNameKey` normalize NFKC, Devanagari digits (`०-९` -> `0-9`), `&` -> `and`, `<number> <unit>` joins (`50 kg` -> `50kg`), and strip punctuation, while preserving distinct CBIC unit names (`Numbers` vs `Pieces`) as non-colliding. Standalone unit token equivalence runs only in item similarity (`normalizeDuplicateText`) where size-variant detection (`extractSizeVariantTokens`) classifies `PVC Pipe 20mm` vs `25mm` into `variant_similar` (soft warning).
- **Index Inventory (`202611261910_workhub_m1-duplicate-guard.sql`):**
  - `pg_trgm 1.6` GIN trigram indexes on normalized expressions across `stock_item`, `stock_group`, `stock_category`, `unit`, `godown`, `account`, `cost_centre`, and `profit_centre`.
  - Conditional partial unique indexes (`WHERE is_active` / `!is_archived` / `status = 'active'`) with `duplicate_index_status` telemetry and `duplicate_override_log` guarded by `ENABLE + FORCE ROW LEVEL SECURITY` (`GRANT ... TO "app"`).
- **Verified Warm Latency (`checkDuplicates`, 50 runs on `indisoftpro_test`):** `p50 = 20.2 ms`, `p95 = 25.2 ms` (target budget: `p95 < 80 ms`).

---

## 5. M2 Import Review with Inline Fixing Architecture

- **Dry-Run 5-Bucket Classifier (`packages/services/src/duplicates/import-review.ts`):**
  - Preloads active existing records for the company once per review call (`withTenantTx`), builds `O(1)` normalized hard-key/soft-key Maps plus a frequency-bounded token/trigram inverted index (`cap <= 12` candidate comparisons per row) instead of `O(N × M)` pairwise scanning.
  - Classifies up to 25,000 rows deterministically into `ready`, `exact_duplicate_existing`, `duplicate_in_file`, `similar_existing`, and `invalid`, with single-row re-validation (`revalidateImportRow`) on inline edits.
- **Virtualized Review DataGrid (`ImportReviewGrid` + `useVirtualizer`):**
  - Reuses existing `@tanstack/react-table` and `@tanstack/react-virtual` (`packages/ui/src/hooks/use-virtualizer.ts`, zero new npm dependencies) inside `GuidedImportWizard` Step 4.
  - Provides bucket filter chips, `"Show only rows needing attention"` toggle, keyboard-friendly inline editing (`Enter` commits & re-validates, `Tab` moves next, `Escape` reverts), per-row/bulk resolution actions (never permitting `create_anyway` on hard blocks), and ExcelJS issues download (`generateImportErrorReportXlsx`).
- **Idempotent Authoritative Commit & Undo:**
  - `commitUniversalImportAction` hashes `importJobId` into `import_job.source_hash` so duplicate submits return an idempotent replay, re-enforces M1 hard blocks server-side via `enforceDuplicatesInTx`, records soft-ack overrides to `duplicate_override_log`, and preserves existing `rollbackImportJobAction` undo metadata.

---

## 6. M3 Stock Master Structure, Kernel Guardrail & Dynamic Excel Workbooks

- **Schema & Alternate-Unit Model (`202611262100_workhub_m3-item-unit-conversions.sql`):**
  - Added normalized `item_unit_conversion(id, company_id, item_id, alt_unit_id, base_unit_id, factor, sort_order)` with `ENABLE + FORCE ROW LEVEL SECURITY`, `GRANT SELECT, INSERT, UPDATE, DELETE TO "app"`, `CHECK (factor > 0)` with `numeric(18,6)` precision, `CHECK (alt_unit_id <> base_unit_id)`, and `UNIQUE (company_id, item_id, alt_unit_id)`.
  - Explicit direction: `1 alt_unit = factor × base_unit` (up to 6 decimals), validated by pure `validateItemUnitConversions` alongside `convertAltToBaseQty` / `convertBaseToAltQty` (`decimal.js`, zero floats).
- **Hierarchy Refinement (`packages/contracts` + `packages/services/src/stock/masters.ts`):**
  - Lifted default `MAX_MASTER_HIERARCHY_DEPTH` to unlimited depth while preserving optional explicit max-depth checks and self/ancestor/descendant cycle detection.
  - Added shared `buildFullPathMap` / `buildFullHierarchyPath` / `parseHierarchyPathSegments` using `" > "` separator (`fullPath` exposed on `StockGroupRow`, `StockCategoryRow`, and `GodownRow`), with audited parent moves in `audit_log`.
- **Kernel Guardrail Verification (No Kernel/Valuation Edits):**
  - Audited `packages/kernel/src/**`, `packages/services/src/stock/postings.ts`, `packages/services/src/stock/valuation.ts`, and `packages/db/src/schema/inventory.ts`.
  - Finding: `voucher_stock_line`, `stock_movement`, `stock/postings.ts`, and `stock/valuation.ts` store and value stock strictly in base `quantity` / `unit_symbol` without alternate-unit conversion columns or line-level conversion arithmetic (`convertAltQtyToPrimary` exists only as a pure math helper in `packages/contracts/src/hierarchy-utils.ts`).
  - Decision: M3 delivers `item_unit_conversion` storage, validation, UI, and Excel round-trip cleanly without altering accounting or inventory valuation kernel semantics; voucher line alternate-unit conversion remains an explicit future step pending founder sign-off.
- **M3 Measurements & Legacy Gate Alignment:**
  - `@coridawn/importers` ExcelJS dynamic workbook benchmark: cold Basic ~`1.20s`, cold Advanced ~`1.05s`, cacheHit verified, full export->edit->verify->map round-trip ~`3.72s`.
  - M3 Next.js client chunk baseline (`apps/app/.next/static/chunks`): `177` JS chunks, `2362.9 KB` total gzipped.
  - Resolved 5 pre-M3 legacy/M1 suite interactions cleanly without weakening M1 duplicate guards: updated 3 legacy unit test setups (`master-delete-guards`, `stock-tenancy`, `stock-valuation`) that duplicated seeded `"Numbers"`/`"Box"` units, added `normalizePartyLegalNameKey` for corporate legal-suffix deduplication (`Pvt. Ltd.` vs `Limited`), updated `charges-tdstcs-landed-cost.test.ts:140` per M1 `& -> " and "` rule, and added deterministic `ORDER BY` in `golden-tax.test.ts:56`.

---

## 7. M4 — Polaris v2 Form System, Item Editor Pilot & Master Form Rollout

- **Reusable Polaris v2 Primitives (`packages/ui/src/components/ui/`):**
  - Added `form-page.tsx` (`FormPage`, `FormPageHeader` with `backAction` slot and anchor fallback, `FormPageGrid`, `FormPageMain`, `FormPageAside` with single 2-column responsive layout `grid-cols-1 lg:grid-cols-[minmax(0,1fr)_20rem]`).
  - Added `form-card.tsx` (`FormCard`, `FormCardHeader`, `FormCardBody`, `FormCardFooter`, `FormCardCollapsible` over Base UI `Collapsible`).
  - Added `contextual-save-bar.tsx` (`ContextualSaveBar` with `Cmd/Ctrl+S` save binding, `beforeunload` dirty guard, inline `Alert` Retry, `role="status"` live announcements).
  - Added `inline-table.tsx` (`InlineTable` over `@coridawn/ui` `Table` with horizontal scroll container for 390px viewports and structured empty-state CTA).
  - Exported shared `buildHierarchicalOptions` in `hierarchical-combobox.tsx`.
- **Stock Item Pilot & Rollout:**
  - Extended `itemFormSchema` / `ItemFormData` (`packages/contracts/src/item-registry.ts`) with `itemUnitConversionFormRowSchema` (`unitConversions`) so alternate-unit packaging ratios persist cleanly through `item-context.tsx` -> `saveItemAction`.
  - Refactored `/items/new` and `/items/[itemId]?edit=true` (`ItemEditorMain`, `OverviewTab`, `RightGuidePanel`, `MasterPickerCombobox`) onto `FormPage` + `FormCard` + `ContextualSaveBar` + `InlineTable` + `HierarchicalCombobox` (`pathSeparator=" > "`), plus collapsible Packed Dimensions and Additional GST & Compliance sections.
  - Rolled out `FormCard` / `FormCardCollapsible` / `HierarchicalCombobox` to `QuickItemServiceDialog`, `StockGroupForm`, `StockCategoryForm`, `GodownForm`, `StockUnitForm`, `MastersWorkspace` hierarchy columns (`fullPath`), and `EditPartyDialog` (`parties-screen.tsx`).
- **Visual Design QA & Client Bundle Measurement:**
  - **Polish Pass #1:** Replaced invalid `Button` `outline` variants + `nativeButton` props on `MasterPickerCombobox` with valid `@coridawn/ui` props, switched `Live summary` / `Inventory` borders to semantic tokens, and fixed mobile card overflow at 390px.
  - **Polish Pass #2:** Upgraded `MasterPickerCombobox` `<PopoverTrigger>` to use `selectTriggerVariants` + `selectTriggerIconClassName` directly (matching `HierarchicalCombobox` / `SelectTrigger` borders, dark mode surface, and right-aligned chevron), updated `Live summary` empty group fallback from `"Primary"` to `"Not selected"`, and fixed 2 ReUI `space-y-*` check hits.
  - **Client JS Gzip Delta:** `apps/app/.next/static/chunks` measured `177` JS chunks (`8144.3 KB` raw / `2366.1 KB` gzipped vs `wh-m3` `2362.9 KB` gzipped = `+3.2 KB` total gzipped delta across all chunks).

---

## 8. Pre-M5 — Light-Mode-Only Decision & Dark Theme Removal

- **Product Decision:** Coridawn is strictly **light-theme only** for the foreseeable future (`color-scheme: light` locked on `:root`, zero user-facing theme toggle, zero `.dark` runtime CSS variable blocks). The dark charcoal left navigation rail (`surface="dark"` on `primary-sidebar.tsx`, `section-sidebar.tsx`, and `star-toggle.tsx`) is an intentional light-mode navigation chrome element and is retained.
- **Removed Plumbing & Tokens:**
  - Removed `theme.toggle` command-palette action (`nav-manifest.ts`, `command-palette.tsx`).
  - Removed `@custom-variant dark` and both `.dark { ... }` CSS override blocks from `packages/ui/src/styles/globals.css`, `html.dark[data-contrast="high"]` selectors from `apps/app/src/app/globals.css`, `.dark` print selector from `packages/ui/src/styles/print.css`, and runtime `.dark` chart theme generation from `packages/ui/src/components/ui/chart.tsx` (`ChartPaletteStudio` and `chart-palette.test.ts` updated for light-card verification).
  - Cleaned `dark:*` utilities from `apps/app`, `apps/accounts`, and `@coridawn/ui` primitives; updated M1/M2/M4 Playwright specs to test light mode (desktop 1440/1024 + mobile 390px).

## 9. M5 — Work Hub (`wh-m5`)

- **Shared SSE Realtime Hub (`apps/app/src/lib/work-realtime-hub.ts`):** `GET /api/work/stream` (`runtime = "nodejs"`) runs a single shared poller per active company (`1500ms` interval, `15s` keepalive, automatic teardown at 0 subscribers) backed by `work_task_event.seq` (`Last-Event-ID` catch-up + local `notifyCompanyWorkEvent` push). Two-tab Owner -> Staff card status propagation measured at `376ms` in Playwright (`<= 2000ms` target).
- **RLS & Member Roster:** Because `membership` RLS isolates non-BYPASSRLS `app` role rows by `user_id = current_setting('app.user_id', true)`, added `work_hub_company_members(uuid)` (`SECURITY DEFINER`) checking `app.company_id` + caller membership so assignees/team views work without weakening RLS.
- **Privacy &RBAC:** Auto-task `source_ref` stores entity IDs/types/routes with zero monetary figures (`detectDuplicateChargeCandidates` returns voucher refs + counts only). Viewer/CA auditor are read-only; staff can create and move own/assigned/unassigned tasks; owner/admin have full management, routing rules, and Team counts summary.
- **Bundle Impact:** Total client JS chunks in `apps/app/.next/static/chunks`: `180` files, `8185.3 KB` raw / `2377.1 KB` gzipped (`+11.3 KB` gzipped vs `wh-light-only` `2365.8 KB`, well within `<= 40 KB` per route).

## 10. M6 — Sidekick Pal (`wh-m6`)

- **Two-Tier Field Assist:** Local deterministic checks (M1 `checkDuplicatesInTx` + `HSN_DIRECTORY` matching in `packages/ai/src/assist-registry.ts`, zero LLM tokens) run first on `[data-assist-field]` inputs (`item.*`, `party.*`). Optional hosted fast-model drafts run ONLY on explicit click or `helpful` mode, behind PII redaction (`redactPiiForAssist`), SHA-256 `(companyId, fieldKey, redactedValue)` cache, `2500ms` abort timeout, and `createAiConfigStore().reserveHostedCall`.
- **Hard Privacy & Security Denylist:** `isFieldDenylisted` blocks password, secret, OTP, token, API key, bank/IFSC/account, PAN, Aadhaar, and HTML `type="password"` inputs before touching cache, model caller, or logs. `ai_assist_log` has no raw content column (`input_hash` SHA-256 only).
- **Non-Intrusive Floating UI:** `SidekickPal` docks at `bottom-5 right-5`, shifts clear of bottom bars, hides on `/settings*` and open dialogs/menus, provides `Use it + Undo`, `Not now`, `Don't suggest this again`, `Hide for session`, and `Off | Quiet | Helpful`, while leaving M1 `DuplicateHint` active even when Pal is `off`.
- **Bundle Impact:** Total client JS chunks in `apps/app/.next/static/chunks`: `180` files, `8199.3 KB` raw / `2381.3 KB` gzipped (`+4.2 KB` gzipped vs `wh-m5` `2377.1 KB`, well within `<= 40 KB` per route).

## 11. M7 — Business Score, Verified XP, Badges & Team Pulse (`wh-m7`)

- **Selective Pure Ports (`packages/services/src/work-score/`):** Ported only the deterministic 0–1000 Business Health Score (`config.ts`, `pillars.ts`, `score.ts`, `health-score-pure.test.ts` — 7/7 tests including 75 fast-check property runs) and cumulative XP level curve (`levelForTotalXp` / `progressForWorkXp`) from `gamify-p10-final`. Explicitly left out perks, points store, redemptions, loot boxes, and previous gamification UI.
- **Business Score Semantics:** Excludes the `gst_record` pillar (`not_applicable`) for unregistered/composition companies (`36/36/28` re-weighting), enforces `"building"` (`Building history`) below 30 days / 3 posted events, caches snapshots for 10m in `work_health_snapshot`, and always displays `HEALTH_SCORE_EXPLAINER` (_"An operational health indicator computed from your records in Coridawn. It is not a credit score, tax opinion, or audit."_).
- **Verified-Only XP & Badges:** `awardVerifiedXp` writes idempotently (`UNIQUE (company_id, user_id, event_key)`) with a hard **300 XP/day IST cap** across 6 verified source types, wired into Work Hub completion (`task_done:${taskId}`). Evaluates 12 rule-based badges cleanly (`work_badge_award`). Users can hide XP/badges anytime via `work_score_pref.show_xp_ui`.
- **Team Pulse Flag OFF:** `TEAM_PULSE_ENABLED` defaults to `false`; `/api/work/pulse` returns HTTP `404` when OFF and the Team Pulse tab stays unmounted. When enabled, Team Pulse renders opted-in (`pulse_opt_in = true`) members' verified weekly/monthly counts & XP with zero financial figures.
- **Bundle Impact:** Total client JS chunks in `apps/app/.next/static/chunks`: `180` files, `8221 KB` raw / `2387.1 KB` gzipped (`+5.8 KB` gzipped vs `wh-m6` `2381.3 KB`; total Work Hub delta `+21.3 KB` vs `wh-light-only` `2365.8 KB`).

## 12. M8 — Stock Item & Inventory Architecture Hardening (`wh-m8`)

- **Single Canonical Field Contract & Mapper (`packages/contracts/src/item-form-mapper.ts`, `packages/contracts/src/reorder-engine.ts`):** Replaced split create/edit conversion logic with pure bidirectional mappers (`mapStockItemRecordToFormData`, `mapFormDataToItemSavePayload`, `summarizeOpeningStockRows`, `computeBatchExpiryStatus`) and pure decimal.js replenishment logic (`validateReorderPolicy`, `computeReorderSuggestion`), shared across forms, server actions, detail pages, stock tables, Work Hub auto-tasks, and ExcelJS templates.
- **100% Create <-> Edit <-> View Hydration Parity & STALE_DATA Fix:** Added `HYDRATE_FROM_SERVER` reducer action in `item-reducer.ts` and updated `item-context.tsx` to re-hydrate server snapshot + `version` + `openingBalances` after every save, eliminating `STALE_DATA` on consecutive edits without page reload. Routed `/items` row `Edit details` directly to `/items/[itemId]?edit=true` instead of truncated drawer state, and guarded `updateItem` (`packages/services/src/stock/masters.ts`) so `undefined` optional fields preserve stored values instead of nullifying them.
- **Branch Modeling & Opening Stock Distribution (`stock_opening` + `stock_item`):** In live Postgres, branch hierarchy is modeled via `godown` container parents (`allow_direct_stock = false`) and `godown.branch_gstin` rather than a separate registration table; migration `202611270400_workhub_m8-stock-sync-reorder.sql` adds `branch_gstin_id`, `branch_label` on `stock_opening`, `manufacturing_date` on `stock_movement`, and `reorder_min_order_qty`, `reorder_max_order_qty`, `shelf_life_days`, `expiry_alert_days`, `opening_date` on `stock_item`. `OpeningStockDistributionCard` enforces active direct-stock godowns, auto-computes `expiry = mfg + shelfLifeDays`, computes `decimal.js` weighted-average rate and total value, locks editing when `usageCount > 0`, and keeps Stock-to-GL `diff=0.00` without modifying `packages/kernel/**`.
- **FEFO Batch & Expiry Sync:** `listBatchExpirySummary` (`valuation.ts`), `ItemBatchGrid` (`/items/[itemId]`), and `/inventory/batches` share FEFO ordering (`expiry_date ASC NULLS LAST`) with `Branch`, `Godown`, `Batch`, `Mfg date`, `Expiry date`, `Remaining qty`, `Value`, and `Healthy` / `Expiring in Xd` / `Expired` / `No expiry` badges driven by `item.expiryAlertDays`.
- **Reorder Suggested Order Engine, Work Hub & ExcelJS 39-Column Sync:** Upgraded `/stock` Low Stock tab with `Min / Max order`, server-computed `suggestedOrderQty`, `Cap exceeded` badge, `altUnitHint`, inline `Adjust reorder` dialog (`updateItemReorderPolicyAction`), and prefilled `Create PO` link; upgraded Work Hub `low_stock_item` auto-tasks to include `computeReorderSuggestion` qty while keeping zero financial figures in `sourceRef`; expanded Dynamic ExcelJS Advanced workbook from 33 -> 39 columns with `Max >= Min` and `Expiry >= Mfg` validations + round-trip importer support.

### M8 Field-by-Field Sync Matrix

| Field / Concept           | DB Column(s) (`packages/db`)                                                                                                        | Contract (`packages/contracts`)                                                        | Create/Edit UI (`OverviewTab` / `InventoryTab`)                           | View & Report Sync (`/items/[id]`, `/stock`, `/batches`)                                          | Quick Create & ExcelJS (39-col)               |
| :------------------------ | :---------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------- | :------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------ | :-------------------------------------------- |
| SKU / Alias / Description | `stock_item.sku`, `alias`, `description`                                                                                            | `sku`, `alias`, `description`                                                          | `#card-identity` inputs (`#item-sku`, `#item-alias`, `#item-description`) | View subtitle, Description card, Items table                                                      | QuickCreate + Cols 13, 14, 33                 |
| Default Godown / MRP      | `default_godown_id`, `mrp`                                                                                                          | `defaultGodownId`, `mrp`                                                               | `#card-pricing` (`#item-mrp`, `#item-default-godown`)                     | Valuation summary & stock location default                                                        | QuickCreate + Col 32                          |
| Opening Stock Split       | `stock_opening.{branch_gstin_id, branch_label, godown_id, batch_name, mfg_date, expiry_date, qty, rate}` + `stock_item.{opening_*}` | `openingDate`, `openingBalances[]`, `openingQuantity`, `openingRate`, `openingValue`   | `OpeningStockDistributionCard` (`InlineTable`, `usageCount > 0` lock)     | Godown grid, Movements timeline, Valuation card                                                   | QuickCreate `openingRows` + Cols 10–12, 37–39 |
| Batch & Expiry Policy     | `is_batch_wise`, `track_expiry`, `shelf_life_days`, `expiry_alert_days`                                                             | `isBatchWise`, `trackExpiry`, `shelfLifeDays`, `expiryAlertDays`                       | `InventoryTab` `#card-batch-expiry` + auto-expiry in Opening rows         | `ItemBatchGrid` FEFO + `/inventory/batches` status badges                                         | QuickCreate + Cols 23, 24, 35, 36             |
| Reorder & Replenishment   | `reorder_level`, `reorder_min_order_qty`, `reorder_max_order_qty`, `min_stock_level`, `max_stock_level`                             | `reorderLevel`, `reorderMinOrderQty`, `reorderMaxOrderQty`, `computeReorderSuggestion` | `InventoryTab` `#card-reorder-policy` live suggestion preview             | Detail Right Rail + `Create PO`, `/stock` Low Stock + `Adjust reorder`, Work Hub `low_stock_item` | QuickCreate + Cols 21, 22, 34                 |

## 13. Pre-Polish Prep (`wh-polish-prep`)

- **Sidekick Pal Disabled by Default:** Gated Sidekick Pal (`M6`) behind `SIDEKICK_PAL_ENABLED` / `NEXT_PUBLIC_SIDEKICK_PAL_ENABLED` (defaulting to OFF, i.e., active only when `=== "true"`). Unmounted `<SidekickPal />` in `app-frame.tsx`, hid the Sidekick Pal settings card and skipped its `/api/assistant/pal` fetch in `ai-settings.tsx`, and returned HTTP `404` on `GET`/`PUT`/`POST /api/assistant/pal` when disabled. Applied M6 migration (`202611270200_workhub_m6-sidekick-pal.sql`) and RLS policies remain untouched (`qa:doctor` 66/66), and M1 inline `DuplicateHint` + main Copilot (`Ctrl+/`) remain intact.
- **Unified `/dev/ui` Polish Workbench:** Replaced legacy gallery clutter with a single-place founder workbench at `/dev/ui` (strictly dev/QA-only, returning `404` in production) showcasing live imported `@coridawn/ui` and app components (`DataGrid`, `InlineTable`, `Dialog`/`Sheet`, `FormPage`/`FormCard`/`ContextualSaveBar`, form controls with error/disabled/helper states, `Alert`/`DuplicateHint`/toasts, `Badge`/`Button`/`DropdownMenu`/`Skeleton`, `ProgressRing`/`XpBar`/`StreakFlame`/`WorkBadgeMedal`, `ChartPaletteStudio`, and `EmailPreviewStudio`).

## 14. Global Unified 52px Top Bar, 4 Header Archetypes & Floating Save Bar (`wh-header-overhaul`)

- **Single 52px Scroll-Aware Top Bar (`packages/ui/src/components/ui/page-top-bar.tsx`, `apps/app/src/components/shell/app-frame.tsx`, `frame-header.tsx`):** Added `PageTopBarProvider` (with framework-agnostic `LinkComponent` injection from `apps/app` so `@coridawn/ui` stays free of `next/link` coupling) and wired `AppFrameMainContainer` scroll tracking (`scrollTop > 4`) to drive transparent/borderless at-top vs. frosted hairline scrolled state (`min-h-top-bar` / `52px`). Reorganized `FrameHeader` into Left (mobile drawer trigger + DOM-portaled page back/title or `[data-breadcrumb-switcher]` breadcrumb + `StarToggle`), Center (centered floating `ContextualSaveBar`), and Right (DOM-portaled page action cluster + `TopBarPrevNextStepper` + `DemoHeaderControls` + quiet `[data-ai-trigger]`), eliminating duplicate Top Bar Bell and Shortcuts buttons while keeping `PrimarySidebar` Search (`Ctrl K`), Company Switcher, Settings, and `AlertsPopover` intact.
- **Floating Inverse Dark `ContextualSaveBar` (`packages/ui/src/components/ui/contextual-save-bar.tsx`, `globals.css`):** Rebuilt as a zero-layout-shift centered pill (`bg-invert`, `border-invert-border`, `shadow-floating-pill`) using pure semantic tokens (`--invert-hover`, `--invert-muted`, `--invert-border`, `--top-bar-h`). Clean state renders zero chrome; dirty/saving/error state registers `isSaveBarActive` so `FormPageHeader` and `PageHeader` automatically yield any redundant static `Save` CTA. Active save button uses built-in `<Spinner />` (zero static `"Saving..."` copy) alongside `Cmd/Ctrl+S`, `beforeunload`, `Discard`, and compact inline error `Retry`.
- **Four Canonical Header Archetypes & Global Rollout:** Upgraded `PageHeader` (`@coridawn/ui/components/patterns/page-header`), `FormPageHeader` (`@coridawn/ui/components/ui/form-page`), `FilterPillBar` (`@coridawn/ui/components/patterns/filter-pill-bar`), and `SceneHeader` (`apps/app/src/components/shell/scene-header.tsx`) to support `index`, `analytics` (inline Top Bar Left title + metadata + borderless `FilterPillBar`), `form` (`< Back` pill in Top Bar Left + `inlineActions` opposite title), and `detail` (`< Back` + action pills + `TopBarPrevNextStepper`). Migrated custom headers across `/items/new`, `/items/[itemId]`, `RightGuidePanel` (removed duplicate passive Status pill & matched `FormCard`), `/analytics`, `/analytics/live`, `/reports/[report]`, `/dashboard`, `/vouchers/[id]`, `PartyProfile`, `SalesOrderDetail`, `/work`, `EntriesGrid`, `/settings`, and `/accounting/cost-centres`, plus added an interactive **`Headers & Top Bars`** section to `/dev/ui`.
- **Bundle & Verification Notes:**
  - Client JS chunks (`apps/app/.next/static/chunks`): `185` files, `8303.9 KB` raw / `2415.8 KB` gzipped (`+28.7 KB` gzipped vs `wh-m7` `2387.1 KB`, including the `/dev/ui` workbench showcase and `PageTopBarProvider`).
  - **Updated E2E Selector:** `apps/app/e2e/nav-secondary-sidebar.spec.ts` line 130 updated from `/\/$/` to `/(?:\/|\/c\/[^/]+)$/` to match company-scoped Home URL `/c/dev-enterprises` after sidebar click.

## 15. Wave 1 (`wh-u1`) — Fluid Page Transitions, Shopify Filter Pill System & PO/GRN DataGrid Picker

- **Next.js 16.4.6 `viewTransition` Flag Note:** Verified `node_modules/next` `ExperimentalConfig` in Next.js `16.4.6` does **not** expose `experimental.viewTransition` (produces `TS2353`), while React `19.3.1` exports `React.ViewTransition`. Implemented `<PageTransitionShell>` (`apps/app/src/components/shell/page-transition-shell.tsx`) inside `AppFrameMainContainer` combining React `ViewTransition` feature detection (`view-transition-name: page-content`) with pathname-keyed `.page-content-enter` (`150ms cubic-bezier(0.22, 1, 0.36, 1)` + `@media (prefers-reduced-motion: reduce)`) so inner content cross-fades cleanly without remounting `PrimarySidebar`, `SectionSidebar`, `FrameHeader`, or `AiPanel`.
- **Shopify Modal & Reusable Filter Pill System:** Extended `DialogPopup` with semantic `size` (`sm`/`md`/`lg`/`xl`/`full`) replacing arbitrary `max-w-[36rem]`, added sticky `DialogToolbar` + `DialogFooter` `summary` slot, created `TableFilterBar` / `FilterPill` / `SortPopoverPill` (`packages/ui/src/components/patterns/table-filter-bar.tsx`), upgraded `DataToolbar` Sort to a Polaris radio popover, and enabled Status/Date/Value filter pills on `PurchaseOrdersGrid` and `GrnsGrid`.
- **PO / GRN Import Modal DataGrid:** Enriched `listBillableProcurementSources` (`updatedAt`, `orderedQtyTotal`, `receivedQtyTotal`, `billedQtyTotal`, `godownNames`, `godownName`, `batchName`, `expiryDate`) and rebuilt `PurchaseBillMatchPanel` on TanStack Table v9 `DataGrid` with expandable line-detail rows, multi-select checkboxes + single-supplier lock tooltip, PO/GRN progress bars, `TableFilterBar` pills, `<Skeleton />` loading, Retry Alert, live footer summary, and `<Spinner />` Apply CTA.

---

## 16. Wave 2 (`wh-u2`) — Batch Mfg/Expiry, Shelf-Life FEFO & Per-Line Leaf Godowns

- **Zero-Kernel Persistence (`packages/services/src/transactions/index.ts`):** `packages/kernel/**` was kept untouched. Additive `manufacturing_date` and `expiry_date` columns on `grn_line` and `voucher_stock_line` (migration `202611280100_workhub_u2-line-batch-dates.sql` with `expiry >= mfg` CHECK constraints) are persisted inside the same `withTenantTx` transaction via `syncVoucherStockLineDatesInTx`, matching lines deterministically by `(stockItemId, godownId, batchName, quantity)` via `findMatchingStockSourceIndex` so multi-batch same-item lines never cross-assign dates or godowns by UUID order.
- **Shelf-Life Auto-Suggest & Validation (`packages/services/src/stock/batch-utils.ts`):** Pure UTC calendar helper `suggestExpiryFromMfg` computes initial `expiryDate` from `shelfLifeDays` on Mfg Date change without timezone drift, while `isExpiryBeforeMfg` and backend service guards enforce `expiryDate >= manufacturingDate` across GRN, Purchase, and Sale flows.
- **FEFO Batch Picker & Per-Line Leaf Godowns:** `GodownPicker` renders `HierarchicalCombobox` (`selectableBranches={false}`, container `allowDirectStock = false` branches disabled as selectable targets) across Voucher lines, PO lines, and GRN lines; header godown changes only cascade to non-`godownOverridden` lines; outward flows (`sale`, `purchase-return`) expose `FefoBatchPicker` ordered by earliest expiry (`listFefoBatchesForItemAction`) with live quantities and status badges.

---

## 17. Wave 3 (wh-u3) — Ledger Report & Chart of Accounts Report Redesign

- **CoA Recursive Rollup Engine (`packages/services/src/reports/coa-tree.ts`):** Exposed `buildCoaTreeWithRollups` via pure client-safe subpath `./reports/coa-tree` separating 5 canonical root buckets (`assets`, `liabilities`, `equity`, `income`, `expenses`), rolling up Opening, Period Debit, Period Credit, and Closing balances in `decimal.js` across arbitrarily nested groups without floating-point drift, and reconciling Closing Dr/Cr to `0.00` variance against `getTrialBalance`.
- **Ledger Report Redesign (`apps/app/src/modules/reports/ledger-report-view.tsx`):** Added searchable Account `EntityCombobox`, Print action, 4 KPI cards (`Opening balance`, `Total debit`, `Total credit`, `Closing balance`), Polaris `TableFilterBar` (`Voucher type`, `Side (Dr/Cr)`, `Min amount`, search), TanStack Table v9 `DataGrid` + `DataGridTableFootRow` with Dr/Cr badges and running balance, and empty-state CTAs.
- **Chart of Accounts Tree Report (`coa-summary-strip.tsx`, `coa-tree-table.tsx`, `accounts-screen.tsx`):** Added `/reports/chart-of-accounts` and wired the 5-card summary strip + `role="treegrid"` CoA hierarchy across `/accounts`, `/books/accounts`, `/money/chart-of-accounts`, and `/reports/chart-of-accounts` with keyboard navigation (`ArrowDown`/`ArrowUp`/`ArrowRight`/`ArrowLeft`/`Enter`), search auto-expanding ancestors, zero-balance toggle, Trial Balance variance badge, and bilingual `en`+`hi` `workhubReports` keys.
- **Zero Kernel Edits:** Implemented purely in reports/services/UI without modifying `packages/kernel/**`.

---

## 18. Wave 4 (wh-u4) — Paid-Plan Custom Document Types & 3-Step @dnd-kit Grid Wizard

- **Paid-Plan Entitlement & HTTP 403 Gating (`packages/config/src/plans.ts`, `packages/services/src/billing/entitlements.ts`):** Added `"custom_document_types"` feature key (enabled on active paid `pro` and `scale` plans; disabled on `starter`, `growth`, and free/trial windows). Exported `EntitlementError` (status 403, `code: "PLAN_UPGRADE_REQUIRED"`), `checkCustomDocumentTypesEntitlement`, and `assertCustomDocumentTypesEntitled`. All `/api/custom-document-types/**` routes return HTTP 403 with `upgradeUrl: "/billing/plans"` for free/trial/starter workspaces, while UI routes render `UpgradeGate`.
- **Database & RLS (`packages/db/migrations/202611280200_workhub_u4-custom-document-types.sql`):** Created `custom_document_type` with `ENABLE + FORCE ROW LEVEL SECURITY`, `tenant_isolation` policy, and `"app"` role grants, plus additive nullable `voucher.custom_document_type_id` and `voucher.custom_fields_json`. Applied to dev and QA (`68/68` lane migrations; `146/146` company tables verified by `pnpm qa:doctor`). Compact `pg_dump -Fc` backups taken in `D:/backups/`.
- **Service, Double-Entry Posting & Runtime Validation (`packages/services/src/custom-document-types/`):** Added pure client-safe Zod schemas (`./custom-document-types/schema`) with 3 starter templates (including **Petty Cash Voucher** `PCV`), runtime field validator `buildCustomFieldValuesValidator`, CRUD service, and `postCustomDocumentVoucher` posting balanced vouchers through `@coridawn/kernel` `createAndPostVoucher` inside `withTenantTx` without editing `packages/kernel/**`.
- **3-Step @dnd-kit 12-Col Wizard & Runtime Rendering:** Implemented `/settings/document-types` (`new`, `[id]/edit`), `@dnd-kit/core` + `@dnd-kit/sortable` 12-column grid builder with column span toggles (`4`/`6`/`8`/`12`) and live preview, `/vouchers/new` custom launcher, `/vouchers/custom/[code]/new`, custom fields panels on `/vouchers/[id]` and `/vouchers/[id]/print`, and `en`+`hi` `workhubCustomDocs` translations.
