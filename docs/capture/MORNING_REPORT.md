# Universal Capture — Morning Report

**Run date:** 2026-11-29 .. 2026-11-30 IST  
**Worktree & base:** `D:\wt-capture` branched cleanly from `4697ceea` (main repo `d:\coridawn` dirty WIP left completely untouched).  
**Final stacked branch:** `feat/capture-w5-hardening` (stacked `feat/capture-w1` → `feat/capture-w2` → `feat/capture-w3` → `feat/capture-w4` → `feat/capture-w5-hardening`).  
**Compliance posture:** `prod_enabled = false` on all statutory/transmission integrations; highest interim status assigned is `AI-CA-INTERIM-APPROVED` (`CAS-021..030`).

---

## 1. Executive Summary

Built and hardened **Universal Capture** across Waves W1–W4 and W5 verification/hardening alongside the delegated CA/CMA statutory governance rulings (`CAS-021..030`, `R1–R16`):

- **Wave 1 (`feat/capture-w1`):** Fetched official NIC e-Invoice / Open Food Facts sources, added `CaptureEvent` contracts, multi-country tax QR abstractions (`@coridawn/tax`) with RS256 verification and 40-row POS state master (`99 Other Country`), global `CaptureProvider` + hardware scanner burst detector (`burst-detector.ts`) + top-bar `ScannerIndicator`, and updated `docs/ca-interim-review.md`, `docs/ca-signoff.md`, and `docs/QA/BLOCKED.md`.
- **Wave 2 (`feat/capture-w2`):** Added Migration #70 (`capture_sessions`, `capture_blobs`, `capture_events` + `FORCE RLS` + 4 `SECURITY DEFINER` `SET search_path = ''` functions), Sharp EXIF/GPS stripping + polyglot/decompression-bomb sanitizer (≤5 MB cap), isolated `/s` & `/s/[token]` mobile companion with IndexedDB offline queue + SSE/polling fallback, desktop `CompanionModal` + 8-digit one-time PIN, and `DEV-TUNNEL.md`.
- **Wave 3 (`feat/capture-w3`):** Added Migration #71 (`stock_item.{source,source_ref,verified}`, `item_unit_conversion.barcode`, `capture_stock_count_sessions`, `capture_stock_count_lines` + `FORCE RLS`), GS1 Mod-10 + local/unit-pack/opt-in Open Food Facts barcode resolver, BLK-004 consent-gated product label extractor (`R9`/`R13`), `QuickCreateItemSheet` (no auto GST rate, 0 opening stock, MRP never copied to selling/cost), voucher scan-to-line consumer (`entry-flow-form.tsx`), and R15 `ScanStockCountSheet` on `/stock`.
- **Wave 4 (`feat/capture-w4`):** Added Migration #72 (`capture_documents`, `capture_document_blobs`, `voucher_attachments` + `trg_voucher_attachments_immutable` R11 trigger, `voucher` purchase duplicate guard `ux_voucher_purchase_dup_guard` + `norm_purchase_invoice_no`, `FORCE RLS`), waterfall PDF/QR/AI document pipeline (`document-pipeline.ts`) using `decimal.js` + IST FY boundary + ₹1 fixed round-off (`DEC-05`) + 30-day draft purge (`DEC-02`), `/capture/inbox` + split-screen `/capture/inbox/[id]`, posted voucher `"Created from scan — view source"` link, and Android PWA `manifest.webmanifest` + `/api/capture/share-target`.
- **Wave 5 Hardening (`feat/capture-w5-hardening`):** Closed all P0/P1 audit findings: self-hosted `zxing-wasm@3.1.8` 1D barcode fallback on non-`BarcodeDetector` browsers (`T1`), Migration #73 R8 invoice normalization + non-cash explicit supplier key + `findLegacyDuplicatePurchaseVouchers` + DPDP erasure trigger safety (`T2`/`T9`), service-worker versioned cache purge on `activate` + all logout paths (`T3`), documented proxy public allow-list + R1 SQL isolation across `/api/capture/documents/[id]/blob` (`T4`/`T7`), zero new ESLint warnings (`T5`), separated NIC JSON payload `"Version": "1.1"` from IRP API `"1.03"`/`"1.04"` (`T6`), PDF 5 MB/20-page/timeout caps + dependency audit (`T8`), scheduled automation retention sweep via `runDueJobs` (`T9`), two-part `/s` bundle budget script (`T10`), live NIC MasterCodes GST state diff in `CAS-002` (`T11`), and governance/merge plans (`T12`/`T13`). See `docs/capture/VERIFY_REPORT.md` and `docs/capture/TEST_MATRIX.md` for full evidence.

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

