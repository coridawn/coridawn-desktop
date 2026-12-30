# Masters, Hierarchical Inventory & Universal Import — Pre-Merge Report

**Branch:** `fix/production-readiness` (incorporates `masters-p0` through `masters-final`)
**Target:** Safe merge alongside `feat/gamification` (`D:\wt-gamify`) into `main`.

## 1. Zero Gamification Conflict Verification

- **Zero edits** made to `packages/gamification/**`, `docs/gamification/**`, `*gamify*` migrations, `/swipe`, `/dev/gamification`, `play-rewards-settings.tsx`, `app-frame.tsx`, `frame-header.tsx`, `home-view.tsx`, or root shell layout.
- Additive shared files touched (`packages/contracts/src/index.ts`, `packages/i18n/src/messages/{en,hi}.ts`) append new exports/namespaces cleanly at file boundaries with zero overlapping symbol names or migration timestamps (`202611261010`–`202611261020` vs gamification `202611260010`–`202611260030`).

## 2. Database Migrations & Rollback Safety

All database changes are **strictly additive**:

- `packages/db/migrations/202611261010_masters_p1-inventory-hierarchy.sql`
- `packages/db/migrations/202611261020_masters_p1-item-tax-and-slabs.sql`
  Applied cleanly to both `indisoftpro_test` (`localhost:54330`) and `hisab_qa` (`localhost:54340`), with pre-migration backup saved in `D:\backups\indisoftpro_test_pre_masters_p1.sql`.
  New table `item_tax_slab` enforces tenant isolation (`app.company_id` RLS + `GRANT` to `app` role without `BYPASSRLS`).

## 3. Architecture & Domain Integrity Highlights

1. **Inventory Hierarchies & Godown Controls:** Self-parenting & multi-hop cycles blocked at both validation service and DB CRUD; max depth 6 enforced; container godowns (`allow_direct_stock = false`) blocked from stock ledger postings & opening stock assignments; excluded/quarantine godowns filtered by `include_in_stock_reports` and `include_in_available_stock` with explicit report UI override toggles.
2. **Compound Units & Official GST UQC:** 45 CBIC UQC codes enforced; compound unit math normalized safely with Decimal precision guards (`0..4`) locked when used in posted stock ledgers.
3. **Quick Item/Service Creation:** `Goods` vs `Service` toggle validates Chapter 01–97 HSN vs Chapter 99 SAC; supports flat %, GST rate slabs (`item_tax_slab`), cess % & per-unit cess paise, RCM, ITC eligibility, group default inheritance, inline `+ Quick Add` for Units/Groups, and `Ctrl/Cmd+Enter` shortcuts.
4. **Basic & Advanced `.xlsx` Templates + Universal Import:** Multi-tab ExcelJS workbooks across all 17 entity types (`Data Entry`, `Field Guide & Rules`, `Reference Lists`, veryHidden `_Lookups`), banner/hint auto-stripping on upload, topological parent-before-child import sorting with cycle detection, formula-injection sanitization (`sanitizeImportedCell`), dry-run preview + error `.xlsx` export, and idempotent batch tracking.

## 4. Merge Checklist

- Run `pnpm db:migrate:lanes` (or `pnpm db:migrate`) after merging to `main` so `202611261010` and `202611261020` run cleanly alongside `202611260010`–`202611260030`.
- Resolve trivial additive appends in `packages/contracts/src/index.ts` and `packages/i18n/src/messages/{en,hi}.ts` by keeping both lines.
