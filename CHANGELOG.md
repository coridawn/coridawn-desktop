# Changelog

All notable changes for the `0.1.0` private-beta release are documented below.

## [0.1.0] - 2026-11-30 (Private Beta)

### Universal Capture (Waves 1–5)
- **W1 (Barcode Scanner & Item Capture):** Keyboard-wedge HID barcode scanner hook (`maxInterKeyMs=35`), AI product label extraction draft flow, GS1 check-digit validation (`EAN-8`/`UPC-A`/`EAN-13`/`GTIN-14`), stock-count scan sessions, and `/api/capture/resolve-barcode`.
- **W2 (Phone Companion `/s`):** Single-use 8-digit PIN & QR pairing (`/s`, `/s/[token]`), bearer-isolated `/api/capture/pair` and `/api/capture/ingest`, offline IndexedDB upload queue, SSE desktop notifications, and strict separation from desktop cookie APIs.
- **W3 (Bulk Intake & Quick-Count):** Web Share Target intake (`/api/capture/share-target`), multi-camera photo burst batching, and desktop capture inbox quick-create/count flows.
- **W4 (Document Inbox & Statutory Hardening):** Draft-only OCR/PDF invoice extraction (`document-pipeline.ts`), side-by-side split-screen review & kernel-backed confirmation (`POST /api/capture/documents/[id]/confirm`), DB storage (`bytea <= 5 MB`), 30-day draft expiration cleanup (`DEC-02`), immutable posted attachments trigger, and DB-enforced purchase duplicate invoice guard (Migration #73).
- **W5 (Verification & Hardening):** Self-hosted `zxing-wasm@3.1.8` lazy 1D barcode fallback (`/wasm/zxing_reader.wasm`), `/s` two-part bundle budget check (`scripts/capture-bundle-budget.mjs`), service-worker/cache purge on logout, PDF parser timeout/size/JS bounds, live NIC vs `GST_STATES` diff audit, and `pnpm audit` remediation.

### Go-Live Readiness (G1–G12)
- **G1–G2:** Centralized `ROOT_DOMAIN`-derived origin/host/cookie helpers (`@indisoftpro/config/urls`), `421 Misdirected Request` host guards in `app`/`accounts`/`web` proxies, cross-subdomain auth cookies (`Domain=.<ROOT>`), Resend production OTP delivery, parent-domain WebAuthn `rpID`, and real Chromium Playwright proof on `accounts.localtest.me` / `app.localtest.me`.
- **G3–G6:** Added minimal public marketing site (`apps/web`, `SITE_INDEXING=off` default), removed third-party UI brand references, added production safety/invite-only guards (`packages/config/src/env.ts`, `instrumentation.ts`), standardized security headers (`CSP-Report-Only`, HSTS `max-age=300`, COOP, `robots.ts`, `TRUST_CLOUDFLARE_PROXY`-gated IP helper), pure liveness `/api/health`, rate-limited `/api/health/ready`, and log redaction helpers (`packages/config/src/http.ts`).
- **G7–G12:** Added `.nvmrc` (`22`), per-app Vercel Hobby configs (`bom1`, `maxDuration: 60`, `--frozen-lockfile`), `.env.production.example`, TLS/direct-connection migration guards (`packages/db`), `db:migrate:prod`, `db:seed:reference`, `db-prod-preflight.mjs`, `docs/deploy/sql/create-app-role.sql`, `CRON_SECRET`-authenticated `/api/internal/jobs/tick` with Postgres advisory lock + daily Vercel Hobby cron (`0 5 * * *`), CI updates, `scripts/smoke-live.mjs`, and release runbooks.
