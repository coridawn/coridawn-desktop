# Agent State — Universal Capture

## NOW
- **Wave:** Wave 4 (`feat/capture-w4`, branched from `feat/capture-w3` HEAD)
- **Next 3 actions:**
  1. Create `packages/db/migrations/202611292000_capture_documents-and-dup-guard.sql` (`capture_documents`, `capture_document_blobs`, `voucher_attachments` + immutability trigger, additive `voucher` dup-guard columns + `ux_voucher_purchase_dup_guard`, `FORCE RLS`) + Drizzle schema + `pnpm db:migrate:lanes` + `rls-meta.test.ts`.
  2. Pin `pdf-parse` / `jsqr` / `pngjs` in `packages/services/package.json` via `pnpm install --offline` and build `packages/services/src/capture/document-pipeline.ts` + `capture-documents.test.ts`.
  3. Add `/api/capture/documents*` + `/api/capture/share-target`, `/capture/inbox` + `/capture/inbox/[id]` split-screen review UI, voucher provenance link, PWA `manifest.webmanifest` + `sw.js`, then run consolidated QA build + Playwright E2E + full-repo final gates.

## DONE
- [x] Phase 0 RECON (`docs/capture/RECON.md`)
- [x] Worktree `D:\wt-capture` + context docs (`23b4b596`)
- [x] Wave 1 statutory fetches, `CAS-021..030` (`62495f62`), contracts/tax/QR (`045c43fa`), capture bus/scanner/BLOCKED (`12773a82`), report (`ae761bd5`)
- [x] Wave 2 DB migration + schema (`8b6af13f`), services/blobs/next-headers (`87ad6479`), `/api/capture/*` + `/s` UI + `CompanionModal` + `DEV-TUNNEL.md` (`81aeb112`), report (`71d1ced8`)
- [x] Wave 3 DB migration #71 (`02823f37`), barcode/label/stock-count services (`a60abcbe`), W3 API routes + `QuickCreateItemSheet` + `ScanStockCountSheet` + `entry-flow-form` / `stock-screen` (`98ab7fc5`)
- [ ] Wave 4 (Document → draft voucher, dup guard, PWA share target, consolidated Playwright + `/s` bundle check)

## INTERFACES
- `packages/db/migrations/202611291800_capture_companion-sessions.sql`: `capture_sessions`, `capture_blobs`, `capture_events` + 4 `SECURITY DEFINER` fns
- `packages/db/migrations/202611291900_capture_item-provenance.sql`: `stock_item.{source,source_ref,verified}`, `item_unit_conversion.barcode`, `capture_stock_count_sessions`, `capture_stock_count_lines`
- `packages/services/src/capture/barcode.ts`: `validateGs1Barcode`, `resolveBarcode`
- `packages/services/src/capture/label-extract.ts`: `extractProductLabel`, `parseMrpDecimal`, `normalizeProductLabelExtraction`
- `packages/services/src/capture/stock-count.ts`: `createStockCountSession`, `recordStockCountScan`, `getStockCountSession`, `confirmStockCountSession`
- `apps/app/src/app/api/capture/*`: `sessions*`, `pair`, `ingest`, `resolve-barcode`, `extract-product-label`, `stock-counts*`
- `apps/app/src/modules/capture/*`: `CaptureProvider`, `useCaptureConsumer`, `ScannerIndicator`, `CompanionModal`, `QuickCreateItemSheet`, `ScanStockCountSheet`

## DECISIONS
- `DEC-01..DEC-05`: Safe defaults active.
- `quickCreateItemAction` enforces `verified = false` and `openingQuantity = "0.0000"` whenever `source === "capture"` (R9/R10).
- Consolidated Playwright E2E + `/s` gzipped JS bundle assertion run once cleanly after Wave 4 production build.

## KNOWN_ISSUES
- None in W3.

## BLOCKED_ADDED
- `BLK-040..045` already recorded in W1.

## SOURCES
- All 9 SHA-256 digests recorded in `docs/capture/sources/*.sha256` (verified `2026-11-29`).

## RESUME
```powershell
Set-Location D:\wt-capture
git status --short
git branch --show-current
pnpm --filter @indisoftpro/db typecheck
```
