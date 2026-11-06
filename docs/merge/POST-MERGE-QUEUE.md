# Post-Merge Queue: Statutory & Deferred Engineering

This queue documents statutory compliance features, government portal integrations, and deferred workflows identified during the pre-launch interim review (`docs/ca-interim-review.md`) and dual-branch merge.

Per merge rule **STEP 6.1**, statutory features requiring live portal credentials or production compliance toggles are deferred from the release merge to maintain `prod_enabled = false` everywhere and preserve audit integrity.

---

## 1. Live Statutory Portal Integrations (`prod_enabled = false`)

### PMQ-01: Direct E-Invoice Portal (IRP / NIC) Transmission API

- **Statutory Reference**: Notification No. 10/2023-Central Tax, CGST Rule 48(4), Schema INV-01 (`CAS-012`).
- **Current Status**: Local payload generation, JSON schema validation, and QR code mock data implemented. Flag `prod_enabled = false`.
- **Deferred Tasks**:
  1. GSP / NIC API integration (authentication, token refresh, encrypted transmission over TLS 1.3).
  2. Generation and recording of official 64-character IRN and signed QR code bitmap.
  3. 24-hour statutory cancellation workflow with automated prompt to issue GST Credit Note after the 24-hour window expires.
  4. Integration with asynchronous queue worker (`QStash`) for retry handling and status polling.

### PMQ-02: Direct E-Way Bill (NIC) Transmission API

- **Statutory Reference**: CGST Rule 138 (`CAS-012`).
- **Current Status**: Consignment threshold logic (₹50,000 inter-state / intra-state configurable), distance-to-validity days calculator, and vehicle number regex validation implemented. Flag `prod_enabled = false`.
- **Deferred Tasks**:
  1. NIC E-Way Bill API connector (Part-A and Part-B generation).
  2. Automated PIN-to-PIN statutory distance calculation using NIC distance API.
  3. Consolidated E-Way Bill generation and multi-vehicle consignment tracking.
  4. In-transit vehicle update and extension of validity workflows before expiry.

---

## 2. Statutory Audit & MCA Compliance Enforcements

### PMQ-03: Statutory Year-End Period Lock & Audit Freeze

- **Statutory Reference**: Section 128(5) of Companies Act, 2013 & Section 36 of CGST Act, 2017 (`CAS-015`).
- **Current Status**: Financial year master and basic period validation implemented.
- **Deferred Tasks**:
  1. Formal "Lock Financial Year" workflow preventing back-dated voucher creation or modification.
  2. Multi-user CA/Auditor unlock request workflow with mandatory recorded reason and two-factor confirmation.
  3. Hard prohibition of company deletion or voucher purge within statutory 8-year retention window.

### PMQ-04: Automated Daily India Cloud Region Verification

- **Statutory Reference**: MCA Rule 3(5) of Companies (Accounts) Rules, 2014 (`CAS-009`).
- **Current Status**: Environment variable `DB_REGION_INDIA_COMPLIANT` documented in runbooks.
- **Deferred Tasks**:
  1. Production startup health check verifying PostgreSQL and S3-compatible storage endpoints are geocoded to AWS Mumbai (`ap-south-1`) or Hyderabad (`ap-south-2`).
  2. Automated daily backup integrity validation with automated checksum verification.

---

## 3. Advanced Accounting & Master Import Enhancements

### PMQ-05: Vyapar & Busy Desktop Import Bridges

- **Statutory Reference**: Migration Channels Policy (`UR-001`).
- **Current Status**: Rejection notice for binary folders (.900/tsf/desktop DBs) active. Tally XML bridge and generic CSV/Excel import supported.
- **Deferred Tasks**:
  1. Pre-configured Excel header alias mappings tailored specifically for Vyapar and Busy desktop export reports.
  2. Multi-tax rate party and item bulk importer wizard with preview and duplicate resolution.

### PMQ-06: Job Work & Payroll Full Workflow Pipelines

- **Statutory Reference**: TallyPrime predefined voucher types 17, 18, 21, 22, 23, 24 (`CAS-013`).
- **Current Status**: Master voucher types seeded in `voucher_type` table.
- **Deferred Tasks**:
  1. Job Work In / Job Work Out delivery challan tracking under Section 143 of CGST Act.
  2. Attendance register integration and monthly payroll voucher generation pipeline.

### PMQ-07: Statutory GST Return Generation (GSTR-1, GSTR-3B)

- **Statutory Reference**: CBIC GSTR-1 and GSTR-3B return formats.
- **Current Status**: Tax calculation engine and ledger tax accounts verified.
- **Deferred Tasks**:
  1. Outward supplies return (GSTR-1) offline JSON utility schema exporter.
  2. Summary return (GSTR-3B) table auto-population (Table 3.1 outward taxable supplies, Table 4 eligible ITC).
  3. B2C Large (> ₹2.5 Lakh inter-state) line-level segregation.
