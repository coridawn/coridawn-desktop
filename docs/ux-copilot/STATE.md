# UX / Copilot / GRN Parallel Pipeline State

**Worktree:** `D:\coridawn\coridawn-desktop-ux`
**Integration Branch:** `release/ux-copilot-grn`
**Isolated QA Postgres:** `hisab_qa_0adeb33ec97f_postgres` on `127.0.0.1:54490` (75/75 lane migrations applied; default QA DB untouched)
**Status:** `READY_FOR_MANUAL_UAT`

---

## Track 1: GRN + PO Entry Error & Tabular PO/GRN Selector (`fix/grn-po-selector` -> `release/ux-copilot-grn`) — MERGED (PR #8)

- **PR:** `https://github.com/coridawn/coridawn-desktop/pull/8` (merged into `release/ux-copilot-grn`)

### Root-Cause Diagnosis

1. **Wrong RLS session variable & missing `app` grants on `grn_purchase_order`:**
   - `packages/db/src/index.ts:310-312`: `withTenantTx` sets `set_config('app.company_id', companyId, true)` and `set_config('app.user_id', userId, true)`.
   - `packages/db/migrations/202611200030_v11_phase1-godown-integrity.sql:75-82`: Enables and forces RLS on `grn_purchase_order`, but defines policy `grn_purchase_order_tenant_isolation` using `current_setting('app.current_company_id', true)::uuid` (never set) and omits explicit `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE grn_purchase_order TO "app"`.
   - `packages/services/src/procurement/index.ts:2034-2043`: `createGrn` inserts into `grn_purchase_order` whenever any PO is selected (`linkedPoIds.length > 0`). Standalone GRNs skip this insert and succeed, whereas GRNs with a PO selected fail RLS under non-BYPASSRLS `app` / non-superuser connections (`new row violates row-level security policy for table "grn_purchase_order"`).
2. **GRN Accrual voucher & multi-PO read/write gaps:**
   - `packages/services/src/procurement/index.ts:1986,2176`: `primaryPoId` was computed at line 1986, but line 2176 passed `input.purchaseOrderId || null` to `createAndPostVoucher` instead of `primaryPoId`.
   - `packages/services/src/procurement/index.ts:518,648,1495,1631`: `listPurchaseOrders`, `getPurchaseOrder`, `listGrns`, and `getGrn` did not aggregate `grn_purchase_order` multi-PO links.
3. **PO selection UI & hydration defects in `GrnEditor`:**
   - `apps/app/src/modules/procurement/grn-editor.tsx:884-923`: Used a flat `<Select value="">` without search, filters, or tabular preview instead of Bill entry's `DataGrid` dialog (`apps/app/src/modules/procurement/purchase-bill-match-panel.tsx:1014-1216`).
   - `apps/app/src/modules/procurement/grn-editor.tsx:462-475`: `handleAddPo` returned silently on `!res.ok`, mutated `linkedPoIds` before checking `poLines.length > 0`, and `DRAFT_STORAGE_KEY` omitted `linkedPoIds` / `purchaseOrderId`.

### Changes Landed

- `packages/db/migrations/202612011200_ux_fix-grn-purchase-order-rls.sql`: Additive migration setting `tenant_isolation` policy on `grn_purchase_order` using `app.company_id` + `GRANT SELECT, INSERT, UPDATE, DELETE ... TO "app"`.
- `packages/services/src/procurement/index.ts` & `apps/app/src/app/(shell)/purchases/actions.ts`: Fixed `primaryPoId` accrual voucher linkage, multi-PO hydration in `getGrn` / `listGrns` / `getPurchaseOrder` / `listPurchaseOrders`, and added shared `appendPurchaseOrderSourcesInTx` + `listReceivablePurchaseOrderSources` / `listReceivablePurchaseOrderSourcesAction`.
- `apps/app/src/lib/procurement/autofill.ts`: Shared `toPrefilledGrnLine` mapper and exported `buildGrnLinesFromSources`.
- `apps/app/src/modules/procurement/procurement-source-picker-dialog.tsx`: Extracted shared tabular `ProcurementSourcePickerDialog` (`DataGrid` + `TableFilterBar` search/sort/filter pills + expandable line details + single-supplier lock) supporting `allowedSourceTypes` (`["po"]` for GRN entry, `["po", "grn"]` for Bill entry).
- `apps/app/src/modules/procurement/purchase-bill-match-panel.tsx` & `apps/app/src/modules/procurement/grn-editor.tsx`: Both consume `ProcurementSourcePickerDialog` with zero duplicated picker logic; `GrnEditor` hydrates supplier, lines, pending quantities, rates, godown, and PO links cleanly.

### Gate Results (Track 1)

