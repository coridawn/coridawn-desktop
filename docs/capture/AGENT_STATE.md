# Agent State — Universal Capture

## NOW
- **Wave:** Wave 3 (`feat/capture-w3`, branched from `feat/capture-w2` HEAD)
- **Next 3 actions:**
  1. Create `packages/db/migrations/202611291900_capture_item-provenance.sql` (`stock_item` `source`, `source_ref`, `verified`, `capture_stock_count_sessions`, `capture_stock_count_lines` with `FORCE RLS`) + Drizzle schema + `pnpm db:migrate:lanes` + `rls-meta.test.ts`.
  2. Implement `packages/services/src/capture/{barcode.ts, label-extract.ts, stock-count.ts}` + `/api/capture/{resolve-barcode, extract-product-label, stock-counts, stock-counts/[id]/confirm}`.
  3. Implement `QuickCreateItemSheet`, voucher scan-to-line consumer (`entry-flow-form.tsx`), `/stock` scan-count mode (R15), and `capture-barcode-stock.test.ts`.

## DONE
- [x] Phase 0 RECON (`docs/capture/RECON.md`)
- [x] Worktree `D:\wt-capture` + context docs (`23b4b596`)
- [x] Wave 1 statutory fetches, `CAS-021..030` (`62495f62`), contracts/tax/QR (`045c43fa`), capture bus/scanner/BLOCKED (`12773a82`), report (`ae761bd5`)
- [x] Wave 2 DB migration + schema (`8b6af13f`), services/blobs/next-headers (`87ad6479`), `/api/capture/*` + `/s` UI + `CompanionModal` + `DEV-TUNNEL.md`
- [ ] Wave 3 (Barcode resolve, label extract, stock count)
- [ ] Wave 4 (Document → draft voucher, dup guard, PWA share target, consolidated Playwright + `/s` bundle check)

## INTERFACES
- `packages/db/migrations/202611291800_capture_companion-sessions.sql`: `capture_sessions`, `capture_blobs`, `capture_events`, `consume_capture_pair_rate_limit`, `claim_capture_session_by_pin`, `claim_capture_session_by_token`, `resolve_capture_session_bearer`
- `packages/db/src/schema/capture.ts`: `captureSessions`, `captureBlobs`, `captureEvents`
- `packages/services/src/capture/blobs.ts`: `sanitizeCaptureBlob`, `MAX_CAPTURE_BLOB_BYTES`, `MAX_IMAGE_PIXELS`
- `packages/services/src/capture/sessions.ts`: `createCaptureSession`, `revokeCaptureSession`, `listCaptureSessionEvents`, `claimCompanionSession`, `ingestFromCompanion`, `sanitizeBarcodeText`, `maskCompanyLabel`
- `apps/app/src/app/api/capture/*`: `sessions`, `sessions/[id]`, `sessions/[id]/events`, `sessions/[id]/stream`, `pair`, `ingest`
- `apps/app/src/app/s/*`: `layout.tsx`, `page.tsx`, `[token]/page.tsx`, `companion-client.tsx`, `offline-queue.ts`
- `apps/app/src/modules/capture/companion-modal.tsx`: `CompanionModal`

## DECISIONS
- `DEC-01..DEC-05`: Safe defaults active.
- Transport: bounded 50s SSE (`maxDuration = 60`, 15s heartbeat, `Last-Event-ID`) + 1.5s cursor polling fallback after 2 SSE errors.
- Playwright + `/s` gzipped JS bundle assertion scheduled as a consolidated production-build check at end of W4.

## KNOWN_ISSUES
- None in W2.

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
