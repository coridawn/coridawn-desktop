# Universal Capture — Morning Report

**Run date:** 2026-11-29 .. 2026-11-30 IST  
**Worktree & base:** `D:\wt-capture` branched cleanly from `4697ceea` (main repo `d:\indisoftpro` dirty WIP left completely untouched).  
**Final stacked branch:** `feat/capture-w4` (stacked `feat/capture-w1` → `feat/capture-w2` → `feat/capture-w3` → `feat/capture-w4`).  
**Compliance posture:** `prod_enabled = false` on all statutory/transmission integrations; highest interim status assigned is `AI-CA-INTERIM-APPROVED` (`CAS-021..030`).

---

## 1. Executive Summary

Built and verified all four waves of **Universal Capture** alongside the delegated CA/CMA statutory governance rulings (`CAS-021..030`, `R1–R16`):
- **Wave 1 (`feat/capture-w1`):** Fetched official NIC e-Invoice / Open Food Facts sources (9 SHA-256 digests), added `CaptureEvent` contracts, multi-country tax QR abstractions (`@indisoftpro/tax`) with RS256 verification and 40-row POS state master (`99 Other Country`), global `CaptureProvider` + hardware scanner burst detector (`burst-detector.ts`) + top-bar `ScannerIndicator`, and updated `docs/ca-interim-review.md`, `docs/ca-signoff.md`, and `docs/QA/BLOCKED.md`.
- **Wave 2 (`feat/capture-w2`):** Added Migration #70 (`capture_sessions`, `capture_blobs`, `capture_events` + `FORCE RLS` + 4 `SECURITY DEFINER` `SET search_path = ''` functions), Sharp EXIF/GPS stripping + polyglot/decompression-bomb sanitizer (≤5 MB cap), isolated `/s` & `/s/[token]` mobile companion with IndexedDB offline queue + SSE/polling fallback, desktop `CompanionModal` + 8-digit one-time PIN, and `DEV-TUNNEL.md`.
- **Wave 3 (`feat/capture-w3`):** Added Migration #71 (`stock_item.{source,source_ref,verified}`, `item_unit_conversion.barcode`, `capture_stock_count_sessions`, `capture_stock_count_lines` + `FORCE RLS`), GS1 Mod-10 + local/unit-pack/opt-in Open Food Facts barcode resolver, BLK-004 consent-gated product label extractor (`R9`/`R13`), `QuickCreateItemSheet` (no auto GST rate, 0 opening stock, MRP never copied to selling/cost), voucher scan-to-line consumer (`entry-flow-form.tsx`), and R15 `ScanStockCountSheet` on `/stock`.
- **Wave 4 (`feat/capture-w4`):** Added Migration #72 (`capture_documents`, `capture_document_blobs`, `voucher_attachments` + `trg_voucher_attachments_immutable` R11 trigger, `voucher` purchase duplicate guard `ux_voucher_purchase_dup_guard` + `norm_purchase_invoice_no`, `FORCE RLS`), waterfall PDF/QR/AI document pipeline (`document-pipeline.ts`) using `decimal.js` + IST FY boundary + ₹1 fixed round-off (`DEC-05`) + 30-day draft purge (`DEC-02`), `/capture/inbox` + split-screen `/capture/inbox/[id]`, posted voucher `"Created from scan — view source"` link, and Android PWA `manifest.webmanifest` + `/api/capture/share-target`.

---

## 2. Per-Wave Summary (`W1`–`W4`)

### Wave 1 (`feat/capture-w1`)
- **Commits:** `23b4b596` → `62495f62` → `045c43fa` → `12773a82` → `ae761bd5`
- **Deliverables:** `docs/capture/*`, `docs/ca-interim-review.md`, `docs/ca-signoff.md`, `docs/QA/BLOCKED.md`, `packages/contracts/src/capture.ts`, `packages/tax/src/{country.ts,in/einvoice-qr.ts,in/einvoice-qr-verify.ts,gstin.ts}`, `packages/db/src/seeds/index.ts`, `packages/services/src/gst/einvoice-schema.ts`, `apps/app/src/modules/capture/{burst-detector.ts,use-hardware-scanner.ts,capture-provider.tsx,scanner-indicator.tsx}`.
- **Migrations Added:** None.

### Wave 2 (`feat/capture-w2`)
- **Commits:** `8b6af13f` → `87ad6479` → `81aeb112` → `71d1ced8`
- **Deliverables:** `packages/db/migrations/202611291800_capture_companion-sessions.sql`, `packages/db/src/schema/capture.ts`, `packages/services/src/capture/{blobs.ts,sessions.ts}`, `apps/app/src/app/api/capture/{sessions*,pair,ingest}/route.ts`, `apps/app/src/app/s/*`, `apps/app/src/modules/capture/companion-modal.tsx`, `apps/app/next.config.ts`, `docs/capture/DEV-TUNNEL.md`.
- **Migrations Added:** #70 (`202611291800_capture_companion-sessions.sql`).

