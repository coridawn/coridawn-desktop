# Masters & Inventory — Shared-File Edit Log & Parallel-Branch Conflict Map

Tracks every planned or executed edit outside `docs/masters-inventory/**`, `packages/importers/**`, `packages/validation/src/masters/**`, `packages/services/src/stock/**`, `apps/app/src/components/masters/**`, and `apps/app/src/modules/stock/**` to ensure zero conflict with `feat/gamification` (`D:\wt-gamify`).

## 1. Standing Isolation Boundary (Zero Gamification Touch)

This branch (`feat/masters-inventory`) will **NEVER** edit:

- `packages/gamification/**`
- `docs/gamification/**`
- `packages/db/migrations/*gamify*`
- `packages/db/src/schema/gamification.ts`
- `apps/app/src/**/gamification/**`, `apps/app/src/app/(shell)/swipe/**`, `apps/app/src/app/dev/gamification/**`, `apps/app/src/modules/gamification/**`, `apps/app/src/modules/settings/play-rewards-settings.tsx`

---

## 2. Measured Parallel-Branch Diff (`main...feat/gamification`)

Command: `git diff --name-only main...feat/gamification` (70 files total on `feat/gamification` as of `899d5f7e`).

### Shared / Root Files Touched by `feat/gamification` vs Planned `feat/masters-inventory` Overlap

| File                                                                                                                            | `feat/gamification` Change                             | `feat/masters-inventory` Planned Change                                                                                                  | Conflict Risk  | Mitigation                                                                                             |
| :------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------- | :------------: | :----------------------------------------------------------------------------------------------------- |
| `packages/contracts/src/index.ts`                                                                                               | `+1` (`export * from "./gamification";`)               | Additive `export * from "./masters-hierarchy";` (Phase 1)                                                                                |    **Low**     | Append cleanly on a separate line; trivial 2-line merge.                                               |
| `packages/db/src/schema/index.ts`                                                                                               | `+1` (`export * from "./gamification";`)               | **None expected** (`item_tax_slab` goes into existing `inventory.ts`, already exported)                                                  |    **None**    | Keep new schema tables inside `inventory.ts`.                                                          |
| `packages/i18n/src/messages/en.ts`                                                                                              | Added `gamification` + `gamification.swipe` namespaces | Additive `masters` / `inventoryHierarchy` / `quickItem` / `universalImport` keys (Phases 2–5)                                            |    **Low**     | Place under distinct top-level namespaces (`masters`, `universalImport`) at bottom of exported object. |
| `packages/i18n/src/messages/hi.ts`                                                                                              | Added Hindi translations for `gamification`            | Additive Hindi translations matching `en.ts`                                                                                             |    **Low**     | Same distinct top-level namespaces.                                                                    |
| `apps/app/src/config/nav-manifest.ts`                                                                                           | Added `settings.play` & `swipe` entries                | Only if any missing master/import route needs nav exposure (Inventory Masters & Import already registered on `fix/production-readiness`) | **Low / None** | Prefer keeping existing routes; if adding, append to inventory group only.                             |
| `apps/app/package.json` & `pnpm-lock.yaml`                                                                                      | Added `@coridawn/gamification`                         | **None** (`exceljs` is already installed in `packages/importers/package.json` on `fix/production-readiness`)                             |    **None**    | Zero new npm dependencies planned.                                                                     |
| `apps/app/src/app/(shell)/layout.tsx`, `app-frame.tsx`, `frame-header.tsx`, `home-view.tsx`, `settings/[[...section]]/page.tsx` | Gamification shell & Home/Settings slots               | **None**                                                                                                                                 |    **None**    | Do not touch shell layout or Home/Settings pages.                                                      |
| `docs/STATE.md`                                                                                                                 | Updated gamification status                            | Only update if blocked/quota-stopped per `AGENTS.md`                                                                                     |    **Low**     | Track Phase 0–6 status in `docs/masters-inventory/` instead.                                           |

---

## 3. Migration Timestamp Allocation (Non-Colliding)

- `feat/gamification` uses `202611260010` – `202611260030` (`202611260010_gamify_foundation.sql`, `202611260020_gamify_economy-v2.sql`, `202611260030_gamify_swipe.sql`).
- `feat/masters-inventory` reserves `202611261010`+ (`202611261010_masters_p1-inventory-hierarchy.sql`, `202611261020_masters_p1-item-tax-and-slabs.sql`, etc.) so filenames never collide.

---

## 4. Shared-File Edit Log (Updated Each Phase)

| #   | File                                                                                                                         | Phase | Change Summary                                                                                  | Risk                     |
| :-- | :--------------------------------------------------------------------------------------------------------------------------- | :---: | :---------------------------------------------------------------------------------------------- | :----------------------- |
| 1   | `packages/contracts/src/index.ts`                                                                                            |  P1   | Append `export * from "./masters-hierarchy";` (+1 line)                                         | Low                      |
| 2   | `packages/db/src/index.ts`                                                                                                   |  P1   | No extra export needed (kept `uqc` in `@coridawn/contracts`)                                    | None                     |
| 3   | `packages/db/src/schema/inventory.ts`                                                                                        |  P1   | Additive hierarchy/tax columns + `itemTaxSlab` table                                            | None (gamify untouched)  |
| 4   | `packages/services/src/transactions/document-engine.ts`                                                                      |  P1   | Additive `cessPerUnitPaise` + `rateSlabs` support                                               | None (gamify untouched)  |
| 5   | `apps/app/src/lib/report-data.ts` & `report-view.tsx`                                                                        |  P2   | Added `includeExcludedGodowns` stock report toggle                                              | None                     |
| 6   | `apps/app/src/app/(shell)/vouchers/actions.ts`                                                                               |  P3   | Extended `InventoryMasters` & `quickCreateItemAction` (tax slabs, cess, container godown guard) | None                     |
| 7   | `packages/importers/src/{field-mapper,smart-template,exceljs-templates,universal-reader,master-catalog,topological-sort}.ts` | P4–P5 | Basic/Advanced multi-tab `.xlsx` templates & 17-entity topological importer                     | None                     |
| 8   | `packages/i18n/src/messages/{en,hi}.ts`                                                                                      |  P5   | Appended `mastersImport` namespace at bottom of `en`/`hi` message objects                       | Low (trivial append)     |
| 9   | `apps/app/src/app/(shell)/import/{actions,universal-master-commits}.ts` & `apps/app/src/components/import/*`                 |  P5   | Wired all 17 masters/vouchers template download, dry-run preview & transactional commit         | None                     |
| 5   | `packages/services/src/stock/hierarchy.ts`                                                                                   |  P4   | Re-export CBIC UQC & hierarchy constants cleanly                                                | None                     |
| 6   | `packages/i18n/src/messages/en.ts`                                                                                           |  P5   | Appended `mastersImport` namespace at bottom of `en`                                            | Low (disjoint namespace) |
| 7   | `packages/i18n/src/messages/hi.ts`                                                                                           |  P5   | Appended `mastersImport` namespace at bottom of `hi`                                            | Low (disjoint namespace) |
| 8   | `apps/app/src/app/(shell)/stock/**`, `items/**`, `reports/**`, `vouchers/actions.ts`, `import/actions.ts`                    | P2–P5 | UI hierarchy views, report exclusion toggle, quick item dialog, universal master import         | None (no gamify overlap) |
| 9   | `apps/app/src/modules/accounts/accounts-screen.tsx`, `parties-screen.tsx`, `cpc/centres-workspace.tsx`                       |  P5   | Contextual `<UniversalImportDialog>` triggers                                                   | None (no gamify overlap) |
