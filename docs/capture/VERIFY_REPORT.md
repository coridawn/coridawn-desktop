# Universal Capture W5 — Verification & Hardening Report

**Branch:** `feat/capture-w5-hardening` (from `f756ba13`)  
**Started:** 2026-11-30 IST  

| Task | Evidence command | Result | Action | Commit |
|---|---|---|---|---|
| T1 (1D barcode fallback) | `pnpm --filter @indisoftpro/app add --save-exact zxing-wasm`; `pnpm exec tsx --test apps/app/src/modules/capture/__tests__/barcode-fallback.test.ts`; `pnpm --filter @indisoftpro/app typecheck` | PASS (2/2 tests pass decoding 804B EAN-13 PNG via self-hosted `/wasm/zxing_reader.wasm`; bad WASM path returns `null` + honest guidance; app typecheck exit 0) | Installed `zxing-wasm@3.1.8` (MIT), self-hosted `/wasm/zxing_reader.wasm`, wired lazy 1D fallback in `barcode-fallback.ts` & `companion-client.tsx` | `02e15c2a` |
| T2 (Purchase dup guard & R8) | `$env:QA_MODE='1'; pnpm db:migrate:lanes`; `pnpm --filter @indisoftpro/db exec vitest run src/__tests__/rls-meta.test.ts`; `pnpm --filter @indisoftpro/services exec vitest run src/capture/__tests__/capture-documents.test.ts` | PASS (`rls-meta` 4/4, `capture-documents` 8/8; Migration #73 applied cleanly to Dev + QA DBs; `001`!=`1` & `INV/26-27/001`!=`INV-26-27-001` verified; blank/unknown/cancelled/debit-note non-collision, parallel race + audit-logged override + read-only legacy dup finder + `DELETE FROM company` DPDP cascade all pass) | Fixed `norm_purchase_invoice_no` & `normalizePurchaseInvoiceNo` (R8), added Migration #73 + `party:<id>` explicit non-cash key fallback + `findLegacyDuplicatePurchaseVouchers` | `58ec0368` |
| T3 (Service worker safety) | `pnpm --filter @indisoftpro/services typecheck && pnpm --filter @indisoftpro/app typecheck`; Playwright T3 test added to `apps/app/e2e/capture-e2e.spec.ts` (E2E runs in Final Gate) | Typecheck PASS (exit 0); Playwright runtime verification deferred to Final End Gate | Added `SW_VERSION`, cache purge on SW `activate`/`CLEAR_CACHES`, `unregisterCaptureServiceWorkersAndCaches()` across logout callers & cross-tab guard, and User A -> logout -> User B Playwright isolation test | `4a292983` |
| T4 (Proxy allow-list & auth matrix) | `pnpm exec tsx --tsconfig apps/app/tsconfig.json --test apps/app/src/modules/capture/__tests__/auth-matrix.test.ts`; `pnpm --filter @indisoftpro/app typecheck`; Playwright T4 test in `capture-e2e.spec.ts` | PASS (4/4 unit tests pass; app typecheck exit 0; live E2E HTTP bearer/anon checks run in Final End Gate) | Documented public allow-list in `apps/app/src/proxy.ts` and verified cookie-only session gating vs `/api/capture/ingest` bearer isolation + `/s` `camera=(self)` & `no-referrer` | `30deb1ac` |
| T5 (Lint discrepancy reconciliation) | `eslint` across all W1–W5 changed `.ts/.tsx/.js` files (`43` in `apps/app`, `3` contracts, `8` tax, `5` db, `12` services) | PASS (0 errors; 0 new warnings vs `4697ceea` baseline — only 1 pre-existing `exhaustive-deps` warning on `company-switcher-popover.tsx:228`; `0` errors/warnings across all 28 changed `packages/*` files; full repo lint runs in Final Gate) | Fixed unused `SW_VERSION` ESLint error in `apps/app/public/sw.js` and reconciled baseline warning counts | Pending commit |
| T6 (e-Invoice Version 1.1 vs 1.03/1.04) | Pending | — | — | — |
| T7 (Test matrix & gap tests) | Pending | — | — | — |
| T8 (Dependency & PDF parser audit) | Pending | — | — | — |
| T9 (Purge schedule & DPDP check) | Pending | — | — | — |
| T10 (Two-part /s bundle budget) | Pending | — | — | — |
| T11 (GST state master diff) | Pending | — | — | — |
| T12 (Governance completeness) | Pending | — | — | — |
| T13 (Merge readiness) | Pending | — | — | — |
| Final Full Gate | Pending | — | — | — |