### Wave 3 (`feat/capture-w3`)
- **Commits:** `02823f37` → `a60abcbe` → `98ab7fc5` → `c54fcd29`
- **Deliverables:** `packages/db/migrations/202611291900_capture_item-provenance.sql`, `packages/services/src/capture/{barcode.ts,label-extract.ts,stock-count.ts}`, `apps/app/src/app/api/capture/{resolve-barcode,extract-product-label,stock-counts*}`, `apps/app/src/app/(shell)/vouchers/actions.ts`, `apps/app/src/modules/capture/{quick-create-item-sheet.tsx,scan-stock-count-sheet.tsx}`, `apps/app/src/modules/{transactions/entry-flow-form.tsx,stock/stock-screen.tsx}`.
- **Migrations Added:** #71 (`202611291900_capture_item-provenance.sql`).

### Wave 4 (`feat/capture-w4`)
- **Commits:** `69b9a314` → `3cb895af` → `37a78fb2` → `577a25f1` → `d3825827` (+ final docs commit)
- **Deliverables:** `packages/db/migrations/202611292000_capture_documents-and-dup-guard.sql`, `packages/db/src/schema/{capture.ts,kernel.ts}`, `packages/services/src/capture/document-pipeline.ts`, `apps/app/src/app/api/capture/{documents*,share-target}`, `apps/app/src/app/(shell)/capture/inbox*`, `apps/app/src/modules/capture/{capture-inbox-client.tsx,capture-review-client.tsx}`, `apps/app/src/app/(shell)/vouchers/[id]/*`, `apps/app/public/{manifest.webmanifest,sw.js}`, `apps/app/src/components/pwa-register.tsx`, `apps/app/src/proxy.ts`, `apps/app/e2e/capture-e2e.spec.ts`.
- **Migrations Added:** #72 (`202611292000_capture_documents-and-dup-guard.sql`).

---

## 3. CA/CMA Interim Rulings & Statutory Sources

- **Rulings (`docs/ca-interim-review.md`, `AI-CA-INTERIM-APPROVED`, 2026-11-29):** Added `R1–R16` and mapped `CAS-021..030` in `docs/ca-signoff.md` with `prod_enabled = false`. Core accounting invariants verified: draft-only ingestion, voucher posting exclusively via `@indisoftpro/kernel` (`R1`), immutable `voucher_attachments` trigger (`R11`), purchase duplicate guard keyed by `(company_id, supplier_dup_key, fy_key)` in `Asia/Kolkata` (`R4–R8`), fixed ₹1 round-off (`DEC-05`), no auto-applied GST rates (`R9`), `verified = false` & `0` opening stock on capture quick-create (`R10`), BLK-004 consent gate + PII masking (`R13`), R15 variance staging until confirmation.
- **Fetched Statutory Sources (`docs/capture/sources/*.sha256`):**
  1. `nic-einvoice-portal.sha256` (NIC e-Invoice portal)
  2. `nic-einvoice-qr.sha256` (QRCodeVerifyApp)
  3. `nic-einvoice-master-codes.sha256` (`99 OTHER COUNTRIES`)
  4. `nic-einvoice-public-keys.sha256` (Publickeys page; dynamic keys marked `UNRESOLVED` under `BLK-042`)
  5. `nic-einvoice-sandbox.sha256`
  6. `nic-einvoice-v103-schema.sha256` (Generate IRN `v1.03`)
  7. `nic-einvoice-v104.sha256` (Auth/GSTIN-sync `v1.04`)
  8. `nic-qrcode-procedure-pdf.sha256` (188,450 B PDF; 10 QR fields + sample RSA key verified `OFFICIAL_PDF_SIG_VALID=true`)
  9. `off-terms-of-use.sha256` (Open Food Facts ODbL/DbCL/CC-BY-SA)

---

## 4. Gate & Test Evidence (Verified Post-Final-Edit)

