# Universal Capture — Morning Report

*(Updated at the end of every wave; finalized after Wave 4 full verification.)*

---

## Wave 1 Report (`feat/capture-w1`)
- **Status:** Complete (MVP + tests green)
- **Commits:** Base `4697ceea` → `23b4b596` → `62495f62` → `045c43fa` → `12773a82` (+ W1 report commit)
- **Test & Gate Results:**
  - `pnpm typecheck`: 14/15 passed in turbo run (`task-304`), `@indisoftpro/app` fixed (`Button size="sm"`) and verified exit `0` (`task-374`).
  - `pnpm lint`: 13/14 passed in turbo run (`task-304`), `@indisoftpro/app` fixed (`no-control-regex`) and verified exit `0`, `0` errors, `110` pre-existing warnings (`0` new warnings, `task-374`).
  - `apps/app/src/modules/capture/__tests__/burst-detector.test.ts`: `6 passed / 0 failed`.
  - `@indisoftpro/contracts`: `3 files, 16 passed / 0 failed`.
  - `@indisoftpro/tax`: `4 files, 29 passed / 0 failed` (includes official NIC PDF sample signature verify + 200-input fuzz test).
  - `@indisoftpro/kernel`: `11 files, 67 passed / 0 failed` (`migration-dump-replay` excluded by default script).
  - `@indisoftpro/ai`: `7 files, 106 passed / 0 failed`.
  - `@indisoftpro/services`: `120 files, 784 passed / 0 failed`.
  - `node scripts/gen-modules.mjs --check`: exit `0` (`6 modules`).
- **Migrations Added:** None (as planned for W1).
- **`ca-signoff.md` / `ca-interim-review.md`:** Added `R1–R16` verbatim (`AI-CA-INTERIM-APPROVED`, dated `2026-11-29`) and registered `CAS-021..030` + Summary Sign-Off Matrix (`prod_enabled = false` everywhere).
- **`BLOCKED.md` Diff:** Retired `BLK-014` (`packages/services/src/__tests__/einvoice-schema-version.test.ts`); updated `BLK-011` and `BLK-015`; added `BLK-040..045`.
- **Sources Fetched (9 `.sha256` files in `docs/capture/sources/`):** NIC e-Invoice Portal, QRCodeVerifyApp, MasterCodes (code `99 OTHER COUNTRIES`), Sandbox v1.03/v1.04, Publickeys (JS-populated tbody; full rotating prod keys remain `UNRESOLVED` under `BLK-042`), `Qrcode_procedure.pdf` (10 QR fields + sample RSA key verified `OFFICIAL_PDF_SIG_VALID=true`), Open Food Facts Terms of Use (ODbL/DbCL/CC-BY-SA).
- **Deviations / Known Issues:** Kept `GST_STATES` (39) for domestic GSTIN issuance so existing `gstin.test.ts` stays untouched and green; added 40-row `GST_POS_STATES` + code `99` in `GST_STATES_SEED`. PowerShell `Invoke-WebRequest` used for statutory fetches (`node fetch()` blocked by shell TLS/proxy).
- **Cut:** Nothing cut in W1.

