# GSTIN Auto-Fetch, GSP & E-Invoice / E-Way Provider Guide

Last updated: 2026-11-18

Indisoftpro supports zero-cost offline validation by default and cleanly plugs into GST Suvidha Providers (GSPs) / NIC Sandbox when API credentials are supplied via environment variables. No paid GSP subscription is bundled or required to start using the app.

## 1. Environment Switch: `INDI_GSTIN_PROVIDER`

| Value              | Behavior when lookup is triggered                                                                                                                                                                                                                                                                                                                  | Cost                  |
| :----------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------- |
| `auto` _(default)_ | Uses live **Sandbox.co.in** (`SANDBOX_API_KEY` & `SANDBOX_API_SECRET`) when configured (falling back to legacy `GSP_*` if present); otherwise performs offline Mod-36 checksum + PAN entity derivation + cache (`statutory_verification_cache`, 7d/30d TTL). Automated test suites (`VITEST`) stay isolated offline unless `SANDBOX_LIVE_TESTS=1`. | API usage / Free tier |
| `sandbox`          | Forces live Sandbox.co.in or GSP endpoint when credentials are present; throws an honest configuration error if missing.                                                                                                                                                                                                                           | API usage             |
| `mock`             | Validates GSTIN Mod-36 locally and returns deterministic synthetic taxpayer metadata marked `isMock: true` (never claims live GSTN status).                                                                                                                                                                                                        | Free                  |
| `manual`           | Performs strictly offline Mod-36 validation, state code extraction, PAN derivation, and entity type inference (`requiresManualEntry: true`); user enters legal/trade name directly.                                                                                                                                                                | Free                  |

## 2. Live Sandbox.co.in Integration & Endpoint Mapping

Set `SANDBOX_API_KEY`, `SANDBOX_API_SECRET`, and `SANDBOX_BASE_URL` (default `https://api.sandbox.co.in`) in `.env` (per-tenant NIC IRP & E-Way sub-user credentials are stored encrypted per company on `/gst/settings`):

1. **Auth Lifecycle (`SandboxClient`)**: `POST /authenticate` with `x-api-key`, `x-api-secret`, and `x-api-version: 1.0`. The returned JWT `access_token` is cached in memory with a 23-hour TTL, single-flight dedup, and a single auto-retry on HTTP `401`. Downstream calls pass raw `Authorization: <access_token>` (no `Bearer ` prefix).
2. **GSTIN Search & Auto-fill**: `POST /gst/compliance/public/gstin/search` (7-day cache) -> Legal/Trade Name, Constitution, Taxpayer Type (Regular vs Composition), Status (`Active`/`Cancelled`/`Suspended`), Address, Nature of Business. Business phone and email are not part of the fields currently mapped by this integration and must be entered manually.
3. **Vendor Return Track (Sec. 16(2)(aa))**: `POST /gst/compliance/public/gstrs/track` -> Filing frequency (Monthly vs QRMP) & `"ITC Safe"` vs `"ITC at Risk (GSTR-1 Pending)"`.
4. **PAN & TDS Check (Sec. 194C / Sec. 206AA)**: `POST /kyc/pan/verify` -> Entity category (`Individual/HUF` 1% vs `Company/Firm/LLP` 2%) & Inoperative PAN alert (`20%` u/s 206AA).
5. **IFSC & Bank Account Verification**: `GET /bank/{ifsc}` and `GET /bank/{ifsc}/accounts/{account_number}/penniless-verify` (30-day cache).
6. **Live E-Invoice (IRN) & E-Way Bill**: `POST /gst/compliance/e-invoice/tax-payer/authenticate`, `POST /gst/compliance/e-invoice/tax-payer/invoice`, `.../cancel`, and `.../e-way-bill`.

## 3. UI Transparency Rules

- Every live lookup result caches normalized registration details in `gstin_lookup_cache` with RLS enabled and logs an audit entry.
- Whenever GSP credentials are absent, E-Invoice / E-Way / GSTIN screens clearly display **"Connect GSP"** (honest configuration notice) and label any local test simulation **`MOCK`** or **`SANDBOX`** so mock output can never be mistaken for statutory government filings.