- **Rulings (`docs/ca-interim-review.md`, `AI-CA-INTERIM-APPROVED`, 2026-11-29):** Added `R1–R16` and mapped `CAS-021..030` in `docs/ca-signoff.md` with `prod_enabled = false`. Core accounting invariants verified: draft-only ingestion, voucher posting exclusively via `@coridawn/kernel` (`R1`), immutable `voucher_attachments` trigger (`R11`), purchase duplicate guard keyed by `(company_id, supplier_dup_key, fy_key)` in `Asia/Kolkata` (`R4–R8`), fixed ₹1 round-off (`DEC-05`), no auto-applied GST rates (`R9`), `verified = false` & `0` opening stock on capture quick-create (`R10`), BLK-004 consent gate + PII masking (`R13`), R15 variance staging until confirmation.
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

| Check                                                        | Command                                                                                                                                                                                                                   | Result                                                                                                                                                                              |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lane migrations (Dev DB)                                     | `pnpm db:migrate:lanes`                                                                                                                                                                                                   | Exit `0` (applied `#70`, `#71`, `#72`; `72` known)                                                                                                                                  |
| QA DB provision + reset + teardown                           | `pnpm qa:up`, `QA_ALLOW_DATABASE_RESET=1 pnpm qa:reset`, `pnpm qa:down`                                                                                                                                                   | Exit `0` (`localhost:54458/hisab_qa`, all 72 lane migrations)                                                                                                                       |
| Full repo typecheck                                          | `pnpm typecheck`                                                                                                                                                                                                          | Exit `0` (`15/15` packages)                                                                                                                                                         |
| Full repo lint                                               | `NODE_OPTIONS="--max-old-space-size=8192" pnpm lint`                                                                                                                                                                      | Exit `0` (`14/14` packages, `0` errors; `110` pre-existing warnings in `apps/app`, `0` new)                                                                                         |
| Module codegen check                                         | `node scripts/gen-modules.mjs --check`                                                                                                                                                                                    | Exit `0` (`6` modules up to date)                                                                                                                                                   |
| Production build & bundle safety                             | `pnpm --filter @coridawn/app build`, `pnpm --filter @coridawn/accounts build`, `pnpm qa:bundle-check`                                                                                                                     | Exit `0` (PASS: no QA markers/secrets in production bundles)                                                                                                                        |
| Contracts unit tests                                         | `pnpm --filter @coridawn/contracts test`                                                                                                                                                                                  | `3 files, 16 passed / 0 failed`                                                                                                                                                     |
| Tax unit & fuzz tests                                        | `pnpm --filter @coridawn/tax test`                                                                                                                                                                                        | `4 files, 29 passed / 0 failed`                                                                                                                                                     |
| DB RLS meta-test                                             | `pnpm --filter @coridawn/db exec vitest run src/__tests__/rls-meta.test.ts`                                                                                                                                               | `1 file, 4 passed / 0 failed`                                                                                                                                                       |
| Kernel suite                                                 | `pnpm --filter @coridawn/kernel test`                                                                                                                                                                                     | `11 files, 67 passed / 0 failed` (`migration-dump-replay` excluded by package script)                                                                                               |
| AI package suite                                             | `pnpm --filter @coridawn/ai test`                                                                                                                                                                                         | `7 files, 106 passed / 0 failed`                                                                                                                                                    |
| App unit suites                                              | `pnpm exec tsx --test apps/app/src/modules/capture/__tests__/burst-detector.test.ts apps/app/src/modules/capture/__tests__/next-headers.test.ts apps/app/src/modules/transactions/__tests__/hydrate-initial-flow.test.ts` | `3 suites, 11 passed / 0 failed`                                                                                                                                                    |
| Full services suite (incl. Capture W2/W3/W4 + UI guardrails) | `pnpm --filter @coridawn/services test`                                                                                                                                                                                   | `123 files, 804 passed / 0 failed`                                                                                                                                                  |
| Playwright E2E + route crawl + axe-core                      | `pnpm --filter @coridawn/app exec playwright test --project=chromium e2e/capture-e2e.spec.ts e2e/route-crawl.spec.ts`                                                                                                     | `3 passed / 0 failed` (`33.8s`, Chromium 1 worker, 0 serious/critical axe violations)                                                                                               |
| Banned phrase check                                          | Whole-repo `git grep -i` for the barred human sign-off claim across tracked files                                                                                                                                         | `0` hits in code, migrations, `docs/capture/*.md`, `docs/ca-interim-review.md`, `docs/QA/BLOCKED.md` (`AGENTS.md:14` & `docs/ca-signoff.md:25` are the rule definitions themselves) |

