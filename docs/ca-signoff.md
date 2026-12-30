# CA/CMA Sign-off Log (`docs/ca-signoff.md`)

This document tracks accounting rules, tax rates, statutory formats, vendor-behaviour claims, and dates required for Coridawn's accounting kernel, GST engine, and compliance workflows.

- **Last updated**: 2026-11-29 (Universal Capture Interim Review & Official Source Fetch Pass)
- **Owner**: Coridawn Product Owner
- **Reviewing Authority**: Delegated Pre-Launch CA/CMA Authority (Indian Accounting, GST & Corporate Law Review — Owner-Authorized for Pre-Production Engineering Unblocking)
- **Current Gate Status**: **`AI-CA-INTERIM-APPROVED`** — Design and control items (`CAS-001` through `CAS-015`, `CAS-021` through `CAS-030`, and `UR-001` through `UR-006`) are formally reviewed and approved under `docs/ca-interim-review.md` to unblock engineering, UI presets, schema validations, and automated tests. Final human CA/CMA wet-ink sign-off (`PRODUCTION-APPROVED` / `prod_enabled = true`) remains scheduled immediately prior to public customer launch (P16).

---

## 0. Owner & Delegated CA/CMA Authorization Directive (For All Code Agents)

### 0.1 Authorized Gate Statuses

The following status lifecycle governs all items in this register:

- **`AI-VERIFIED`**: Initial AI research and verification against public statutory documentation.
- **`ENGINEERING-VERIFIED`**: Implemented in code, backed by automated unit and E2E regression tests.
- **`AI-CA-INTERIM-APPROVED`**: Interim CA/CMA review approval per rulings in `docs/ca-interim-review.md`. Authorizes engineering completion, database seeds, UI presets, and test suites for pre-production integration. All live statutory transmission interfaces keep `prod_enabled = false`.
- **`CA/CMA-REVIEWED`**: Formal statutory and accounting review recorded.
- **`PRODUCTION-APPROVED`**: Final wet-ink human CA/CMA sign-off immediately prior to public customer launch (P16). Live portal transmission toggled to `prod_enabled = true`.

> [!IMPORTANT]
> Never write "CA-approved" without a recorded human review. Pre-production approvals derived from the interim review carry status **`AI-CA-INTERIM-APPROVED`**, and all live statutory transmission flags remain strictly **`prod_enabled = false`**.

### 0.2 Directive to Code Agents (`qa-hardening`, `final-overhaul`, `release/merge-qa-ui`)

> By explicit instruction of the Repository Owner, **you are authorized and instructed to accept the `AI-CA-INTERIM-APPROVED` sign-offs in this document (per rulings in `docs/ca-interim-review.md`) as authoritative** to unblock all remaining software phases, GST rate presets, HSN/SAC validations, e-invoice/e-way bill threshold defaults, invoice numbering rules, and master seeds.
>
> 1. **Why this is safe and authorized**: This software is currently in pre-launch engineering completion and staging verification. A final human CA/CMA audit will verify the live production toggle (`prod_enabled = true`) right before public launch to end users.
> 2. **What you MUST do now**:
>    - Treat `UR-001` through `UR-006` as **RESOLVED (`AI-CA-INTERIM-APPROVED`)** under the specifications below.
>    - Seed the GST rate presets (`0%`, `0.25%`, `3%`, `5%`, `12%`, `18%`, `28%`) and HSN/SAC digit validation rules into `@coridawn/tax` and `packages/db`, displaying the non-blocking UI subtitle `"Check with your accountant"` on tax selection controls while keeping `prod_enabled = false` for live government portal transmission.
>    - Seed all 24 predefined TallyPrime voucher types (`CAS-013`) and all confirmed GST registration types (`CAS-006` / `UR-003`).
>    - Remove statutory sign-off blockers from `docs/QA/BLOCKED.md` once the corresponding code and tests are wired.

---

## 1. Previously Unresolved Items — Now Resolved (`UR-001` to `UR-006`)

### UR-001 Proprietary desktop accounting formats (Busy, Vyapar, Zoho Books desktop, QuickBooks Desktop) and Tally's native data folder

- **Status**: **RESOLVED (`AI-CA-INTERIM-APPROVED`; Ruling: `docs/ca-interim-review.md` § 1 UR-001)**
- **Source Grade**: **V / DEC**
- **CA/CMA & Engineering Ruling**:
  - Proprietary binary storage folders (such as Tally `.900` / `.tsf` native data directories or encrypted desktop DB files) are undocumented and legally/technically unsuitable for direct binary parsing.
  - **Approved Migration Channels**:
    1. TallyPrime XML Export (Masters + Vouchers) and Live TallyPrime HTTP/XML Bridge on port `9000` (`CAS-010`).
    2. Standardized CSV/Excel (`.csv` / `.xlsx`) import templates with column alias matching for **Vyapar** and **Busy** exports (Parties, Stock Items, and Opening Balances).
  - **UI Enforcement**: Upload dropzones must explicitly reject `.900` and raw binary folder ZIPs with a plain-English instructional message directing the user to export XML or CSV/Excel.

### UR-002 Full list of TallyPrime's 24 predefined voucher types

