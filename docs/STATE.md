# Coridawn Autonomous Build State

- **Active Integration Branch:** `main` (current integration branch: `feat/integrate-pass2-ui-controlling`, ready to merge green)
- **Last Completed Task:** Integration Pass 2 — Lane C (`feat/ui-hybrid-foundation`) + Lane D (`feat/erp-controlling-foundation`) merged, 16 new RLS tables + `purchase_bill_match` columns migrated, `CAS-031`–`CAS-035` appended to `docs/ca-signoff.md`, scanner wired to Tier-0 `barcode-qr-resolver` + adaptive ranker, 4 `decimal.ts` helpers deduped, all 10 verification gates GREEN
- **Next Queued Task:** Integration Pass 3 (remaining foundation lanes A/F), plus `P0-01` security advisories PR
- **Blocked / Needs Human:** None
- **CA/CMA Sign-Off Pending:** See `docs/ca-signoff.md` (`CAS-031`–`CAS-035` added as `UNRESOLVED`)

## Integration Pass 2 Verification Scorecard (`feat/integrate-pass2-ui-controlling`)

| Gate | Status | Verified Result |
| --- | --- | --- |
| `pnpm typecheck` | PASS (`0`) | 18/18 packages (including `@coridawn/desktop-tauri`) |
| `pnpm lint` | PASS (`0`) | 17/17 packages (0 errors); `check-colors` OK (1,501 files, 0 violations); `check-privacy` OK (473 files, 0 violations) |
| `pnpm verify:schema-drift` | PASS (`0`) | 250 SQL tables vs 250 Drizzle TS tables, 0 divergences |
| `pnpm verify:rls` | PASS (`0`) | 250 tables, 11 views, 12 `SECURITY DEFINER` functions, 0 violations |
| `pnpm verify:invariants` | PASS (`0`) | 18/18 tests across 4 files |
| `pnpm test:audit` | PASS (`0`) | 32/32 passed (`kernel` 8/8, `tax` 3/3, `services` 21/21, 0 skipped) |
| `pnpm exec turbo run test --concurrency=2` | PASS (`0`) | 15/15 workspace packages + 11/11 Lane C/D `apps/app` unit test files (29/29 tests) |
| `pnpm build` | PASS (`0`) | `@coridawn/accounts` + `@coridawn/app` built cleanly (2/2) |
| `node scripts/gen-modules.mjs --check` | PASS (`0`) | 6 modules up to date |
| `pnpm qa:bundle-check` | PASS (`0`) | No QA session route or secret marker in either production bundle |

## Pass 2 Schema, Wiring & Cleanup Summary

- **Migration:** `packages/db/migrations/202612232355_pass2_ui-and-controlling.sql` (105 known lane migrations)
- **Schema (`packages/db/src/schema/controlling.ts`):** `saved_grid_views`, `bom_header`, `bom_component`, `bom_by_product`, `manufacturing_run`, `aa_consent`, `bank_recon_draft`, `cashflow_forecast_assumption`, `amortization_schedule`, `amortization_period_line`, `tax_depreciation_block`, `fixed_asset`, `depreciation_run`, `consolidation_group`, `consolidation_entity_member`, `ic_elimination_draft` — all enforcing `ENABLE` + `FORCE ROW LEVEL SECURITY` using `app.company_id`.
- **Extended Columns (`packages/db/src/schema/procurement.ts`):** `po_tax_amount`, `invoice_tax_amount`, `tax_variance`, `flags_json` on `purchase_bill_match`.
- **Cross-Lane Wiring:** `apps/app/src/components/mobile/mobile-scanner-sheet.tsx` wired to `resolveBarcodeOrQr` + `rankAdaptiveActions` (`DEFAULT_ERP_ADAPTIVE_ACTIONS`) from `@/features/capture` (`₹0` LLM cost).
- **Deduplication:** 4 identical `decimal.ts` helpers (`manufacturing`, `banking`, `cpc`, `consolidation`) consolidated into `apps/app/src/features/shared/decimal.ts` (precision 40, `ROUND_HALF_UP`, zero `.toFixed()`).
- **CA Sign-Off:** `CAS-031`–`CAS-035` appended to `docs/ca-signoff.md` as `UNRESOLVED`.
- **Privacy Fixture Fix:** Replaced 2 unapproved GSTIN literals in `apps/app/src/features/consolidation/__tests__/consolidation.test.ts` with `27SYNTH0000A1Z5` / `29SYNTH0000B1Z4`.