(See `docs/capture/VERIFY_REPORT.md` for final post-W5 gate counts.)

---

## 5. `DECISIONS` Ratified & W5 Choices

- **DEC-01:** No shared multi-tenant SKU catalog (`shared_sku_catalog` NOT built; barcode resolution stays strictly tenant-scoped + explicit opt-in Open Food Facts fallback).
- **DEC-02:** 30-day retention window on unposted `capture_documents` & expired `capture_sessions`; automated via `createAutomationService().runDueJobs` while posted `voucher_attachments` stay immutable until full company DPDP erasure.
- **DEC-03:** Postgres `bytea` storage (`capture_blobs`) capped at ≤ 5 MB server-side.
- **DEC-04:** Hardware scanner `maxInterKeyMs = 35` ms default (tunable 20–120 ms per user in UI).
- **DEC-05:** Fixed ₹1 round-off tolerance on bill extraction (`|difference| < ₹1` accepted; `>= ₹1` blocks confirm without explicit override reason).
- **W5-01 (`zxing-wasm@3.1.8`):** Chose self-hosted `/wasm/zxing_reader.wasm` (946,307 B, MIT) loaded dynamically only when `BarcodeDetector` is unavailable/incomplete (no runtime CDN dependency).
- **W5-02 (NIC e-Invoice `1.1` vs `1.03`/`1.04`):** Separated JSON payload `Version: "1.1"` (`NIC_EINVOICE_PAYLOAD_SCHEMA_VERSION`) from IRP API path version `"1.03"`/`"1.04"`.

---

## 6. `docs/QA/BLOCKED.md` Disposition Table

| ID        | Topic                                     | Status after W5                       | Action / Safe Fallback                                                                                    |
| --------- | ----------------------------------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `BLK-010` | Statutory GST rates/thresholds/dates      | Active (`prod_enabled = false`)       | Fetched facts cited in `docs/ca-signoff.md`; owner-entered presets with `"Check with your accountant"`    |
| `BLK-011` | Human CA/CMA wet-ink sign-off             | Active                                | Highest status stays `AI-CA-INTERIM-APPROVED`; human sign-off required before launch                      |
| `BLK-013` | Rate presets schedule                     | Interim unblocked                     | Scheduled post-merge under `BLK-010`                                                                      |
| `BLK-014` | E-invoice schema vs IRP API version       | **RETIRED & Corrected (2026-11-30)**  | JSON payload emits `"Version": "1.1"`; IRP API paths stay `v1.03`/`v1.04` (`prod_enabled = false`)        |
| `BLK-015` | Live NIC IRP client                       | Blocked by `BLK-001` credentials      | Contracts & fixtures pass; `prod_enabled = false`                                                         |
| `BLK-016` | Statutory PDF invoice template            | Interim unblocked                     | Standard print active; final statutory review post-merge                                                  |
| `BLK-017` | Official GSTN UQC mapping table           | Interim unblocked                     | Free-text units + conversions active                                                                      |
| `BLK-040` | Real iOS Safari camera & Share Sheet      | Open (hardware gap)                   | UI notes Share Target is Android-only; Upload + `<input capture="environment">` photo fallback on iOS     |
| `BLK-041` | Real USB / Bluetooth HID hardware test    | Open (hardware gap)                   | Synthetic rapid-burst & property tests pass; manual pairing test required pre-launch                      |
| `BLK-042` | Full live rotating NIC `.pem` public keys | `UNRESOLVED` (portal JS-populated)    | Official sample key verified (`einvoice-qr.test.ts`); unknown `kid` fails closed to unverified label (R3) |
| `BLK-043` | Live IRP-signed QR verification           | Blocked by `BLK-001`                  | Official NIC PDF QR sample verified cryptographically                                                     |
| `BLK-044` | Live Gemini Vision API extraction         | Blocked by `GEMINI_API_KEY` + consent | Deterministic fixture provider + BLK-004 consent gate verified                                            |
| `BLK-045` | Dedicated India S3/R2/Storage bucket      | Open (`CAS-009` infra)                | Postgres `bytea` ≤ 5 MB active with 30-day draft purge (DEC-02/DEC-03)                                    |

