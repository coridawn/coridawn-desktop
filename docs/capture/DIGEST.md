# Universal Capture W5 — Command Evidence Digest

**Branch:** `feat/capture-w5-hardening` (`D:\wt-capture`) | **Date:** 2026-11-30 IST

## 1. `/s` Bundle Split, `zxing-wasm` Gating & Dashboard Chunk Check
- **First-load JS (`node scripts/capture-bundle-budget.mjs`):** `/s` & `/s/[token]` = `129.72 KB gz` Next shared runtime + `265.72 KB gz` route/layout chunks (`<= 291.48 KB gz` budget; `395.44 KB gz` total, 24 chunks) vs `/capture/inbox` (`950.12 KB gz` route-specific).
- **Lazy chunks (`apps/app/.next/static/chunks/`, `inFirstLoad: false`):** `1inr9uil871xb.js` (`0.83 KB gz` / `1,426 B` raw) + `3e9sqobhgkc6v.js` (`12.69 KB gz` / `37,664 B` raw) = **`13.52 KB gz`** (`39,090 B` raw), plus self-hosted `apps/app/public/wasm/zxing_reader.wasm` (`403.12 KB gz` / `946,307 B` raw).
- **Chromium `BarcodeDetector` gating:** **No lazy load when native full support exists.** `companion-client.tsx` (L351–370) awaits `hasNativeFullBarcodeDetector()` (`barcode-fallback.ts` L12–30 checking `ean_13`, `ean_8`, `upc_a`, `code_128`, `qr_code`); `initZxingFallback()` (`import("zxing-wasm/reader")`, L52) only runs when `!hasFullNative`.
- **Dashboard chunks on `/s`:** **`0`** hits for `recharts`, `@tanstack/react-table` (`useReactTable`), or `@xyflow/react` (`ReactFlowProvider`).

## 2. `pnpm audit --audit-level=low` Findings (`sharp`, `pdf-parse`, `jsqr`, `zxing-wasm`)
- **`pnpm audit --audit-level=low --json`** (1,087 workspace deps: 839 prod, 189 dev, 186 optional): **`0` advisories** at any severity (`info`/`low`/`moderate`/`high`/`critical`) for `sharp@0.35.5` (`Apache-2.0`), `pdf-parse@2.4.5` (`Apache-2.0`), `jsqr@1.4.0` (`Apache-2.0`), and `zxing-wasm@3.1.8` (`MIT`).
- Unrelated workspace moderate advisories (`3` total): `esbuild <=0.24.2` (dev `drizzle-kit`/`vitest`), `uuid 8.3.2` (`packages/importers>exceljs`), `minimatch 10.2.6` (`eslint`). Verified lockfile SHA-512 integrity hashes; no capture package changes required.

## 3. Migration #73 (`202611301100_capture_w5-hardening.sql`) & Seeded Data Pre-Check
- **Exact SQL summary:** (1) `CREATE OR REPLACE FUNCTION public.norm_purchase_invoice_no(raw)` -> `lower(regexp_replace(btrim($1), '\s+', ' ', 'g'))`; (2) `ALTER TABLE public.voucher ADD CONSTRAINT chk_voucher_dup_override_nonempty CHECK (duplicate_override_reason IS NULL OR btrim(duplicate_override_reason) <> '') NOT VALID`; (3) `CREATE OR REPLACE FUNCTION public.prevent_posted_attachment_mutation()` allowing `DELETE` when `app.allow_erasure = 'on'` or parent `company` no longer exists; (4) `voucher_attachments_blob_id_fkey` rebuilt with `ON DELETE CASCADE`; (5) `trg_capture_blobs_protect_attached` + `prevent_attached_blob_delete()` blocking direct `capture_blobs` deletes while company exists.
- **Row non-mutation:** `Select-String '^\s*(UPDATE|DELETE)\b'` = `0` matches (`NOT VALID` check + DDL/triggers only; zero existing rows updated or deleted).
- **Seeded Dev DB dup pre-check (`localhost:54330`, read-only):** `companies=24`, `posted_purchases=10`, `capture_docs=0` -> **`0` duplicate purchase groups flagged** (`[]`).