| Check | Command | Result |
|---|---|---|
| Lane migrations (Dev DB) | `pnpm db:migrate:lanes` | Exit `0` (applied `#70`, `#71`, `#72`; `72` known) |
| QA DB provision + reset + teardown | `pnpm qa:up`, `QA_ALLOW_DATABASE_RESET=1 pnpm qa:reset`, `pnpm qa:down` | Exit `0` (`localhost:54458/hisab_qa`, all 72 lane migrations) |
| Full repo typecheck | `pnpm typecheck` | Exit `0` (`15/15` packages) |
| Full repo lint | `NODE_OPTIONS="--max-old-space-size=8192" pnpm lint` | Exit `0` (`14/14` packages, `0` errors; `110` pre-existing warnings in `apps/app`, `0` new) |
| Module codegen check | `node scripts/gen-modules.mjs --check` | Exit `0` (`6` modules up to date) |
| Production build & bundle safety | `pnpm --filter @indisoftpro/app build`, `pnpm --filter @indisoftpro/accounts build`, `pnpm qa:bundle-check` | Exit `0` (PASS: no QA markers/secrets in production bundles) |
| Contracts unit tests | `pnpm --filter @indisoftpro/contracts test` | `3 files, 16 passed / 0 failed` |
| Tax unit & fuzz tests | `pnpm --filter @indisoftpro/tax test` | `4 files, 29 passed / 0 failed` |
| DB RLS meta-test | `pnpm --filter @indisoftpro/db exec vitest run src/__tests__/rls-meta.test.ts` | `1 file, 4 passed / 0 failed` |
| Kernel suite | `pnpm --filter @indisoftpro/kernel test` | `11 files, 67 passed / 0 failed` (`migration-dump-replay` excluded by package script) |
| AI package suite | `pnpm --filter @indisoftpro/ai test` | `7 files, 106 passed / 0 failed` |
| App unit suites | `pnpm exec tsx --test apps/app/src/modules/capture/__tests__/burst-detector.test.ts apps/app/src/modules/capture/__tests__/next-headers.test.ts apps/app/src/modules/transactions/__tests__/hydrate-initial-flow.test.ts` | `3 suites, 11 passed / 0 failed` |
| Full services suite (incl. Capture W2/W3/W4 + UI guardrails) | `pnpm --filter @indisoftpro/services test` | `123 files, 804 passed / 0 failed` |
| Playwright E2E + route crawl + axe-core | `pnpm --filter @indisoftpro/app exec playwright test --project=chromium e2e/capture-e2e.spec.ts e2e/route-crawl.spec.ts` | `3 passed / 0 failed` (`33.8s`, Chromium 1 worker, 0 serious/critical axe violations) |
| Banned phrase check | `Select-String -Path docs\ca-interim-review.md,docs\capture\*.md -Pattern "CA-approved" -CaseSensitive` | `0` hits |

---

## 5. Known Issues, Open Blockers & Deferred Items

1. **`/s` Initial JS Bundle Size:** Next.js 16 shared framework runtime chunks (`rootMainFiles` + `polyfillFiles`, 7 files) measure `168.42 KB` gzipped (`544.71 KB` raw) across all app routes, exceeding a strict `45 KB` total-wire target if Next/React runtime is included, while capture-specific chunks remain small (`35_ukoqed_a4l.js`: `2.96 KB` gz, `06s54g1av0fsn.js`: `4.76 KB` gz, etc.). Achieving `< 45 KB` total wire JS on `/s` would require serving `/s` from a separate micro-frontend or preact/vanilla endpoint.
2. **iOS Safari Share Sheet:** iOS Safari does not implement Web Share Target (`manifest.webmanifest` `share_target`); `/capture/inbox` documents this honestly and directs iOS users to Upload or `/s` Phone Companion.
3. **Production NIC IRP Public Keys (`BLK-042`):** Portal `Others/Publickeys` table is JS-populated and live rotating keys remain `UNRESOLVED`. Signature verification fails closed to `unverified` unless explicit keys are injected via `qrPublicKeysByKid` (all `prod_enabled` flags stay `false`).
4. **Live Hosted Gemini Vision API Key (`BLK-040`):** Live calls are unexecuted (`NOT RUN`) without `GEMINI_API_KEY`; all automated verification runs via consent-gate integration + PII-masked fixture hooks cleanly.
5. **Cross-Browser Playwright Matrix:** Consolidated E2E ran cleanly on Chromium (`--project=chromium`, 1 worker); Firefox and WebKit E2E runs remain `NOT RUN`.

---

## 6. Next Actions for Owner Review

1. Review commit stack in `D:\wt-capture` (`git log --oneline main..HEAD` or `git diff 4697ceea..feat/capture-w4`) and merge/cherry-pick into your target branch when ready (main repo `d:\indisoftpro` dirty WIP remains untouched).
2. Schedule human CA/CMA wet-ink review of `CAS-021..030` in `docs/ca-signoff.md` and `docs/ca-interim-review.md` prior to enabling any production statutory flags.
3. Supply live NIC IRP public keys (`BLK-042`) and production `GEMINI_API_KEY` (`BLK-040`) in environment config when moving past staging.