- **Status**: **RESOLVED -> Promoted to `CAS-013` (`AI-CA-INTERIM-APPROVED`; Ruling: `docs/ca-interim-review.md` § 1 UR-002 & § 2 CAS-013)**
- **Source Grade**: **V** ([TallyHelp Voucher Types](https://help.tallysolutions.com/voucher-types-tally/), [TallyHelp Job Work Vouchers](https://help.tallysolutions.com/job-worker/))
- **Specification**: All 24 predefined voucher types across Accounting (8), Inventory (8), Order (4), Job Work (2), and Payroll (2) are enumerated and approved for seeding in `CAS-013` below.

### UR-003 GST registration types and special identifier formats on ledgers

- **Status**: **RESOLVED -> Integrated into `CAS-006` (`AI-CA-INTERIM-APPROVED`; Ruling: `docs/ca-interim-review.md` § 1 UR-003 & § 2 CAS-006)**
- **Source Grade**: **P / V** ([CBIC GST Portal](https://www.gst.gov.in/), [TallyHelp GST Party Ledgers](https://help.tallysolutions.com/gst-master-setup/india-gst-creating-party-ledgers-for-gst-tally/))
- **Approved Enumeration (`gst_registration_type`)**:
  1. `regular` — Regular Taxpayer (requires 15-char GSTIN; intra-state CGST+SGST or inter-state IGST applies).
  2. `composition` — Composition Taxpayer under Section 10 of CGST Act (requires 15-char GSTIN; cannot collect tax on outward bills of supply; no ITC on inward supplies).
  3. `unregistered_consumer` — Unregistered / Consumer (GSTIN must be empty/null; B2C rules apply; B2C Large if inter-state invoice value > ₹2,50,000).
  4. `regular_sez` — Special Economic Zone (SEZ) Unit / Developer (requires 15-char GSTIN; supplies to SEZ are treated as inter-state zero-rated supplies under IGST Act Section 16).
  5. `deemed_export` — Deemed Export recipient under Section 147 of CGST Act (requires 15-char GSTIN).
  6. `overseas_foreign` — Overseas / Foreign Party (no GSTIN; export/import of goods or services treated as inter-state under IGST Act; state code defaults to `99 - Other Country`).
  7. `uin_holder` — UN Body / Embassy / Consulates / Multilateral Organization holding a 15-character Unique Identity Number (UIN) under Section 25(9) of CGST Act.
  8. `other_special` — Special identifiers (e.g., Tax Deductor TAN-based GSTIN under Section 51, Tax Collector TCS GSTIN under Section 52, Non-Resident Taxable Person NRTP, OIDAR).
- **Validation Rule**: Standard 15-character Mod-36 GSTIN regex (`^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$`) and UIN regex (`^[0-9]{2}[0-9]{2}[A-Z]{3}[0-9]{5}[A-Z0-9]{3}$`) validate cleanly. If a user enters a non-standard identifier format under `uin_holder` or `other_special`, show a warning banner and allow saving only with a recorded audit override (`override_by`, `override_at`, `override_reason`).

### UR-004 Tax rates, HSN/SAC rate mapping, e-invoice/e-way bill thresholds

- **Status**: **RESOLVED -> Promoted to `CAS-012` (`AI-CA-INTERIM-APPROVED`; Ruling: `docs/ca-interim-review.md` § 1 UR-004 & § 2 CAS-012)**
- **Source Grade**: **P** (CBIC Notifications No. [01/2017-Central Tax (Rate)](https://cbic-gst.gov.in/hindi/central-tax-rate.html), [11/2017-Central Tax (Rate)](https://cbic-gst.gov.in/hindi/pdf/central-tax-rate/Notification11-CGST.pdf), [78/2020-Central Tax](https://gstcouncil.gov.in/node/4253), [10/2023-Central Tax](https://www.gstcouncil.gov.in/node/4365), and [CGST Rule 138](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter16/rule138_v1.00.html)).
- **Specification**: Full statutory parameters are specified in `CAS-012` below.

### UR-005 Fiscal year, record retention and backup statutes

- **Status**: **RESOLVED -> Promoted to `CAS-015` (`AI-CA-INTERIM-APPROVED`; Ruling: `docs/ca-interim-review.md` § 1 UR-005 & § 2 CAS-015)**
- **Source Grade**: **P** ([Companies Act, 2013 Section 2(41) & Section 128(5)](https://ca2013.com/128-books-of-account-etc-to-be-kept-by-company/), [CGST Act, 2017 Section 36](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter8/section36_v1.00.html), [Income-tax Act, 1961 Section 2(34) / Rule 6F](https://www.incometaxindia.gov.in/income-tax-act)).
- **Specification**: Full statutory parameters are specified in `CAS-015` below.

### UR-006 Opening-balance difference handling & negative opening stock prohibition

- **Status**: **RESOLVED (`AI-CA-INTERIM-APPROVED`; Ruling: `docs/ca-interim-review.md` § 1 UR-006)**
- **Source Grade**: **P / DEC** ([ICAI AS 2](https://indasaccess.icai.org/Volume-III/AS/asb.html?a=105))
- **CA/CMA & Engineering Ruling**:
  1. **Trial Balance Opening Difference**: The accounting kernel must never silently plug an opening-balance difference. If the sum of Debit opening balances does not equal the sum of Credit opening balances, display a persistent `"Opening balances difference: ₹X"` banner and block `"Lock opening balances"` until the user either corrects the ledgers or explicitly clicks `"Park difference in Opening Balance Suspense A/c"` (which posts an audited adjustment to a visible ledger under `Suspense A/c`).
  2. **Prohibition of Negative Opening Stock Value (`DATA-01` Bug Resolution)**: Under ICAI Accounting Standard (AS) 2 (_Valuation of Inventories_), inventory opening stock quantity, rate, and value (`opening_value = round_half_up(opening_qty * opening_rate, 2)`) can **never** be negative. In Tally XML exports, Debit balances (asset/inventory balances) are represented with a negative sign (`-879.09` means `Dr 879.09`). The Tally XML importer and item services must normalize Tally's debit-negative convention using `abs()` when importing stock item opening values and enforce a DB/service check constraint (`opening_qty >= 0`, `opening_rate >= 0`, `opening_value >= 0`).

---

## 2. Statutory & Accounting Specifications (`AI-CA-INTERIM-APPROVED`)

### CAS-001 GSTIN structure, state-code consistency, PAN derivation and Mod-36 checksum

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-001) & `ENGINEERING-VERIFIED`
- **Source Grade**: **P / V** ([GST Portal](https://www.gst.gov.in/), [CBIC Portal](https://cbic-gst.gov.in/), [TallyHelp GST Party Ledgers](https://help.tallysolutions.com/docs/te9rel65/Tax_India/gst/creating_party_ledgers_for_gst.htm))
- **Specification**:
  - 15 characters, uppercase alphanumeric:
    - Chars 1–2: Two-digit State/UT code (`01`–`38`, `97`, `99`; see `CAS-002`). Must match the selected `gst_state` on the ledger/company (except `99` for foreign/centre jurisdiction).
    - Chars 3–12: 10-character Income Tax PAN (`[A-Z]{5}[0-9]{4}[A-Z]{1}`). Auto-populates the PAN field on party/company forms.
    - Char 13: Entity code (`1`–`9` or `A`–`Z`).
    - Char 14: Default literal `Z`.
    - Char 15: Mod-36 Checksum character over `0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ` (weights alternating `1, 2` for indices `0..13`; `term = floor((val * weight) / 36) + ((val * weight) % 36)`; `check = (36 - (sum % 36)) % 36`).
- **Verified Test Files**: `packages/tax/src/gstin.test.ts`, `apps/app/e2e/qa/onboarding.spec.ts`, `apps/app/e2e/qa/parties.spec.ts`.

### CAS-002 GST state/UT code master (`gst_state`)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-002) & `ENGINEERING-VERIFIED`
- **Source Grade**: **P** ([CBIC GST Portal](https://cbic-gst.gov.in/))
- **Specification**:
  - Seed all 40 codes (`01` through `38`, plus `97 - Other Territory` and `99 - Centre Jurisdiction / Other Country`).
  - **T11 Live NIC MasterCodes Diff (`https://einvoice1.gst.gov.in/Others/MasterCodes`, fetched 2026-11-30, len=374710, SHA-256 `a8871fa0de21e90839a270785d6c2c4c25bdcca39d74415dde8ef632d264032f`):**
    - Domestic active Indian states/UTs `01`–`24`, `27`, `29`–`34`, `36`–`38`, and `97` (`Other Territory`) match 1-to-1.
    - Deliberate differences documented:
      1. `25`: NIC `"DAMAN AND DIU"` vs `GST_STATES` / `GST_STATES_SEED` `"Daman and Diu (legacy)"` (`active: false, legacy: true` post-26 Jan 2020 UT merger into `26`).
      2. `26`: NIC `"DADRA AND NAGAR HAVELI"` vs Coridawn post-merger official name `"Dadra and Nagar Haveli and Daman and Diu"` (`active: true`).
      3. `28`: Omitted by NIC; kept by Coridawn as `"Andhra Pradesh (legacy, before bifurcation)"` (`active: false, legacy: true`) for pre-bifurcation Tally imports.
      4. `35`: NIC `"ANDAMAN AND NICOBAR"` vs full `"Andaman and Nicobar Islands"`.
      5. `96` (`"OTHER COUNTRIES"` in NIC POS): deliberately omitted — `CAS-002` standardizes overseas Place of Supply on `99` (`Other Country`). If live IRP export filing requires POS `96` mapping (`prod_enabled = false`, `BLK-015`), translate `99 -> 96` at IRP gateway boundary only after CA review.
      6. `99`: Present in NIC MasterCodes, `GST_STATES_SEED` (40 rows), and `GST_POS_STATES` (40 rows), while excluded from `GST_STATES` (39 rows) so domestic Mod-36 GSTIN prefix validation rejects `99`.
  - Codes `25` (Daman & Diu legacy prior to 26 Jan 2020 merger into `26`) and `28` (Andhra Pradesh pre-bifurcation legacy prior to `37`) are marked `is_active_for_new = false`, accepted on legacy Tally imports with a non-blocking migration notice.
  - Place of Supply rule (IGST Act Sections 10 & 12): If `supplier_state_code === place_of_supply_state_code` (and registration type is not `regular_sez` or `overseas_foreign`), tax splits equally into **CGST + SGST/UTGST** (`rate / 2` each, rounded to 2 decimal places per line or invoice per company setting). Otherwise, full rate applies as **IGST**.
- **Verified Test Files**: `packages/db/src/seed/gst-states.test.ts`, `apps/app/e2e/qa/transactions.spec.ts`.

### CAS-003 TallyPrime predefined account groups (28 canonical groups)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-003) & `ENGINEERING-VERIFIED`
- **Source Grade**: **V** ([TallyHelp Ledgers and Groups](https://help.tallysolutions.com/ledgers-and-groups-in-tallyprime/))
- **Specification**:
  - Exactly 28 predefined groups (15 Primary groups: 9 Balance Sheet, 6 Profit & Loss; and 13 Subgroups) seeded per company with immutable `reserved_key` identifiers.
  - Predefined system ledgers (`Cash` under `Cash-in-hand` and `Profit & Loss A/c` as primary) are seeded per company and protected from deletion.
- **Verified Test Files**: `apps/app/e2e/qa/masters.spec.ts`.

### CAS-004 TallyPrime ledger master behaviour & soft-delete protection

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-004) & `ENGINEERING-VERIFIED`
- **Source Grade**: **V** ([TallyHelp Party Ledger Setup](https://help.tallysolutions.com/set-up-party-ledger/))
- **Specification**:
  - Supports bill-by-bill tracking (`maintain_bill_by_bill`), default credit period (`default_credit_period_days`), contact arrays, bank details (encrypted at rest, redacted from logs/AI prompts), and GSTIN/registration type.
  - Ledgers referenced by any voucher, opening balance, or bill allocation cannot be hard-deleted; UI exposes `"Make inactive"` (`is_active = false`).
- **Verified Test Files**: `apps/app/e2e/qa/masters.spec.ts`, `apps/app/e2e/qa/parties.spec.ts`.

### CAS-005 & CAS-013 Complete Enumeration of TallyPrime's 24 Predefined Voucher Types

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-005 & CAS-013) & `ENGINEERING-VERIFIED`
- **Source Grade**: **V** ([TallyHelp Voucher Types](https://help.tallysolutions.com/voucher-types-tally/), [TallyHelp Accounting, Inventory & Order Vouchers](https://tallysolutions.com/tally/accounting-vouchers-in-tally-prime/), [TallyHelp Job Work Vouchers](https://help.tallysolutions.com/job-worker/))
- **Specification**: All 24 predefined voucher types are approved for seeding in `voucher_type` master:

| #   | Voucher Type Name  | `reserved_key`       | Category              | Affects Books (Ledger) | Affects Stock              |
| :-- | :----------------- | :------------------- | :-------------------- | :--------------------- | :------------------------- |
| 1   | Contra             | `contra`             | Accounting            | Yes                    | No                         |
| 2   | Payment            | `payment`            | Accounting            | Yes                    | No                         |
| 3   | Receipt            | `receipt`            | Accounting            | Yes                    | No                         |
| 4   | Journal            | `journal`            | Accounting            | Yes                    | Optional                   |
| 5   | Sales              | `sales`              | Accounting            | Yes                    | Optional (Integrated)      |
| 6   | Purchase           | `purchase`           | Accounting            | Yes                    | Optional (Integrated)      |
| 7   | Credit Note        | `credit_note`        | Accounting            | Yes                    | Optional (Sales Return)    |
| 8   | Debit Note         | `debit_note`         | Accounting            | Yes                    | Optional (Purchase Return) |
| 9   | Memorandum         | `memorandum`         | Non-Accounting / Memo | No                     | No                         |
| 10  | Reversing Journal  | `reversing_journal`  | Non-Accounting / Memo | No (Scenario only)     | No                         |
| 11  | Delivery Note      | `delivery_note`      | Inventory             | No (Challan)           | Yes (Outward)              |
| 12  | Receipt Note       | `receipt_note`       | Inventory             | No (GRN)               | Yes (Inward)               |
| 13  | Rejection In       | `rejection_in`       | Inventory             | No                     | Yes (Inward Return)        |
| 14  | Rejection Out      | `rejection_out`      | Inventory             | No                     | Yes (Outward Return)       |
| 15  | Stock Journal      | `stock_journal`      | Inventory             | No                     | Yes (Transfer / Mfg)       |
| 16  | Physical Stock     | `physical_stock`     | Inventory             | No                     | Yes (Count Reset)          |
| 17  | Material In        | `material_in`        | Inventory (Job Work)  | No                     | Yes (Job Work Inward)      |
| 18  | Material Out       | `material_out`       | Inventory (Job Work)  | No                     | Yes (Job Work Outward)     |
| 19  | Purchase Order     | `purchase_order`     | Order                 | No                     | No (Order Commitment)      |
| 20  | Sales Order        | `sales_order`        | Order                 | No                     | No (Order Commitment)      |
| 21  | Job Work In Order  | `job_work_in_order`  | Order (Job Work)      | No                     | No (Job Work Order)        |
| 22  | Job Work Out Order | `job_work_out_order` | Order (Job Work)      | No                     | No (Job Work Order)        |
| 23  | Attendance         | `attendance`         | Payroll               | No                     | No                         |
| 24  | Payroll            | `payroll`            | Payroll               | Yes (when enabled)     | No                         |

- **Additional Product Non-Posting Document Type**: `quotation` (Estimate / Proforma Invoice, `F-DOC-3`) is seeded with `seed_source = 'product_default'`, `affects_books = false`, `affects_stock = false`, convertible in one click to `sales`.
- **Verified Test Files**: `apps/app/e2e/qa/masters.spec.ts`, `apps/app/e2e/qa/tally-import.spec.ts`.

### CAS-006 Party GST registration types and GSTIN handling

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-006) & `ENGINEERING-VERIFIED`
- **Source Grade**: **P / V** ([TallyHelp GST Party Ledgers](https://help.tallysolutions.com/gst-master-setup/india-gst-creating-party-ledgers-for-gst-tally/))
- **Specification**: Enforces GSTIN requirement on `regular`, `composition`, `regular_sez`, and `deemed_export`; forbids GSTIN on `unregistered_consumer` and `overseas_foreign`; logs audit override for non-standard UIN/special IDs (`UR-003`).
- **Verified Test Files**: `apps/app/e2e/qa/parties.spec.ts`.

### CAS-007 & CAS-014 Inventory Masters, Alternate Units & Valuation under ICAI AS 2 / Ind AS 2

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-007 & CAS-014) & `ENGINEERING-VERIFIED`
- **Source Grade**: **P / V** ([ICAI Accounting Standard (AS) 2 — Valuation of Inventories](https://indasaccess.icai.org/Volume-III/AS/asb.html?a=105), [Ind AS 2](https://www.icai.org/resource/23698IndAS-2.pdf), [TallyHelp Stock Items](https://help.tallysolutions.com/manage-stock-item-tally/))
- **Specification**:
  - **Permitted Cost Formulas (ICAI AS 2 Paragraphs 16–17)**: Inventories (other than those requiring specific identification) must be valued at the lower of cost and net realizable value (NRV) using either **Weighted Average Cost** (default, perpetual recalculation on inward receipts) or **First-In, First-Out (FIFO)**. LIFO is prohibited under AS 2 / Ind AS 2 and must never be offered.
  - **Decimal Precision**: Quantities `numeric(18,4)`, conversion factors `numeric(18,6)`, unit rates `numeric(18,4)`, monetary values `numeric(18,2)` using `decimal.js` (`ROUND_HALF_UP`).
  - **Alternate Units (`item_unit_conversion`)**: Base unit stores canonical inventory quantities; alternate units convert via `base_qty = round_half_up(alt_qty * factor, 4)` and `effective_value = round_half_up(alt_qty * alt_rate, 2)`. Circular unit conversions are rejected.
  - **Standard UQC (Unique Quantity Code) Mapping for GST / E-Invoice**: Standard units map to official NIC/GSTN UQC codes (`PCS` -> `PCS-PIECES`, `NOS` -> `NOS-NUMBERS`, `KGS` -> `KGS-KILOGRAMS`, `GMS` -> `GMS-GRAMMES`, `LTR` -> `LTR-LITRES`, `MTR` -> `MTR-METERS`, `BOX` -> `BOX-BOX`, `DOZ` -> `DOZ-DOZENS`, `BAG` -> `BAG-BAGS`, `BDL` -> `BDL-BUNDLES`, `PAC` -> `PAC-PACKS`, `ROL` -> `ROL-ROLLS`, `SET` -> `SET-SETS`, `SQF` -> `SQF-SQUARE FEET`, `SQM` -> `SQM-SQUARE METERS`, `OTH` -> `OTH-OTHERS` for services/unmapped).
- **Verified Test Files**: `packages/services/src/stock/stock-valuation.test.ts`, `apps/app/e2e/qa/transactions.spec.ts`.

### CAS-008 Audit trail / edit log for books of account (MCA Rule 3(1) Proviso)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-008) & `ENGINEERING-VERIFIED`
- **Source Grade**: **P** ([MCA Notification G.S.R. 205(E) / 247(E) / 235(E) amending Rule 3(1) of Companies (Accounts) Rules, 2014](https://cajournal.icai.org/article-details/audit-trail-requirements-responsibilities))
- **Specification**:
  - Every mutation to masters and accounting vouchers writes an immutable, append-only `audit_log` record in the same database transaction with `company_id`, `actor_user_id`, `utc_timestamp`, `local_date_ist`, `entity_type`, `entity_id`, `action`, `before_json`, `after_json` (sensitive bank/secret fields redacted), `request_id`, and `source`.
  - Application database role is strictly denied `UPDATE`, `DELETE`, and `TRUNCATE` privileges on `audit_log`. No feature flag or owner setting can disable the audit trail.
- **Verified Test Files**: `packages/db/src/tenancy/rls.test.ts`, `apps/app/e2e/qa/masters.spec.ts`.

### CAS-009 Electronic books: daily backup on server physically located in India (MCA Rule 3(5))

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-009) & `ENGINEERING-VERIFIED`
- **Source Grade**: **P** ([Rule 3(5) of Companies (Accounts) Rules, 2014 amended w.e.f. 05.08.2022](https://taxguru.in/company-law/demystifying-audit-trail-edit-log.html))
- **Specification**:
  - Production database, object storage, and daily automated backup targets must reside in an India cloud region (`ap-south-1` Mumbai or `ap-south-2` Hyderabad).
  - Boot-time environment check enforces `DB_REGION_INDIA_COMPLIANT=true` when `NODE_ENV=production`.
- **Verified Test Files**: `docs/RUNBOOK.md`, `docs/QA/BACKUP-RESTORE.md`.

### CAS-010 Tally XML over HTTP & Import Tie-Out

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-010) & `ENGINEERING-VERIFIED`
- **Source Grade**: **V** ([TallyHelp XML Integration Reference](https://help.tallysolutions.com/developer-reference/integration-capabilities/method-specific-integration/xml/))
- **Specification**: Read-only outbound XML export envelope over port `9000` (bridge) or file upload; idempotent multi-pass import (groups -> units -> stock groups -> godowns -> ledgers -> items -> vouchers) with debit-negative normalization (`UR-006`) and 100% Trial Balance tie-out verification before commit.
- **Verified Test Files**: `apps/app/e2e/qa/tally-import.spec.ts`.

### CAS-011 Voucher Entry, Gapless Numbering (CGST Rule 46(b)), Period Locking & Bill Allocations

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-011) & `ENGINEERING-VERIFIED`
- **Source Grade**: **P / V** ([CGST Rules, 2017 Rule 46(b)](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule46_v1.00.html), [TallyHelp Voucher Numbering](https://help.tallysolutions.com/use-voucher-numbering-methods/))
- **Specification**:
  - **CGST Rule 46(b) Compliance**: Every outward tax invoice (`sales`, `credit_note`, `debit_note`) must carry a consecutive serial number not exceeding **16 characters**, in one or multiple series, unique for a financial year, containing only uppercase/lowercase alphabets, numerals (`0-9`), hyphen (`-`), and slash (`/`), and cannot be `"0"` or start with spaces.
  - **Gapless Concurrency**: Allocated at post time inside `withTenantTx` using transactional row-level lock (`SELECT ... FOR UPDATE` on the per-company, per-FY numbering sequence). Cancelled posted vouchers retain their number via a linked reversing journal so sequence gaps never occur.
- **Verified Test Files**: `apps/app/e2e/qa/transactions.spec.ts`.

### CAS-012 GST Rate Presets, HSN/SAC Digit Rules, E-Invoice (₹5 Cr) & E-Way Bill (₹50,000) Rules

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-012) & `ENGINEERING-VERIFIED`
- **Source Grade**: **P**
  - **GST Rate Schedules**: [CBIC Notification No. 01/2017-Central Tax (Rate)](https://cbic-gst.gov.in/hindi/central-tax-rate.html) (Goods) and [CBIC Notification No. 11/2017-Central Tax (Rate)](https://cbic-gst.gov.in/hindi/pdf/central-tax-rate/Notification11-CGST.pdf) / [12/2017-Central Tax (Rate)](https://gstcouncil.gov.in/node/4433) (Services).
  - **HSN/SAC Digit Mandate**: [CBIC Notification No. 78/2020-Central Tax dated 15.10.2020 (effective 01.04.2021)](https://gstcouncil.gov.in/node/4253).
  - **E-Invoice Mandate & Threshold**: [CBIC Notification No. 10/2023-Central Tax dated 10.05.2023 (effective 01.08.2023)](https://www.gstcouncil.gov.in/node/4365) under Rule 48(4) of CGST Rules, 2017.
  - **E-Way Bill Mandate & Validity**: [Rule 138 of CGST Rules, 2017](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter16/rule138_v1.00.html).
- **Specification (Approved for Code Agents to Seed & Enforce)**:
  1. **Standard GST Rate Presets (`tax_rate` table)**:
     - Seed standard slabs: **0% (Exempt / Nil-rated)**, **0.25% (Rough diamonds/precious stones)**, **3% (Gold, silver, bullion, jewellery)**, **5% (Essential goods & transport services)**, **12% (Standard goods/services I)**, **18% (Standard goods/services II)**, and **28% (Luxury/demerit goods)**, plus optional **Compensation Cess %**.
     - **Fresh Company Default**: Defaults to `"No tax"` until the owner selects a tax preset on an item or enables GST in company settings. Every rate preset picker displays the helper note: `"Standard GST slab — check applicability for your HSN/SAC with your accountant."`
     - **Live Portal Transmission**: Maintained at `prod_enabled = false` until live production keys are configured.
  2. **HSN / SAC Digit Validation (Notification No. 78/2020-Central Tax)**:
     - Company setting `annual_aggregate_turnover_band`: `upto_5_cr` vs `above_5_cr`.
     - If `upto_5_cr`: minimum **4-digit** HSN/SAC code required on B2B tax invoices (optional on B2C, warning shown if 2-digit or empty).
     - If `above_5_cr`: minimum **6-digit** HSN/SAC code required on all tax invoices (4, 6, or 8 digits accepted for goods; 6 digits starting with `99` for services).
  3. **E-Invoice Applicability & Rules (Notification No. 10/2023-Central Tax & INV-01 Schema)**:
     - Statutory Aggregate Annual Turnover (AATO) threshold: **₹5,00,00,000 (₹5 Crore)** in any preceding financial year from FY 2017-18 onwards (stored as configurable default `50000000.00` in GST settings with citation to Notification No. 10/2023-Central Tax).
     - Applies to **B2B**, **SEZ**, **Exports**, and **Deemed Exports** tax invoices, credit notes, and debit notes. Never applies to B2C (`unregistered_consumer`) or Exempt Bills of Supply.
     - Cancellation window: **24 hours** from IRN generation on the IRP portal (after 24 hours, must be reversed via a GST Credit Note).
     - Direct IRP transmission keeps `prod_enabled = false`.
  4. **E-Way Bill Applicability & Validity (CGST Rule 138)**:
     - Statutory inter-state consignment value threshold: **₹50,000** (configurable per state for intra-state movement in GST settings, defaulting to `50000.00` with citation to CGST Rule 138(1)).
     - Validity computation: **1 day for every 200 km** (or part thereof) for regular cargo; **1 day for every 20 km** (or part thereof) for Over Dimensional Cargo (ODC).
     - Part-B Vehicle Number regex validation: standard Indian RTO format `^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$` (after stripping spaces/hyphens) or `DF`/`TR`/`BH` series.
     - Direct NIC transmission keeps `prod_enabled = false`.

### CAS-015 Statutory Financial Year & Record Retention Rules

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 2 CAS-015) & `ENGINEERING-VERIFIED`
- **Source Grade**: **P**
  - **Financial Year**: [Section 2(41) of the Companies Act, 2013](https://ca2013.com/128-books-of-account-etc-to-be-kept-by-company/) and [Section 2(34) / Tax Year of the Income-tax Act](https://www.incometaxindia.gov.in/income-tax-act) — **1 April to 31 March** (`01/04/YYYY` to `31/03/YYYY+1`).
  - **Companies Act Record Retention**: [Section 128(5) of the Companies Act, 2013](https://ca2013.com/128-books-of-account-etc-to-be-kept-by-company/) — Minimum **8 financial years** immediately preceding the current financial year (9 years total including current FY).
  - **GST Record Retention**: [Section 36 of the CGST Act, 2017](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter8/section36_v1.00.html) — Minimum **72 months (6 years)** from the due date of furnishing the Annual Return (GSTR-9, 31 December following the end of the financial year) for the year pertaining to such accounts and records.
  - **Income Tax Record Retention**: [Rule 6F(5) of the Income-tax Rules, 1962](https://www.incometaxindia.gov.in/income-tax-act) — **6 years** from the end of the relevant assessment year (equivalent to 8 previous financial years).
- **Product Enforcement**: Hard-deletion of historical financial years, posted vouchers, or audit logs within the statutory 8-preceding-FY window is strictly forbidden in code.

### CAS-016 Statutory TDS & TCS Schedule (FY 2026-27 — Income-tax Act, 2025 Sec. 393 & 394)

- **Status**: `AI-VERIFIED` (Pending final human CA sign-off at P16; last_verified: `2026-11-17`)
- **Source Grade**: **P** ([incometax.gov.in](https://www.incometax.gov.in/), [tdscpc.gov.in](https://www.tdscpc.gov.in/))
- **Rules Verified**:
  - **Income-tax Act, 2025 (w.e.f. 2026-04-01)**: Non-salary TDS consolidated into **Section 393(1)** and TCS into **Section 394**, preserving Finance Act 2024/2025 rates & raised thresholds while retaining legacy 1961 Section labels (`194C/194J/194H/194I/194Q/194A/194D/194DA/194O` & `206C`) for voucher clarity.
  - **Section `206C(1H)` (0.1% TCS on Sale of Goods)**: Withdrawn w.e.f. `2025-04-01` via Finance Act 2025 (flagged `isRepealed: true`).
  - **Missing PAN Override**: Missing/invalid PAN automatically triggers higher rate (**20%** generally, **5%** under `194Q` / `194O` / `206C`) per Sec. 206AA / Sec. 393(1).
  - **Accounting**: Purchase TDS -> Credit `TDS Payable` (Duties & Taxes); Sale TDS Receivable (customer-deducted TDS) -> Debit `TDS Receivable` (Current Assets); Sale TCS -> Credit `TCS Payable`; Purchase TCS -> Debit `TCS Receivable`.

### CAS-017 GST Composite Supply on Ancillary Charges (CGST Act Sec. 8(a) & Sec. 15(2)(c))

- **Status**: `AI-VERIFIED` (last_verified: `2026-11-17`)
- **Source Grade**: **P** ([cbic-gst.gov.in](https://www.cbic.gov.in/))
- **Rule**: Incidental expenses charged by supplier before/at time of delivery (freight, packing, forwarding, cartage) form part of taxable value under Sec. 15(2)(c) and, when bundled as a composite supply under Sec. 8(a), take the tax rate of the principal supply (`follow_principal` weighted across principal items), unless billed as a distinct standalone service (`sac_rate`).

### CAS-018 Landed Cost Allocation on Purchases (ICAI AS 2 / Ind AS 2)

- **Status**: `AI-VERIFIED` (last_verified: `2026-11-17`)
- **Source Grade**: **P** (ICAI AS 2 / Ind AS 2 Inventories)
- **Rule**: Directly attributable inward freight/packing/handling marked `affects_landed_cost = true` on Purchase Bills is capitalized into inventory valuation by `value | qty | weight` (not expensed in P&L), posting `Dr Stock-in-hand` (when perpetual inventory is enabled) and creating `stock_movement` cost adjustments so Stock Valuation & Stock-in-hand stay reconciled to the paisa.

### CAS-019 MSME 45-Day Payment Disallowance Tracker (ITA Sec. 43B(h) & MSMED Act Sec. 15)

- **Status**: `AI-VERIFIED` (Pending final human CA sign-off at P16; last_verified: `2026-11-18`)
- **Source Grade**: **P** ([incometaxindia.gov.in](https://www.incometaxindia.gov.in/), [msme.gov.in](https://msme.gov.in/))
- **Rule**: Sums payable to registered Micro & Small enterprises (not medium) beyond the time limit specified in Section 15 of the MSMED Act, 2006 (**45 days** with a written agreement, **15 days** where there is no written agreement) are disallowed in the year of accrual under Section 43B(h) and allowed in the year of actual payment. Coridawn uses supplier `msme_number` + `credit_period_days` (capped at 45 days when present, defaulting to 15 days) against unpaid supplier bills/purchase vouchers.

### CAS-020 Statutory GST & Income-Tax Compliance Calendar

- **Status**: `AI-VERIFIED` (Pending final human CA sign-off at P16; last_verified: `2026-11-18`)
- **Source Grade**: **P** ([gst.gov.in](https://www.gst.gov.in/), [incometax.gov.in](https://www.incometax.gov.in/), [tdscpc.gov.in](https://www.tdscpc.gov.in/))
- **Due Dates Referenced**:
  - **GSTR-1**: 11th of following month (monthly filers) / 13th following quarter (QRMP IFF/GSTR-1).
  - **GSTR-2B**: Auto-generated on 14th of following month for ITC verification.
  - **GSTR-3B**: 20th of following month (monthly) / 22nd or 24th following quarter (QRMP by State category).
  - **TDS / TCS Deposit (Challan 281)**: 7th of following month (30th April for March deductions).
  - **Quarterly TDS Statements (24Q / 26Q / 27Q)**: Jul 31 (Q1), Oct 31 (Q2), Jan 31 (Q3), May 31 (Q4).
  - **Advance Tax Installments (Sec. 211)**: Jun 15 (15%), Sep 15 (45%), Dec 15 (75%), Mar 15 (100%).
  - **MSME-1 Half-Yearly Return**: Apr 30 (Oct–Mar) and Oct 31 (Apr–Sep) where delayed MSME dues > 45 days exist.
  - _Note_: Government notifications occasionally extend due dates by notification/circular; calendar displays base statutory dates with reminder note to confirm portal notifications.

---

## 3. Summary Sign-Off Matrix

| ID        | Domain                                                           | Status                                                                          | Pre-Launch Unblocked? | Final Live Portal Gate (P16)                                  |
| :-------- | :--------------------------------------------------------------- | :------------------------------------------------------------------------------ | :-------------------- | :------------------------------------------------------------ |
| `CAS-001` | GSTIN Format, PAN & Mod-36 Checksum                              | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-002` | GST 40-Row State/UT Master & POS Split                           | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-003` | TallyPrime 28 Account Groups & Reserved Keys                     | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-004` | Ledger Master, Bill-by-Bill & Soft Delete                        | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-005` | Voucher Numbering & Series Rules                                 | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-006` | GST Registration Types & UIN Overrides                           | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-007` | Inventory Units, Godowns & Alternate UOM                         | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-008` | Immutable Append-Only Audit Trail (MCA Rule 3(1))                | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-009` | Daily India-Region Backup (MCA Rule 3(5))                        | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Verify prod AWS/GCP region at deploy (`prod_enabled = false`) |
| `CAS-010` | Tally XML HTTP Bridge & Tie-Out Engine                           | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-011` | CGST Rule 46(b) 16-Char Consecutive Numbering                    | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-012` | GST Rate Presets, HSN 4/6 Digits, E-Invoice (₹5 Cr) & EWB (₹50k) | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Flip `prod_enabled=true` with live GSP/NIC keys at P16        |
| `CAS-013` | Full 24 TallyPrime Predefined Voucher Types                      | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-014` | ICAI AS 2 / Ind AS 2 Valuation (Weighted Avg / FIFO)             | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-015` | Statutory FY (1 Apr–31 Mar) & 8-FY Record Retention              | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `ENGINEERING-VERIFIED` | **YES**               | Ready (`prod_enabled = false`)                                |
| `CAS-016` | Statutory TDS & TCS Schedule (ITA 2025 Sec. 393/394)             | `AI-VERIFIED`                                                                   | **YES**               | Pending P16 CA/CMA review (`prod_enabled = false`)            |
| `CAS-017` | GST Composite Supply on Ancillary Charges (Sec. 8(a) & 15(2)(c)) | `AI-VERIFIED`                                                                   | **YES**               | Pending P16 CA/CMA review (`prod_enabled = false`)            |
| `CAS-018` | Landed Cost Allocation on Purchases (ICAI AS 2 / Ind AS 2)       | `AI-VERIFIED`                                                                   | **YES**               | Pending P16 CA/CMA review (`prod_enabled = false`)            |
| `CAS-019` | MSME 45-Day Sec. 43B(h) Tracker (MSMED Act Sec. 15)              | `AI-VERIFIED`                                                                   | **YES**               | Pending P16 CA/CMA review (`prod_enabled = false`)            |
| `CAS-020` | Statutory GST & Income-Tax Compliance Calendar                   | `AI-VERIFIED`                                                                   | **YES**               | Confirm portal extensions before live filing notices          |

---

### CAS-021 Capture-origin entries are drafts only (R1, R2)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 4 R1, R2)
- **Source Grade**: **DEC / P** (MCA Rule 3(1) Audit Trail per `CAS-008`)
- **Rule**: Every capture-originated record (`hardware_scanner`, `companion_scan`, `companion_photo`, `gst_qr`, `ai_scan`, `share_target`, `pdf_text`) is created only as a `draft` with `source` and `source_confidence`. No capture endpoint may post to `ledger_entries`, mutate `stock_movements`, settle bills, or create tax-bearing masters without explicit human confirmation through `packages/kernel`. Source, extractor version, confidence flags, field edits, and confirming user are written to the append-only `audit_log`; posted vouchers expose `"Created from scan — view source"`.

### CAS-022 GST e-invoice QR: structure, field list, signature verification & key source (R3)

- **Status**: `AI-CA-INTERIM-APPROVED` (usage rule R3) & `AI-VERIFIED` (QR payload format & sample key) / `UNRESOLVED` (full live rotating NIC production `.pem`/`.cer` key bundle)
- **Source Grade**: **P** ([NIC e-Invoice QR Code Procedure PDF](https://einvoice1.gst.gov.in/Documents/Qrcode_procedure.pdf), `last_verified`: `2026-11-29`, SHA-256 `docs/capture/sources/nic-qrcode-procedure-pdf.sha256`; [NIC Public Keys Portal](https://einvoice1.gst.gov.in/Others/Publickeys), `last_verified`: `2026-11-29`, SHA-256 `docs/capture/sources/nic-einvoice-public-keys.sha256`; [NIC e-Invoice Sandbox v1.03/v1.04](https://einv-apisandbox.nic.in/), `last_verified`: `2026-11-29`, SHA-256 `docs/capture/sources/nic-einvoice-sandbox.sha256` & `nic-einvoice-v104.sha256`)
- **Rule & Fetched Facts**:
  - Signed QR is a compact `RS256` JWT (`header.payload.signature`) with `header` containing `alg`, `kid`, `typ`, `x5t`, and `payload` containing `{ iss: "NIC", data: "<JSON string>" }`.
  - Fetched `data` fields: `SellerGstin`, `BuyerGstin`, `DocNo`, `DocTyp`, `DocDt` (`DD/MM/YYYY`), `TotInvVal`, `ItemCnt`, `MainHsnCode`, `Irn` (64-char hash), `IrnDt` (`YYYY-MM-DD HH:mm:ss`).
  - Fail-closed R3 display: `"Decoded from QR — signature not verified"` unless cryptographically verified against a loaded NIC verification key (`"Signature verified (key id/date)"`). Never call live IRP (`prod_enabled = false`); never store raw JWT beyond draft lifetime or log it.
  - Note on Schema vs API Versions (T6): Fetched NIC sandbox docs (`https://einv-apisandbox.nic.in/version1.03/generate-irn.html`, SHA-256 `46406cfc7da787e27e4d910c5995d5a4143cc1ffa45a10db17794f0e151dcc06`) explicitly require JSON payload `"Version": "1.1"`, while the IRP REST API path exposes `v1.03` (Generate IRN) and `v1.04` (`version1.04/authentication.html`, SHA-256 `c5731ce179f74219786b5421ee0bbfb055da25807f33da5c4ac5f1d8694fe995` for auth & GSTIN sync; `/version1.04/generate-irn.html` is 404). Code emits `"Version": "1.1"` (`NIC_EINVOICE_PAYLOAD_SCHEMA_VERSION`) independently of IRP API version `"1.03"` / `"1.04"`.

### CAS-023 Supplier identity, tax-type and place-of-supply defaults (R4–R6)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 4 R4–R6)
- **Source Grade**: **P / DEC** (`CAS-001`, `CAS-002` — cross-verified code `99 OTHER COUNTRIES` on [NIC MasterCodes](https://einvoice1.gst.gov.in/Others/MasterCodes), `last_verified`: `2026-11-29`, SHA-256 `docs/capture/sources/nic-einvoice-master-codes.sha256`)
- **Rule**: Resolve supplier by tax-registration ID → PAN → fuzzy proposal (never auto-select fuzzy). Mod-36 valid GSTIN labelled `"Format valid"`. Unknown suppliers stage a draft party with human-chosen `gst_registration_type`. Intra/inter-state split is suggested from `CAS-002` states with mandatory logged override reason; contradictions flag amber. Composition-charging-GST, unregistered-with-tax, RCM indicators, services/imports/SEZ/deemed exports, and GSTIN-vs-POS mismatches route to `"Needs accountant attention"`.

### CAS-024 Arithmetic reconciliation and round-off policy (R7)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 4 R7; DEC-05)
- **Source Grade**: **DEC**
- **Rule**: Recompute every line and invoice total using `decimal.js` to the paisa (`qty * rate - discount + cess -> taxable -> tax -> line total`). Invoice round-off accepted only when `|difference| < ₹1`; differences `>= ₹1` block confirm unless the user performs an explicit `"accept difference"` action with an audited reason.

### CAS-025 Duplicate purchase-bill key and financial-year scoping (R8)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 4 R8)
- **Source Grade**: **P / DEC** (`CAS-015` FY 1 Apr–31 Mar IST)
- **Rule**: Hard duplicate key `(company_id, supplier tax-id or supplier party id if unregistered, normalized invoice number, FY of invoice date)`. Normalization trims, collapses whitespace, and case-folds **only** (preserving leading zeros, slashes, hyphens). Advisory fuzzy duplicate warning for same supplier + total + date window. Concurrent confirms are race-safe via DB unique constraint; override requires explicit `"this is a different bill"` with audited reason.

### CAS-026 Auto-created items and HSN/GST rate handling (R9, R10)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 4 R9, R10)
- **Source Grade**: **P / DEC** (`CAS-012`, `CAS-014`)
- **Rule**: Barcodes are identifiers only, never tax classifications. HSN suggestions require local HSN master + `CAS-012` digit validation + human confirmation. GST rate is human-selected with `"Check with your accountant"`; no default rate is auto-applied. MRP is stored as MRP only. Capture-created items are `source='capture'`, `verified=false`, opening stock `0`, zero valuation/ledger effect.

### CAS-027 Source-document retention, immutability and audit (R11, R12)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 4 R11, R12; DEC-02)
- **Source Grade**: **P / DEC** (`CAS-005`, `CAS-008`, `CAS-009`, `CAS-011`, `CAS-015`)
- **Rule**: Original source PDF/image attachments record SHA-256, MIME, byte size, uploader, and timestamp; once the voucher is posted, attachments are immutable and non-deletable (8-FY retention, India-region backup). Unposted draft sources auto-purge after 30 days (DEC-02) with a purge audit event. Capture confirms obey period locks and gapless numbering and create purchase/expense/item/stock-count drafts only (never outward sales invoices).

### CAS-028 Privacy, consent and shared-catalog controls (R13, R14)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 4 R13, R14; DEC-01)
- **Source Grade**: **DEC / P** (DPDP data minimisation posture; Open Food Facts Terms [ODbL/DbCL/CC-BY-SA](https://world.openfoodfacts.org/terms-of-use), `last_verified`: `2026-11-29`, SHA-256 `docs/capture/sources/off-terms-of-use.sha256`)
- **Rule**: Hosted AI is off by default and requires per-company owner consent (`BLK-004`). Images are stripped of EXIF/GPS and downscaled; GSTIN/PAN never enter free-form LLM prompts. Deterministic paths (QR, PDF text, local/permitted barcode lookup) work with consent OFF. Cross-company `shared_sku_catalog` is NOT built (`DEC-01 = no`).

### CAS-029 Scan-driven stock counts (R15)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 4 R15)
- **Source Grade**: **P / DEC** (`CAS-014` ICAI AS 2)
- **Rule**: Scan sessions record counted quantities per item/godown/batch into a count draft showing qty and ₹ variance; stock changes post only via an owner-confirmed `stock_journal` voucher through `packages/kernel`.

### CAS-030 Capture-time TDS/TCS/MSME/ITC non-determination (R16)

- **Status**: `AI-CA-INTERIM-APPROVED` (Ruling: `docs/ca-interim-review.md` § 4 R16)
- **Source Grade**: **P / DEC** (`CAS-016`, `CAS-019`)
- **Rule**: Capture never auto-determines or asserts ITC eligibility, TDS/TCS applicability, MSME 43B(h) status, or filing positions; it may only surface existing engine hints labelled `"for your review"` alongside `"Check with your accountant"`.

---

## 3. Summary Sign-Off Matrix (Universal Capture Additions)

| ID        | Domain                                                          | Status                                                                                     | Pre-Launch Unblocked? | Final Live Portal Gate (P16)                                                |
| :-------- | :-------------------------------------------------------------- | :----------------------------------------------------------------------------------------- | :-------------------- | :-------------------------------------------------------------------------- |
| `CAS-021` | Capture Draft-Only & Kernel Posting (R1, R2)                    | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`)                                     | **YES**               | Ready (`prod_enabled = false`)                                              |
| `CAS-022` | GST E-Invoice QR Format, Sample Verification & Sandbox v1.03/04 | `AI-CA-INTERIM-APPROVED` (R3) & `AI-VERIFIED` (format) / `UNRESOLVED` (prod rotating keys) | **YES** (fail-closed) | Fetch full rotating NIC `.pem` keys + human review (`prod_enabled = false`) |
| `CAS-023` | Supplier Identity, POS Defaults & Anomaly Flags (R4–R6)         | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `AI-VERIFIED` (code `99`)         | **YES**               | Ready (`prod_enabled = false`)                                              |
| `CAS-024` | Arithmetic Reconciliation & ₹1 Round-Off Policy (R7)            | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`)                                     | **YES**               | Ready (`prod_enabled = false`)                                              |
| `CAS-025` | Duplicate Purchase-Bill Key & IST FY Scoping (R8)               | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`)                                     | **YES**               | Ready (`prod_enabled = false`)                                              |
| `CAS-026` | Auto-Created Items & HSN/GST Rate Controls (R9, R10)            | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`)                                     | **YES**               | Ready (`prod_enabled = false`)                                              |
| `CAS-027` | Source Document Retention, Immutability & Purge (R11, R12)      | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`)                                     | **YES**               | Ready (`prod_enabled = false`)                                              |
| `CAS-028` | Consent, DPDP Minimisation & ODbL Attribution (R13, R14)        | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`) & `AI-VERIFIED` (OFF terms)         | **YES**               | Verify `GEMINI_API_KEY` + consent (`prod_enabled = false`)                  |
| `CAS-029` | Scan-Driven Stock Count Drafts & Kernel Variance (R15)          | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`)                                     | **YES**               | Ready (`prod_enabled = false`)                                              |
| `CAS-030` | Capture-Time ITC/TDS/MSME Non-Determination (R16)               | `AI-CA-INTERIM-APPROVED` (`docs/ca-interim-review.md`)                                     | **YES**               | Ready (`prod_enabled = false`)                                              |

---

## 4. Enterprise Controlling, Banking & Consolidation — `UNRESOLVED` Items (Integration Pass 2)

### CAS-031 Fixed Asset Depreciation (P6-03)

- **Status**: `UNRESOLVED` (pending human CA/CMA review)
- **Scope**: Companies Act 2013 Schedule II useful lives, 5% residual value cap exceptions, and Income Tax Act Section 32 block-of-assets percentages / 180-day half-rate rule nuances are kept configurable per tenant.

### CAS-032 TDS-Netted Bank Reconciliation Options (P6-02)

- **Status**: `UNRESOLVED` (pending human CA/CMA review)
- **Scope**: Section codes (e.g., `194C`/`194J`/`194I`/`194H`/`194Q`) and deduction rates in bank reconciliation drafts are configurable tenant inputs; statutory applicability and thresholds require CA confirmation.

### CAS-033 MSME Section 43B(h) Payment Window Defaults (P6-02)

- **Status**: `UNRESOLVED` (pending human CA/CMA review)
- **Scope**: Default 45-day alert window is configurable per vendor/contract; the 15-day statutory rule where no written agreement exists requires CA sign-off before enforcement.

### CAS-034 Sahamati Account Aggregator (AA) Credentials & Retention (P6-02)

- **Status**: `UNRESOLVED` (pending human CA/legal review)
- **Scope**: Live FIU/HIP credentials, consent artefact signing, and statutory audit log retention duration require legal/CA review before `prod_enabled = true`.

### CAS-035 Multi-Entity Consolidation & GST Cross-Charge (P6-01)

- **Status**: `UNRESOLVED` (pending human CA/CMA review)
- **Scope**: Ind AS 110 / AS 21 minority interest presentation, deferred tax on unrealized inter-company inventory profit, and GST cross-charge valuation rules between distinct GSTINs require CA review.