- `packages/services/src/__tests__/grn-po-regression.test.ts` + `procurement-po-grn.test.ts`: **4/4 passed** (isolated QA DB `127.0.0.1:54490/hisab_qa`, incl. `SET LOCAL ROLE app` RLS verification)
- `apps/app/src/modules/procurement/__tests__/grn-po-autofill.test.ts`: **2/2 passed**
- `pnpm typecheck`: **15/15 packages passed**
- `pnpm lint`: **14/14 packages passed (0 errors)** + `check-colors` OK (1225 files, 0 violations)
- ReUI static anti-pattern check on changed UI files: **0 hits**


---

## Track 2: Non-Blocking Optional-Field Warnings, AI Auto-Fill & Home Quick-Fix Card (`feat/quickfix-recommended-fields` -> `release/ux-copilot-grn`) — MERGED (PR #10)

- **PR:** `https://github.com/coridawn/coridawn-desktop/pull/10` (merged into `release/ux-copilot-grn`)

### Architecture & Changes Landed

1. **Declarative Recommended-Optional Field Engine (`packages/validation`):**
   - `packages/validation/src/recommended-fields.ts` (exported via `packages/validation/src/index.ts`): Declarative `RECOMMENDED_FIELD_REGISTRY` for `company`, `party`, `item`, `voucher`, and `grn`, `evaluateRecommendedFields`, and `applyRecommendedPatchSafe`.
   - `packages/validation/src/indian-formats.ts`: Exported `inferStateCodeFromPin` reusing `PIN2_TO_STATES`.
   - **Hard behavioral guarantee:** `blocking: false`, `canSave: true` — missing recommended fields never block create, save, or post; `applyRecommendedPatchSafe` never silently overwrites non-empty user-entered values and computes exact `undoPatch` deltas.
2. **Tenant-Scoped Quick-Fix Service & Server Actions (`packages/services/src/quick-fix/index.ts`, `apps/app/src/app/(shell)/quick-fix-actions.ts`):**
   - `listHomeQuickFixes`: Evaluates Company Profile, active Parties (with posted voucher historical payment terms inference), active Stock Items (with CBIC HSN/GST deterministic suggestions), and unposted Draft Vouchers inside `withTenantTx`.
   - `suggestAiQuickFixForRecord`: Generates rule + AI-ranked HSN/tax or party suggestions (`provenance`: `"rule" | "history" | "ai"`, confidence score, beginner-friendly reason).
   - `applyQuickFixPatch`: Applies patches via existing `updateParty`, `updateItem`, `company`, or draft `voucher` update paths without overwriting existing user values, with full 1-click Undo support (including exact `NULL` restoration on party fields).
3. **Inline Form Nudges & Home Quick-Fix Card (`apps/app`):**
   - `apps/app/src/components/patterns/recommended-fields-nudge.tsx`: Calm low-intensity `Alert variant="info"` strip with 1-click Auto-fill & Undo wired into `parties-screen.tsx`, `item-editor/components/overview-tab.tsx`, `company-settings-panels.tsx`, `grn-editor.tsx`, and `entry-flow-form.tsx`.
   - `apps/app/src/modules/work/home-quick-fix-card.tsx` & `home-quick-fix-state.ts`, wired into `apps/app/src/app/(shell)/page.tsx` & `home-view.tsx`: Collapsible/dismissible Home Quick-Fix card grouped by entity type with inline fields, 1-click Auto-fill, Ask AI, immediate optimistic resolution, and 1-click Undo.

### Gate Results (Track 2)

- `pnpm --filter @indisoftpro/validation test`: **10/10 passed** (3 files, incl. `recommended-fields.test.ts`)
- `pnpm --filter @indisoftpro/services exec vitest run src/__tests__/quick-fix.test.ts`: **1/1 passed** on isolated QA DB (`127.0.0.1:54490/hisab_qa`)
- `pnpm exec tsx --test "apps/app/src/modules/work/__tests__/quick-fix-card.test.ts"`: **2/2 passed**
- `pnpm typecheck`: **15/15 packages passed**
- `pnpm lint` + `check-colors`: **14/14 packages passed (0 errors)**, `check-colors: OK (1231 files, 0 violations)`
- ReUI static anti-pattern check on new UI files: **0 hits**


---

## Track 3: Background-Learning AI Copilot / Sidekick Personalization (`feat/copilot-background-learning` -> `release/ux-copilot-grn`) — MERGED (PR #12)

- **PR:** `https://github.com/coridawn/coridawn-desktop/pull/12` (merged into `release/ux-copilot-grn`)

### Architecture & Changes Landed

