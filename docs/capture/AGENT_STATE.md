# Agent State — Universal Capture

## NOW
- **Wave:** Complete (`W1` + `W2` + `W3` + `W4` all green on stacked branch `feat/capture-w4`)
- **Next 3 actions (Owner Review):**
  1. Review `docs/capture/MORNING_REPORT.md` (exact test counts, `/s` bundle note, CA/CMA rulings, and open blockers `BLK-040..045`).
  2. Review stacked commits across `feat/capture-w1` .. `feat/capture-w4` and push/PR when ready (`main` untouched, zero remote pushes).
  3. Schedule human wet-ink CA/CMA sign-off to advance `CAS-021..030` from `AI-CA-INTERIM-APPROVED` (`prod_enabled = false`) toward production approval.

## DONE
- [x] Phase 0 RECON (`docs/capture/RECON.md`)
- [x] Worktree `D:\wt-capture` + context docs (`23b4b596`)
- [x] Wave 1 statutory fetches, `CAS-021..030` (`62495f62`), contracts/tax/QR (`045c43fa`), capture bus/scanner/BLOCKED (`12773a82`), report (`ae761bd5`)
- [x] Wave 2 DB migration #70 (`8b6af13f`), services/blobs/next-headers (`87ad6479`), `/api/capture/*` + `/s` UI + `CompanionModal` (`81aeb112`), report (`71d1ced8`)
- [x] Wave 3 DB migration #71 (`02823f37`), barcode/label/stock-count services (`a60abcbe`), W3 API routes + `QuickCreateItemSheet` + `ScanStockCountSheet` + form/stock wiring (`98ab7fc5`), report (`c54fcd29`)
- [x] Wave 4 DB migration #72 (`69b9a314`), document waterfall/reconcile/confirm pipeline (`3cb895af`), inbox/review/provenance/PWA (`37a78fb2`), proxy + E2E (`577a25f1`), lint fix (`d3825827`), final verification & report

## INTERFACES
- `packages/db/migrations/202611291800_capture_companion-sessions.sql`: `capture_sessions`, `capture_blobs`, `capture_events` + 4 `SECURITY DEFINER` fns
- `packages/db/migrations/202611291900_capture_item-provenance.sql`: `stock_item.{source,source_ref,verified}`, `item_unit_conversion.barcode`, `capture_stock_count_sessions`, `capture_stock_count_lines`
- `packages/db/migrations/202611292000_capture_documents-and-dup-guard.sql`: `capture_documents`, `capture_document_blobs`, `voucher_attachments` (`trg_voucher_attachments_immutable`), `voucher.{source_ref,source_confidence,supplier_dup_key,fy_key,duplicate_override_reason}`, `norm_purchase_invoice_no`, `ux_voucher_purchase_dup_guard`
- `packages/contracts/src/capture.ts` + `packages/tax/src/{country.ts, in/einvoice-qr.ts, in/einvoice-qr-verify.ts}`
- `packages/services/src/capture/*`: `blobs.ts`, `sessions.ts`, `barcode.ts`, `label-extract.ts`, `stock-count.ts`, `document-pipeline.ts`
- `apps/app/src/app/api/capture/*`: `sessions*`, `pair`, `ingest`, `resolve-barcode`, `extract-product-label`, `stock-counts*`, `documents*`, `share-target`
- `apps/app/src/app/s/*`, `apps/app/src/app/(shell)/capture/inbox*`, `apps/app/public/{manifest.webmanifest,sw.js}`

## DECISIONS
- `DEC-01..DEC-05`: All safe defaults ratified and implemented cleanly.
- `apps/app/src/proxy.ts` exempts `/s` and `/s/*` as token/PIN-authorized public companion routes with `Permissions-Policy: camera=(self)` and `Referrer-Policy: no-referrer`.

## KNOWN_ISSUES
- `/s` JS bundle check: Next.js 16 shared framework runtime (`rootMainFiles` + `polyfillFiles`, 7 chunks) totals `168.42 KB` gzipped across routes (exceeds the aspirational `45 KB` mobile budget when framework runtime is counted, while route-specific capture chunks are small); logged transparently in `MORNING_REPORT.md`.
- iOS Safari does not support `share_target` in `manifest.webmanifest`; honest guidance directs iOS users to Upload or `/s` Phone Companion.
- Production NIC IRP public keys (`BLK-042`) remain `UNRESOLVED` pending live onboarding; signature verification fails closed to `unverified` (`Signature verified` shown only for verified keys).

## BLOCKED_ADDED
- `BLK-040..045` in `docs/QA/BLOCKED.md` (with `BLK-014` retired).

## SOURCES
- All 9 SHA-256 digests recorded in `docs/capture/sources/*.sha256` (`2026-11-29`).

## RESUME
```powershell
Set-Location D:\wt-capture
git status --short
git branch --show-current
git log --oneline -n 15
```