## 4. `docs/capture/TEST_MATRIX.md` Counts & Unrun Items
- **Row counts (`20` rows):** `19` Covered / PASS (incl. 18 unit/integration/E2E rows + T9 scheduled sweep passing 10/10 in `capture-documents.test.ts`), `0` explicit `NOT RUN` rows in table, `1` `BLOCKED` row (live external providers & physical devices).
- **Unrun (`NOT RUN` / `BLOCKED`) Security & E2E items:**
  - **Playwright Firefox & WebKit suites:** `NOT RUN` (only `--project=chromium` executed, `5/5` pass).
  - **Live hosted Gemini Vision OCR (`BLK-044`):** `NOT RUN` (no `GEMINI_API_KEY`; consent-gate + PII-masked fixture hooks tested).
  - **Live NIC IRP / rotating `.pem` QR keys (`BLK-015`/`BLK-042`/`BLK-043`) & Cashfree webhooks (`BLK-032`):** `BLOCKED` (`prod_enabled=false`; official PDF RS256 sample + mock webhooks tested).
  - **Physical iOS Safari camera / Android Share Target / USB-Bluetooth HID (`BLK-040`/`BLK-041`):** `BLOCKED` (covered via `zxing-wasm` EAN-13 unit test, burst property tests, and Chromium E2E).

## 5. T5 ESLint Warnings on Added/Changed Lines
- **`0` warnings (`0` errors, `0` warnings)** across all lines added or modified in W1–W5 (`43` `apps/app` + `28` `packages/*` `.ts/.tsx/.js` files). Full `pnpm lint` keeps the exact baseline (`110` `apps/app`, `104` `packages/ui`); `company-switcher-popover.tsx:228` (`exhaustive-deps`) is outside our 2 added lines (`L28`, `L276` via `git diff -U0`).

## 6. T11 NIC MasterCodes vs Indisoftpro State-Master Diff (1 line per diff)
- `25`: NIC `"DAMAN AND DIU"` vs Indisoftpro `"Daman and Diu (legacy)"` (`active=false, legacy=true` after 26 Jan 2020 UT merger into `26`).
- `26`: NIC `"DADRA AND NAGAR HAVELI"` vs Indisoftpro statutory merged name `"Dadra and Nagar Haveli and Daman and Diu"` (`active=true`).
- `28`: Omitted by NIC; kept in `GST_STATES`/`GST_STATES_SEED` as `"Andhra Pradesh (legacy, before bifurcation)"` (`active=false, legacy=true`) for Tally imports.
- `35`: NIC short `"ANDAMAN AND NICOBAR"` vs Indisoftpro full `"Andaman and Nicobar Islands"`.
- `96`: Present in NIC (`"OTHER COUNTRIES"`); omitted from Indisoftpro (`CAS-002` standardizes overseas POS on `99`).
- `99`: Present in NIC (`"OTHER COUNTRIES"`), `GST_POS_STATES` (40), & `GST_STATES_SEED` (40); excluded from domestic GSTIN-issuer `GST_STATES` (39).

## 7. Real Defects Exposed by W5 Tests (1 line each)
- `packages/services/src/capture/document-pipeline.ts`: `normalizePurchaseInvoiceNo` stripped `[^A-Z0-9]` (collapsing `"001"`/`"1"` & `"/"`/`"-"` against R8) and omitted non-cash `partyAccountId` key fallback + blank-override check.
- `apps/app/src/app/api/capture/documents/[id]/blob/route.ts`: Executed `createSql()`/`withTenantTx` raw SQL in the route handler (violating R1); moved into `getCaptureDocumentPrimaryBlob` in `document-pipeline.ts`.
- `packages/services/src/gst/einvoice-schema.ts`: Conflated IRP API path `"1.03"` with JSON payload `"Version"`, causing `einvoice.ts:242` to emit `"Version": "1.03"` instead of `"1.1"`.
- `apps/app/public/sw.js`: Declared unused `SW_VERSION` (`no-unused-vars` error) and lacked `activate`/`CLEAR_CACHES` cache eviction + logout SW teardown in logout callers.
- `packages/db/migrations/202611292000` (`prevent_posted_attachment_mutation` & FK): Blocked `DELETE FROM public.company` DPDP cascade on posted `voucher_attachments`; fixed via Migration #73.
- `packages/services/src/capture/sessions.ts`: `purgeExpiredCaptureSessions` referenced non-existent `capture_sessions.updated_at` (fixed to `last_activity_at`), masking per-company purge counts in `automation/index.ts`.
