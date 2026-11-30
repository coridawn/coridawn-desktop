# Agent State — Universal Capture

## NOW
- **Wave:** W5 Hardening (`feat/capture-w5-hardening`)
- **Next 3 actions:**
  1. T3: Harden `apps/app/public/sw.js` (`SW_VERSION`, cache purge on activate/logout) + logout SW unregister/cache clear + Playwright user A -> logout -> user B isolation test.
  2. T4: Document `apps/app/src/proxy.ts` unauthenticated routes + `auth-matrix.test.ts` (desktop auth rejection, bearer scoping, `/s` vs `/:path*` headers).
  3. T5–T6: Diff-scoped ESLint new-warning delta verification, and separate NIC payload `"Version": "1.1"` vs IRP API `"1.03"`/`"1.04"` (`prod_enabled = false`).

## DONE
- [x] Setup `feat/capture-w5-hardening` from `f756ba13` (`5e9f1d84`)
- [x] T1: `zxing-wasm@3.1.8` (MIT) self-hosted `/wasm/zxing_reader.wasm` + lazy 1D fallback + EAN-13 unit test (`02e15c2a`)
- [x] T2: Migration #73 (`202611301100_capture_w5-hardening.sql`), R8 invoice normalization, non-cash `party:<id>` dup fallback, `findLegacyDuplicatePurchaseVouchers`, DPDP trigger fix (`rls-meta` 4/4, `capture-documents` 8/8)

## INTERFACES
- `apps/app/src/app/s/barcode-fallback.ts`: `hasNativeFullBarcodeDetector`, `initZxingFallback`, `decodeFrameWithZxingFallback`, `UNSUPPORTED_SCANNER_MESSAGE`
- `apps/app/public/wasm/zxing_reader.wasm` (self-hosted, 946,307 B)
- `packages/services/src/capture/document-pipeline.ts`: `findLegacyDuplicatePurchaseVouchers`, updated `normalizePurchaseInvoiceNo` (R8)
- `packages/db/migrations/202611301100_capture_w5-hardening.sql`: Migration #73 (`norm_purchase_invoice_no`, `chk_voucher_dup_override_nonempty`, DPDP-safe `prevent_posted_attachment_mutation` + `prevent_attached_blob_delete`)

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