---

## 7. Ranked Risk Register & First 5 Fixes Before Launch

### Ranked Risk Register

1. **High — Real iOS Safari & Bluetooth HID edge cases (`BLK-040`, `BLK-041`):** Only Chromium Playwright + Node `tsx` ZXing unit tests ran automatically; real WebRTC focus/camera permissions on iOS 17/18 Safari and Bluetooth scanner keyboard locales (`Tab` vs `Enter` suffix) need physical verification.
2. **High — Live rotating NIC QR public keys (`BLK-042`, `BLK-043`):** Without the live rotating `.pem` bundle synced from `einvoice1.gst.gov.in`, production e-invoice scans show `"Decoded from QR — signature not verified"`.
3. **Medium — `/s` cold-load size on 3G networks (`383.17 KB gz` total):** Route-specific JS stays isolated (`0` dashboard chunks), but root Next.js/layout bundle (~253 KB + 130 KB runtime) is heavier than a standalone micro-app on slow rural 3G.
4. **Medium — Object storage growth on high-volume accounts (`BLK-045`):** Postgres `bytea` works cleanly under 5 MB/doc & 30-day draft purge, but high-volume confirmed voucher attachments remain indefinitely until moved to cold object storage.
5. **Low — `d:\coridawn` WIP merge conflict in `choose-client.tsx`:** Owner's uncommitted WIP modifies `apps/app/src/app/choose/choose-client.tsx` (`handleLogout` SW cleanup added in T3).

### First 5 Fixes / Steps If Shipping Tomorrow

1. Load live NIC IRP `.pem` public key bundle into `qrPublicKeysByKid` config + refresh schedule (`BLK-042`).
2. Complete human CA/CMA wet-ink sign-off on `docs/ca-signoff.md` `CAS-021..030` (`BLK-011`).
3. Run the manual hardware checklist below on physical iOS Safari, Android Chrome PWA Share Target, and a USB/Bluetooth barcode gun (`BLK-040`, `BLK-041`).
4. Set `GEMINI_API_KEY` and test consent-gated label/bill OCR in staging (`BLK-044`).
5. Run `node --use-system-ca scripts/capture-bundle-budget.mjs` & split `app/layout.tsx` chrome providers from `/s/layout.tsx` if rural 3G TTFB target drops below 2s.

---

## 8. Manual Verification Checklist (<= 12 Items)

- [ ] Pair iPhone Safari over ngrok/dev tunnel (`DEV-TUNNEL.md`), verify `/s` opens rear camera via ZXing WASM 1D fallback (`EAN-13`), and scan a retail packet + QR bill.
- [ ] Verify iOS Safari `Choose photo` fallback (< 5 MB JPEG/HEIC) strips GPS EXIF metadata on upload.
- [ ] On Android Chrome, install PWA and share a supplier PDF/photo from WhatsApp/Files to Coridawn Share Target -> lands in `/capture/inbox/[id]`.
- [ ] Test a real USB/Bluetooth barcode scanner (`Enter` suffix, 20–50 ms inter-key) on `/vouchers/new?type=sales` and `/stock` count sheet; verify normal typing inside inputs is unaffected.
- [ ] Disconnect phone Wi-Fi during `/s` scanning, scan 2 barcodes + 1 photo, reconnect, and confirm IndexedDB offline queue drains without duplicates.
- [ ] Trigger desktop **Log out** (`user-menu-popover`) and confirm DevTools Application -> Service Workers & Cache Storage are cleared.
- [ ] Confirm a duplicate purchase bill (`"001"` vs `"1"`, `"INV/26-27/001"` vs `"INV-26-27-001"`) posts separately, while exact duplicate blocks until `"different bill"` reason is provided.
- [ ] Verify posted voucher `"Created from scan — view source"` opens source attachment, and confirm DB/API blocks deleting attachment while company exists.
- [ ] Switch `feat/workhub` + merge `W1..W5` cleanly resolving the single overlap in `apps/app/src/app/choose/choose-client.tsx`.
- [ ] Have human CA/CMA review `CAS-021..030` in `docs/ca-signoff.md` and `CAS-002` MasterCodes diff before toggling `prod_enabled`.
