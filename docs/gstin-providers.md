# GSTIN Auto-Fetch, GSP & E-Invoice / E-Way Provider Guide

Last updated: 2026-12-10

Coridawn supports zero-cost offline validation by default and cleanly plugs into **gstinapi.in** (and optional NIC IRP / GSP credentials) when API credentials are supplied via environment variables. No paid GSP subscription is bundled or required to start using the app.

## 1. Environment Switch: `INDI_GSTIN_PROVIDER`

| Value              | Behavior when lookup is triggered                                                                                                                                                                                                                                                                                                                          | Cost                  |
| :----------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------- |
| `auto` _(default)_ | Uses live **gstinapi.in** (`GSTINAPI_API_KEY`) when configured (falling back to legacy `GSP_*` if present); otherwise performs offline Mod-36 checksum + PAN entity derivation + cache (`statutory_verification_cache`, 24h/30d TTL). Automated test suites (`VITEST`) stay isolated offline unless `GSTINAPI_LIVE_TESTS=1`. | API usage / Free tier |
| `gstinapi` / `sandbox` | Forces live gstinapi.in or GSP endpoint when credentials are present; throws an honest configuration error if missing.                                                                                                                                                                                                                              | API usage             |
| `mock`             | Validates GSTIN Mod-36 locally and returns deterministic synthetic taxpayer metadata marked `isMock: true` (never claims live GSTN status).                                                                                                                                                                                                                | Free                  |
| `manual`           | Performs strictly offline Mod-36 validation, state code extraction, PAN derivation, and entity type inference (`requiresManualEntry: true`); user enters legal/trade name directly.                                                                                                                                                                        | Free                  |

## 2. Live gstinapi.in Integration & Endpoint Mapping

Set `GSTINAPI_API_KEY` and `GSTINAPI_BASE_URL` (default `https://www.gstinapi.in`) in `.env` (per-tenant NIC IRP & E-Way sub-user credentials are stored encrypted per company on `/gst/settings`):

1. **Auth (`GstinApiClient`)**: Single-step header `x-api-key: <GSTINAPI_API_KEY>` on native `fetch` against `https://www.gstinapi.in`. All responses follow `{ success: boolean, data?, error? }`. Pre-flight Mod-36 GSTIN and PAN regex validation fail fast locally with zero network calls.
2. **GSTIN Search & Auto-fill**: `GET /v1/gstin/{gstin}` (24-hour DB cache) -> Legal/Trade Name, Constitution, Taxpayer Type (Regular vs Composition), Status (`Active`/`Cancelled`/`Suspended`), Registration/Cancellation Date, State Code, Address, City, Pincode.
3. **Vendor Return Track (Sec. 16(2)(aa))**: `GET /v1/gstin/{gstin}/complete` (plus `/compliance` and `/returns`) -> Filing frequency (`Monthly` vs `QRMP`), `gstr1_filed_till`, `gstr3b_filed_till`, and `"ITC Safe"` vs `"ITC at Risk (GSTR-1 Pending)"`.
4. **PAN-to-GSTIN Discovery & TDS Check (Sec. 194C / Sec. 206AA)**: `GET /v1/pan/{pan}/gstins` (and `/gstin-list`) -> Entity category (`Individual/HUF` 1% vs `Company/Firm/LLP` 2%) & Inoperative PAN alert (`20%` u/s 206AA).
5. **HSN / SAC Lookup**: `GET /v1/hsn/{code}` for AI line-item classification.
6. **Vendor Watchlists**: `POST /v1/watchlists`.
7. **Live E-Invoice (IRN) & E-Way Bill**: `POST /v1/einvoice`, `POST /v1/einvoice/cancel`, `POST /v1/ewaybill`, `POST /v1/ewaybill/cancel`, `POST /v1/ewaybill/pdf`.

## 3. UI Transparency Rules

- Every live lookup result caches normalized registration details in `gstin_lookup_cache` / `public_lookup_cache` with a 24-hour TTL and logs an audit entry.
- Whenever GSP credentials are absent, E-Invoice / E-Way / GSTIN screens clearly display **"Connect GSP"** (honest configuration notice) and label any local test simulation **`MOCK`** or **`TEST`** so mock output can never be mistaken for statutory government filings.
