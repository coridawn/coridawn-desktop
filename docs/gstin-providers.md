# GSTIN Auto-Fetch, GSP & E-Invoice / E-Way Provider Guide

Last updated: 2026-11-18

Indisoftpro supports zero-cost offline validation by default and cleanly plugs into GST Suvidha Providers (GSPs) / NIC Sandbox when API credentials are supplied via environment variables. No paid GSP subscription is bundled or required to start using the app.

## 1. Environment Switch: `INDI_GSTIN_PROVIDER`

| Value | Behavior when lookup is triggered | Cost |
| :--- | :--- | :--- |
| `auto` *(default)* | Uses live/sandbox GSP if `GSP_CLIENT_ID` & `GSP_CLIENT_SECRET` are set; otherwise performs offline Mod-36 checksum + PAN entity derivation + 24h DB cache + optional local mock preview explicitly labelled `MOCK`. | Free |
| `sandbox` | Forces NIC / Sandbox GSP HTTP endpoint (`GSP_BASE_URL`) when `GSP_CLIENT_ID` & `GSP_CLIENT_SECRET` are present; throws an honest configuration error if missing. | Free sandbox |
| `mock` | Validates GSTIN Mod-36 locally and returns deterministic synthetic taxpayer metadata marked `isMock: true` (never claims live GSTN status). | Free |
| `manual` | Performs strictly offline Mod-36 validation, state code extraction, PAN derivation, and entity type inference (`requiresManualEntry: true`); user enters legal/trade name directly. | Free |

## 2. Official GSP / NIC Providers in India

1. **NIC IRP & E-Way Bill Portal (Government Direct / Sandbox)**
   - Docs: `https://einv-apisandbox.nic.in/` and `https://einvoice1.gst.gov.in/`
   - Auth: Registered taxpayer/GSP `client_id`, `client_secret`, ASP username/password, and RSA-2048 public key encryption for app-key exchange.
   - Notes: Direct IRP access requires turnover qualification or empanelled GSP route. Indisoftpro's `SandboxGspAdapter` & `mockEInvoiceProvider` mirror the NIC Schema v1.1 (`DocDtls`, `SellerDtls`, `BuyerDtls`, `ValDtls`, `ItemList`).
2. **MasterGST / Alankit / Cygnet / ClearTax / IRIS GSP**
   - Sandbox tier: Usually free time-limited developer sandbox keys; production billing is typically per-API-call or annual GSTIN slab.
   - Supported endpoints mapped cleanly behind `GspProvider` (`packages/services/src/gst/gsp-adapter.ts`):
     - Public GSTIN Search (`Search Taxpayer`) -> populated into `gstin_lookup_cache` (24-hour TTL).
     - Generate IRN (`POST /eicore/v1.03/Invoice`), Cancel IRN (within 24h statutory limit), Generate E-Way Bill (`POST /eiewb/v1.03/ewaybill`).

## 3. UI Transparency Rules

- Every live lookup result caches normalized registration details in `gstin_lookup_cache` with RLS enabled and logs an audit entry.
- Whenever GSP credentials are absent, E-Invoice / E-Way / GSTIN screens clearly display **"Connect GSP"** (honest configuration notice) and label any local test simulation **`MOCK`** or **`SANDBOX`** so mock output can never be mistaken for statutory government filings.