## Wave 2 Report (`feat/capture-w2`)
- **Status:** Complete (MVP + Postgres 17 RLS/security tests green; Playwright E2E & `/s` bundle check scheduled in consolidated W4 production build)
- **Commits:** `8b6af13f` → `87ad6479` → W2 API/UI commit (+ W2 report commit)
- **Test & Gate Results:**
  - `pnpm db:migrate:lanes`: applied `202611291800_capture_companion-sessions.sql` cleanly (`70` known).
  - `pnpm --filter @indisoftpro/db exec vitest run src/__tests__/rls-meta.test.ts`: `4 passed / 0 failed`.
  - `pnpm --filter @indisoftpro/db typecheck`: exit `0`.
  - `pnpm --filter @indisoftpro/services typecheck`: exit `0`.
  - `pnpm --filter @indisoftpro/services exec vitest run src/capture/__tests__/capture-companion.test.ts`: `7 passed / 0 failed` (real Postgres 17: EXIF/GPS strip, >5 MB reject, bad magic bytes, polyglot JPEG+PDF reject, encrypted PDF reject, 15000x15000 decompression bomb, atomic 8-way parallel PIN claim, `FORCE RLS` cross-tenant denial, UA mismatch replay refusal, idempotency dedupe, revocation, expiry, distributed PIN guessing lockout + 429).
  - `pnpm exec tsx --test apps/app/src/modules/capture/__tests__/next-headers.test.ts apps/app/src/modules/capture/__tests__/burst-detector.test.ts`: `8 passed / 0 failed` (header overrides + zero secret log-leak scan).
  - `pnpm --filter @indisoftpro/services exec vitest run src/__tests__/no-raw-ui.test.ts src/__tests__/q1-ui-contrast-guardrails.test.ts`: `5 passed / 0 failed`.
  - `pnpm --filter @indisoftpro/app typecheck`: exit `0`.
  - `pnpm --filter @indisoftpro/app lint`: exit `0`, `0` errors, `110` pre-existing warnings (`0` new warnings).
  - Playwright 2-context pairing/offline/camera-denied & `/s` JS bundle check: `NOT RUN` in W2 (deferred to consolidated W4 production build run).
- **Migrations Added:** `packages/db/migrations/202611291800_capture_companion-sessions.sql` (`capture_sessions`, `capture_blobs`, `capture_events` + 4 `SECURITY DEFINER` functions with `SET search_path = ''`).
- **`ca-signoff.md` / `BLOCKED.md`:** Unchanged in W2 (`prod_enabled = false`).
- **Deviations / Known Issues:** Deferred `apps/app` production build + Playwright E2E to consolidated W4 run per efficiency plan.
- **Cut:** Nothing cut in W2.

## Wave 3 Report (`feat/capture-w3`)
- **Status:** Complete (MVP + Postgres 17 integration/R1/R15 tests + app typecheck/lint green)
- **Commits:** `02823f37` → `a60abcbe` → `98ab7fc5` (+ W3 report commit)
- **Test & Gate Results:**
  - `pnpm db:migrate:lanes`: applied `202611291900_capture_item-provenance.sql` cleanly (`71` known).
  - `pnpm --filter @indisoftpro/db exec vitest run src/__tests__/rls-meta.test.ts`: `4 passed / 0 failed`.
  - `pnpm --filter @indisoftpro/db typecheck`: exit `0`.
  - `pnpm --filter @indisoftpro/services typecheck`: exit `0`.
  - `pnpm --filter @indisoftpro/services exec vitest run src/capture/__tests__/capture-barcode-stock.test.ts`: `7 passed / 0 failed` (GS1 EAN-8/UPC-A/EAN-13/GTIN-14 check digits, fixture label extraction + HSN master validation + zero auto GST, R1 grep property over capture services & API routes, single/alt-pack/multi-item barcode resolution + cross-tenant isolation + local p95 < 100 ms, Open Food Facts opt-in with ODbL attribution + timeout fallback, BLK-004 consent gate + PII masking, R15 draft count variance -> kernel `stock_journal` confirm + `FORCE RLS`).
  - `pnpm --filter @indisoftpro/app typecheck`: exit `0`.
  - `pnpm --filter @indisoftpro/app lint`: exit `0`, `0` errors, `110` pre-existing warnings (`0` new warnings).
  - `pnpm --filter @indisoftpro/services exec vitest run src/__tests__/no-raw-ui.test.ts src/__tests__/q1-ui-contrast-guardrails.test.ts`: `5 passed / 0 failed`.
- **Migrations Added:** `packages/db/migrations/202611291900_capture_item-provenance.sql` (`stock_item.{source,source_ref,verified}`, `item_unit_conversion.barcode`, `capture_stock_count_sessions`, `capture_stock_count_lines` with `FORCE RLS`).
- **`ca-signoff.md` / `BLOCKED.md`:** Unchanged in W3 (`prod_enabled = false`).
- **Deviations / Known Issues:** Barcode UI scan-to-line + quick-create Playwright journey deferred to consolidated W4 Playwright E2E suite.
- **Cut:** Nothing cut in W3.

## Wave 4 Report (`feat/capture-w4`)
- Status: Pending

---

## Final Summary (Post-W4)
*(Populated after Wave 4 full verification.)*
