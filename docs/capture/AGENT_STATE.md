# Agent State — Universal Capture

## NOW

- **Wave:** W5 Hardening (`feat/capture-w5-hardening`)
- **Next 3 actions:**
  1. Complete! Awaiting owner review & sequential merge per `docs/capture/MERGE_PLAN.md`.
  2. Resolve single file overlap (`apps/app/src/app/choose/choose-client.tsx`) when merging `d:\coridawn` WIP.
  3. Schedule human CA/CMA review of `CAS-021..030` (`docs/ca-signoff.md`) before toggling `prod_enabled`.

## DONE

- [x] Setup `feat/capture-w5-hardening` from `f756ba13` (`5e9f1d84`)
- [x] T1: `zxing-wasm@3.1.8` (MIT) self-hosted `/wasm/zxing_reader.wasm` + lazy 1D fallback + EAN-13 unit test (`02e15c2a`)
- [x] T2: Migration #73 (`202611301100_capture_w5-hardening.sql`), R8 invoice normalization, non-cash `party:<id>` dup fallback, `findLegacyDuplicatePurchaseVouchers`, DPDP trigger fix (`58ec0368`)
- [x] T3: `sw.js` `SW_VERSION` + `activate` cache purge, `unregisterCaptureServiceWorkersAndCaches()` across all logout paths, and User A -> logout -> User B Playwright test (`4a292983`)
- [x] T4: Proxy unauthenticated allow-list documented + `auth-matrix.test.ts` (4/4 pass) + live HTTP anon/bearer E2E matrix added (`30deb1ac`)
- [x] T5: Diff-scoped ESLint on 71 W1–W5 changed `.ts/.tsx/.js` files -> 0 errors, 0 new warnings (fixed unused `SW_VERSION` in `sw.js`) (`5bc34bea`)
- [x] T6: Separated NIC IRN payload `Version: "1.1"` from IRP API `1.03`/`1.04`, updated `ca-signoff.md` & `BLOCKED.md` `BLK-014` (`e4f39cc5`)
- [x] T7: Created `docs/capture/TEST_MATRIX.md`, moved SQL out of `blob/route.ts` into `getCaptureDocumentPrimaryBlob`, passed `auth-matrix` (5/5), `capture-companion` (8/8), `capture-documents` (8/8), `capture-barcode-stock` (7/7) (`9486f88c`)
- [x] T8: Audited `sharp@0.35.5`, `pdf-parse@2.4.5`, `jsqr@1.4.0`, `zxing-wasm@3.1.8` (0 capture advisories, Apache-2.0/MIT); hardened `extractPdfTextSafe` (5 MB / 20 pages / 10s timeout + `destroy()` + `isEvalSupported: false`, 9/9 pass) (`7c609c2d`)
- [x] T9: Wired `purgeExpiredCaptureDrafts` + `purgeExpiredCaptureSessions` into `automation.runDueJobs`, verified `capture-documents` (10/10) + `books-health` (3/3) + `services` typecheck pass (`138094d4`)
- [x] T10: Added `scripts/capture-bundle-budget.mjs` verifying `/s` two-part budget (`shared=129.72KB gz`, `route_specific=253.46KB gz`, 0 heavy dashboard chunks) (`4cdb856c`)
- [x] T11: Diffed live NIC MasterCodes vs `GST_STATES` (39) / `GST_POS_STATES` (40) / `GST_STATES_SEED` (40); documented 6 deliberate diffs in `CAS-002` (`42039df0`)
- [x] T12 & T13: Updated `MORNING_REPORT.md` governance tables/Risk Register/checklist and created `MERGE_PLAN.md` (`babec981`)
- [x] Final End Gate: ALL green (`typecheck` 15/15, `lint` 14/14 0 new warnings, `gen:modules`, `contracts` 16/16, `tax` 29/29, `db` 4/4, `kernel` 67/67, `ai` 106/106, `app` 18/18, `services` 809/809, prod builds + bundle budget + `qa:bundle-check`, Playwright 5/5, `pnpm qa:down`)

## INTERFACES

- `apps/app/src/app/s/barcode-fallback.ts`: `hasNativeFullBarcodeDetector`, `initZxingFallback`, `decodeFrameWithZxingFallback`, `UNSUPPORTED_SCANNER_MESSAGE`
- `apps/app/public/wasm/zxing_reader.wasm` (self-hosted, 946,307 B)
- `packages/services/src/capture/document-pipeline.ts`: `findLegacyDuplicatePurchaseVouchers`, updated `normalizePurchaseInvoiceNo` (R8)
- `packages/db/migrations/202611301100_capture_w5-hardening.sql`: Migration #73 (`norm_purchase_invoice_no`, `chk_voucher_dup_override_nonempty`, DPDP-safe `prevent_posted_attachment_mutation` + `prevent_attached_blob_delete`)
- `apps/app/src/components/pwa-register.tsx`: `unregisterCaptureServiceWorkersAndCaches`
- `apps/app/src/modules/capture/__tests__/auth-matrix.test.ts`: T4 proxy & bearer isolation checks

## DECISIONS

- T1 chose self-hosted `/wasm/zxing_reader.wasm` via `locateFile` override (zero CDN calls at runtime).

## KNOWN_ISSUES

- Investigating T2–T13.

## BLOCKED_ADDED

- None added in T1 (`zxing-wasm@3.1.8` installed cleanly offline/registry).

## RESUME

```powershell
Set-Location D:\wt-capture
git status --short
git branch --show-current
```