1. **Additive FORCE-RLS Schema & Migration (`packages/db`):**
   - `packages/db/migrations/202612011400_ux_copilot-adaptation-profile.sql` & `packages/db/src/schema/copilot-adaptation.ts` (exported via `packages/db/src/schema/index.ts`):
     - `ai_adaptation_setting`, `ai_adaptation_signal`, and `ai_adaptation_profile` strictly scoped by `(company_id, user_id)` with `FORCE ROW LEVEL SECURITY` (`app.company_id`) and `app` role grants.
2. **Non-Blocking Background Learning Engine (`packages/services/src/ai/adaptation.ts`, `packages/services/src/ai/index.ts`):**
   - `recordAdaptationSignalBackground` (`queueMicrotask` fire-and-forget; zero added latency on save/post paths) + `recordAdaptationSignal` + `computeAdaptationScore` (30-day exponential recency decay + acceptance rate; repeatedly dismissed patterns auto-suppress).
   - PII/UUID/GSTIN redaction (`sanitizeAdaptationText`) and compact `<= 550`-char prompt block builder (`formatAdaptationProfilePromptLines`).
3. **Personalization Integration Across Copilot, Form Autofill & Home Quick-Fix:**
   - `packages/ai/src/sdk/prompt.ts` & `apps/app/src/app/api/assistant/chat/route.ts`: Injects active `LEARNED WORKFLOW ADAPTATION PROFILE` lines into Copilot context (bypassed immediately when paused or reset).
   - `packages/services/src/quick-fix/index.ts` & `apps/app/src/app/api/ai/form-autofill/route.ts`: Feeds high-confidence learned choices into Home Quick-Fix and empty-field form autofills without overwriting user values.
   - `apps/app/src/app/(shell)/parties/actions.ts`, `items/actions.ts`, and `vouchers/flow-actions.ts`: Non-blocking background capture of party terms, TDS sections, item HSN/GST patterns, and voucher rounding habits.
4. **Pause / View / Reset Controls:**
   - `apps/app/src/app/api/assistant/adaptation/route.ts` (`GET`, `PUT`, `POST`, `DELETE`), `apps/app/src/modules/settings/ai-settings.tsx`, and `apps/app/src/components/assistant/ai-memory-dialog.tsx`.

### Gate Results (Track 3)

- `node packages/db/scripts/migrate-lanes.mjs`: applied `202612011400_ux_copilot-adaptation-profile.sql` on isolated QA DB (`127.0.0.1:54490/hisab_qa`)
- `pnpm --filter @indisoftpro/db exec vitest run src/__tests__/rls-meta.test.ts`: **4/4 passed**
- `pnpm --filter @indisoftpro/services exec vitest run src/ai/__tests__/adaptation-learning.test.ts src/__tests__/quick-fix.test.ts`: **3/3 passed** (incl. `SET LOCAL ROLE app` RLS verification)
- `pnpm --filter @indisoftpro/ai test`: **106/106 passed** (7 files)
- `pnpm typecheck`: **15/15 packages passed**
- `pnpm lint` + `check-colors`: **14/14 packages passed (0 errors)**, `check-colors: OK (1234 files, 0 violations)`
- ReUI static anti-pattern check on Track 3 UI files: **0 hits**


---

## Final Integration & UAT Readiness (`release/ux-copilot-grn`)

- **UAT Checklist:** `docs/ux-copilot/UAT_CHECKLIST.md`
- **Track PRs merged into `release/ux-copilot-grn`:**
  - Track 1: PR #8 (`https://github.com/coridawn/coridawn-desktop/pull/8`)
  - Track 2: PR #10 (`https://github.com/coridawn/coridawn-desktop/pull/10`)
  - Track 3: PR #12 (`https://github.com/coridawn/coridawn-desktop/pull/12`)
- **Final Workspace Verification:**
  - `pnpm typecheck`: **15/15 passed**
  - `pnpm lint` + `check-colors`: **14/14 passed (0 errors)**
  - `pnpm build`: **2/2 apps passed (`@indisoftpro/accounts`, `@indisoftpro/app`)**
  - `pnpm --filter @indisoftpro/validation test`: **10/10 passed** (3 files)
  - `pnpm --filter @indisoftpro/ai test`: **106/106 passed** (7 files)
  - `pnpm --filter @indisoftpro/db exec vitest run src/__tests__/rls-meta.test.ts`: **4/4 passed**
  - `apps/app` unit tests (`grn-po-autofill.test.ts`, `quick-fix-card.test.ts`, `form-autofill.test.ts`): **10/10 passed**
  - `@indisoftpro/services` isolated QA DB (`127.0.0.1:54490/hisab_qa`) tests (`grn-po-regression.test.ts`, `procurement-po-grn.test.ts`, `quick-fix.test.ts`, `adaptation-learning.test.ts`): **7/7 passed**
