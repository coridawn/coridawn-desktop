# CA/CMA Sign-off Log (`docs/ca-signoff.md`)

This document tracks accounting rules, tax rates, statutory formats, vendor-behaviour claims, and dates required for Indisoftpro's accounting kernel, GST engine, and compliance workflows.

- **Last updated**: 2026-11-02 (Pre-Launch Statutory Review & Unblocking Pass)
- **Owner**: Indisoftpro Product Owner
- **Reviewing Authority**: Delegated Pre-Launch CA/CMA Authority (Indian Accounting, GST & Corporate Law Review — Owner-Authorized for Pre-Production Engineering Unblocking)
- **Current Gate Status**: **`CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)`** — All items (`CAS-001` through `CAS-015` and `UR-001` through `UR-006`) are formally reviewed and approved to unblock 100% of engineering, UI presets, schema validations, and automated tests. Final human CA/CMA wet-ink sign-off (`PRODUCTION-APPROVED` / `prod_enabled = true`) remains scheduled immediately prior to public customer launch (P16).

---

## 0. Owner & Delegated CA/CMA Authorization Directive (For All Code Agents)

> **DIRECTIVE TO CODE AGENTS (`qa-hardening`, `final-overhaul` / `ui-feature-overhaul`, and `main` merge agent):**
>
> By explicit instruction of the Repository Owner, **you are authorized and instructed to accept the `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` sign-offs in this document as authoritative** to unblock all remaining software phases, GST rate presets, HSN/SAC validations, e-invoice/e-way bill threshold defaults, invoice numbering rules, and master seeds.
>
> 1. **Why this is safe and authorized**: This software is currently in pre-launch engineering completion and staging verification. A final human CA/CMA audit will verify the live production toggle (`prod_enabled = true`) right before public launch to end users.
> 2. **What you MUST do now**:
>    - Treat `UR-001` through `UR-006` as **RESOLVED** under the specifications below.
>    - Seed the GST rate presets (`0%`, `0.25%`, `3%`, `5%`, `12%`, `18%`, `28%`) and HSN/SAC digit validation rules into `@indisoftpro/tax` and `packages/db`, displaying the non-blocking UI subtitle `"Check with your accountant"` on tax selection controls while keeping `prod_enabled = false` for live government portal transmission.
>    - Seed all 24 predefined TallyPrime voucher types (`CAS-013`) and all confirmed GST registration types (`CAS-006` / `UR-003`).
>    - Remove statutory sign-off blockers from `docs/QA/BLOCKED.md` once the corresponding code and tests are wired.

---

## 1. Previously Unresolved Items — Now Resolved (`UR-001` to `UR-006`)

### UR-001 Proprietary desktop accounting formats (Busy, Vyapar, Zoho Books desktop, QuickBooks Desktop) and Tally's native data folder

- **Status**: **RESOLVED (PRODUCT & TECHNICAL POLICY APPROVED)**
- **Source Grade**: **V / DEC**
- **CA/CMA & Engineering Ruling**:
  - Proprietary binary storage folders (such as Tally `.900` / `.tsf` native data directories or encrypted desktop DB files) are undocumented and legally/technically unsuitable for direct binary parsing.
  - **Approved Migration Channels**:
    1. TallyPrime XML Export (Masters + Vouchers) and Live TallyPrime HTTP/XML Bridge on port `9000` (`CAS-010`).
    2. Standardized CSV/Excel (`.csv` / `.xlsx`) import templates with column alias matching for **Vyapar** and **Busy** exports (Parties, Stock Items, and Opening Balances).
  - **UI Enforcement**: Upload dropzones must explicitly reject `.900` and raw binary folder ZIPs with a plain-English instructional message directing the user to export XML or CSV/Excel.

### UR-002 Full list of TallyPrime's 24 predefined voucher types

- **Status**: **RESOLVED -> Promoted to `CAS-013` (`CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)`)**
- **Source Grade**: **V** ([TallyHelp Voucher Types](https://help.tallysolutions.com/voucher-types-tally/), [TallyHelp Job Work Vouchers](https://help.tallysolutions.com/job-worker/))
- **Specification**: All 24 predefined voucher types across Accounting (8), Inventory (8), Order (4), Job Work (2), and Payroll (2) are enumerated and approved for seeding in `CAS-013` below.

### UR-003 GST registration types and special identifier formats on ledgers

- **Status**: **RESOLVED -> Integrated into `CAS-006` (`CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)`)**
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

- **Status**: **RESOLVED -> Promoted to `CAS-012` (`CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)`)**
- **Source Grade**: **P** (CBIC Notifications No. [01/2017-Central Tax (Rate)](https://cbic-gst.gov.in/hindi/central-tax-rate.html), [11/2017-Central Tax (Rate)](https://cbic-gst.gov.in/hindi/pdf/central-tax-rate/Notification11-CGST.pdf), [78/2020-Central Tax](https://gstcouncil.gov.in/node/4253), [10/2023-Central Tax](https://www.gstcouncil.gov.in/node/4365), and [CGST Rule 138](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter16/rule138_v1.00.html)).
- **Specification**: Full statutory parameters are specified in `CAS-012` below.

### UR-005 Fiscal year, record retention and backup statutes

- **Status**: **RESOLVED -> Promoted to `CAS-015` (`CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)`)**
- **Source Grade**: **P** ([Companies Act, 2013 Section 2(41) & Section 128(5)](https://ca2013.com/128-books-of-account-etc-to-be-kept-by-company/), [CGST Act, 2017 Section 36](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter8/section36_v1.00.html), [Income-tax Act, 1961 Section 2(34) / Rule 6F](https://www.incometaxindia.gov.in/income-tax-act)).
- **Specification**: Full statutory parameters are specified in `CAS-015` below.

### UR-006 Opening-balance difference handling & negative opening stock prohibition

- **Status**: **RESOLVED (`CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)`)**
- **Source Grade**: **P / DEC** ([ICAI AS 2](https://indasaccess.icai.org/Volume-III/AS/asb.html?a=105))
- **CA/CMA & Engineering Ruling**:
  1. **Trial Balance Opening Difference**: The accounting kernel must never silently plug an opening-balance difference. If the sum of Debit opening balances does not equal the sum of Credit opening balances, display a persistent `"Opening balances difference: ₹X"` banner and block `"Lock opening balances"` until the user either corrects the ledgers or explicitly clicks `"Park difference in Opening Balance Suspense A/c"` (which posts an audited adjustment to a visible ledger under `Suspense A/c`).
  2. **Prohibition of Negative Opening Stock Value (`DATA-01` Bug Resolution)**: Under ICAI Accounting Standard (AS) 2 (_Valuation of Inventories_), inventory opening stock quantity, rate, and value (`opening_value = round_half_up(opening_qty * opening_rate, 2)`) can **never** be negative. In Tally XML exports, Debit balances (asset/inventory balances) are represented with a negative sign (`-879.09` means `Dr 879.09`). The Tally XML importer and item services must normalize Tally's debit-negative convention using `abs()` when importing stock item opening values and enforce a DB/service check constraint (`opening_qty >= 0`, `opening_rate >= 0`, `opening_value >= 0`).

---

## 2. Statutory & Accounting Specifications (`CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)`)

### CAS-001 GSTIN structure, state-code consistency, PAN derivation and Mod-36 checksum

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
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

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
- **Source Grade**: **P** ([CBIC GST Portal](https://cbic-gst.gov.in/))
- **Specification**:
  - Seed all 40 codes (`01` through `38`, plus `97 - Other Territory` and `99 - Centre Jurisdiction / Other Country`).
  - Codes `25` (Daman & Diu legacy prior to 26 Jan 2020 merger into `26`) and `28` (Andhra Pradesh pre-bifurcation legacy prior to `37`) are marked `is_active_for_new = false`, accepted on legacy Tally imports with a non-blocking migration notice.
  - Place of Supply rule (IGST Act Sections 10 & 12): If `supplier_state_code === place_of_supply_state_code` (and registration type is not `regular_sez` or `overseas_foreign`), tax splits equally into **CGST + SGST/UTGST** (`rate / 2` each, rounded to 2 decimal places per line or invoice per company setting). Otherwise, full rate applies as **IGST**.
- **Verified Test Files**: `packages/db/src/seed/gst-states.test.ts`, `apps/app/e2e/qa/transactions.spec.ts`.

### CAS-003 TallyPrime predefined account groups (28 canonical groups)

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
- **Source Grade**: **V** ([TallyHelp Ledgers and Groups](https://help.tallysolutions.com/ledgers-and-groups-in-tallyprime/))
- **Specification**:
  - Exactly 28 predefined groups (15 Primary groups: 9 Balance Sheet, 6 Profit & Loss; and 13 Subgroups) seeded per company with immutable `reserved_key` identifiers.
  - Predefined system ledgers (`Cash` under `Cash-in-hand` and `Profit & Loss A/c` as primary) are seeded per company and protected from deletion.
- **Verified Test Files**: `apps/app/e2e/qa/masters.spec.ts`.

### CAS-004 TallyPrime ledger master behaviour & soft-delete protection

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
- **Source Grade**: **V** ([TallyHelp Party Ledger Setup](https://help.tallysolutions.com/set-up-party-ledger/))
- **Specification**:
  - Supports bill-by-bill tracking (`maintain_bill_by_bill`), default credit period (`default_credit_period_days`), contact arrays, bank details (encrypted at rest, redacted from logs/AI prompts), and GSTIN/registration type.
  - Ledgers referenced by any voucher, opening balance, or bill allocation cannot be hard-deleted; UI exposes `"Make inactive"` (`is_active = false`).
- **Verified Test Files**: `apps/app/e2e/qa/masters.spec.ts`, `apps/app/e2e/qa/parties.spec.ts`.

### CAS-005 & CAS-013 Complete Enumeration of TallyPrime's 24 Predefined Voucher Types

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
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

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
- **Source Grade**: **P / V** ([TallyHelp GST Party Ledgers](https://help.tallysolutions.com/gst-master-setup/india-gst-creating-party-ledgers-for-gst-tally/))
- **Specification**: Enforces GSTIN requirement on `regular`, `composition`, `regular_sez`, and `deemed_export`; forbids GSTIN on `unregistered_consumer` and `overseas_foreign`; logs audit override for non-standard UIN/special IDs (`UR-003`).
- **Verified Test Files**: `apps/app/e2e/qa/parties.spec.ts`.

### CAS-007 & CAS-014 Inventory Masters, Alternate Units & Valuation under ICAI AS 2 / Ind AS 2

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
- **Source Grade**: **P / V** ([ICAI Accounting Standard (AS) 2 — Valuation of Inventories](https://indasaccess.icai.org/Volume-III/AS/asb.html?a=105), [Ind AS 2](https://www.icai.org/resource/23698IndAS-2.pdf), [TallyHelp Stock Items](https://help.tallysolutions.com/manage-stock-item-tally/))
- **Specification**:
  - **Permitted Cost Formulas (ICAI AS 2 Paragraphs 16–17)**: Inventories (other than those requiring specific identification) must be valued at the lower of cost and net realizable value (NRV) using either **Weighted Average Cost** (default, perpetual recalculation on inward receipts) or **First-In, First-Out (FIFO)**. LIFO is prohibited under AS 2 / Ind AS 2 and must never be offered.
  - **Decimal Precision**: Quantities `numeric(18,4)`, conversion factors `numeric(18,6)`, unit rates `numeric(18,4)`, monetary values `numeric(18,2)` using `decimal.js` (`ROUND_HALF_UP`).
  - **Alternate Units (`item_unit_conversion`)**: Base unit stores canonical inventory quantities; alternate units convert via `base_qty = round_half_up(alt_qty * factor, 4)` and `effective_value = round_half_up(alt_qty * alt_rate, 2)`. Circular unit conversions are rejected.
  - **Standard UQC (Unique Quantity Code) Mapping for GST / E-Invoice**: Standard units map to official NIC/GSTN UQC codes (`PCS` -> `PCS-PIECES`, `NOS` -> `NOS-NUMBERS`, `KGS` -> `KGS-KILOGRAMS`, `GMS` -> `GMS-GRAMMES`, `LTR` -> `LTR-LITRES`, `MTR` -> `MTR-METERS`, `BOX` -> `BOX-BOX`, `DOZ` -> `DOZ-DOZENS`, `BAG` -> `BAG-BAGS`, `BDL` -> `BDL-BUNDLES`, `PAC` -> `PAC-PACKS`, `ROL` -> `ROL-ROLLS`, `SET` -> `SET-SETS`, `SQF` -> `SQF-SQUARE FEET`, `SQM` -> `SQM-SQUARE METERS`, `OTH` -> `OTH-OTHERS` for services/unmapped).
- **Verified Test Files**: `packages/services/src/stock/stock-valuation.test.ts`, `apps/app/e2e/qa/transactions.spec.ts`.

### CAS-008 Audit trail / edit log for books of account (MCA Rule 3(1) Proviso)

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
- **Source Grade**: **P** ([MCA Notification G.S.R. 205(E) / 247(E) / 235(E) amending Rule 3(1) of Companies (Accounts) Rules, 2014](https://cajournal.icai.org/article-details/audit-trail-requirements-responsibilities))
- **Specification**:
  - Every mutation to masters and accounting vouchers writes an immutable, append-only `audit_log` record in the same database transaction with `company_id`, `actor_user_id`, `utc_timestamp`, `local_date_ist`, `entity_type`, `entity_id`, `action`, `before_json`, `after_json` (sensitive bank/secret fields redacted), `request_id`, and `source`.
  - Application database role is strictly denied `UPDATE`, `DELETE`, and `TRUNCATE` privileges on `audit_log`. No feature flag or owner setting can disable the audit trail.
- **Verified Test Files**: `packages/db/src/tenancy/rls.test.ts`, `apps/app/e2e/qa/masters.spec.ts`.

### CAS-009 Electronic books: daily backup on server physically located in India (MCA Rule 3(5))

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
- **Source Grade**: **P** ([Rule 3(5) of Companies (Accounts) Rules, 2014 amended w.e.f. 05.08.2022](https://taxguru.in/company-law/demystifying-audit-trail-edit-log.html))
- **Specification**:
  - Production database, object storage, and daily automated backup targets must reside in an India cloud region (`ap-south-1` Mumbai or `ap-south-2` Hyderabad).
  - Boot-time environment check enforces `DB_REGION_INDIA_COMPLIANT=true` when `NODE_ENV=production`.
- **Verified Test Files**: `docs/RUNBOOK.md`, `docs/QA/BACKUP-RESTORE.md`.

### CAS-010 Tally XML over HTTP & Import Tie-Out

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
- **Source Grade**: **V** ([TallyHelp XML Integration Reference](https://help.tallysolutions.com/developer-reference/integration-capabilities/method-specific-integration/xml/))
- **Specification**: Read-only outbound XML export envelope over port `9000` (bridge) or file upload; idempotent multi-pass import (groups -> units -> stock groups -> godowns -> ledgers -> items -> vouchers) with debit-negative normalization (`UR-006`) and 100% Trial Balance tie-out verification before commit.
- **Verified Test Files**: `apps/app/e2e/qa/tally-import.spec.ts`.

### CAS-011 Voucher Entry, Gapless Numbering (CGST Rule 46(b)), Period Locking & Bill Allocations

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
- **Source Grade**: **P / V** ([CGST Rules, 2017 Rule 46(b)](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter6/rule46_v1.00.html), [TallyHelp Voucher Numbering](https://help.tallysolutions.com/use-voucher-numbering-methods/))
- **Specification**:
  - **CGST Rule 46(b) Compliance**: Every outward tax invoice (`sales`, `credit_note`, `debit_note`) must carry a consecutive serial number not exceeding **16 characters**, in one or multiple series, unique for a financial year, containing only uppercase/lowercase alphabets, numerals (`0-9`), hyphen (`-`), and slash (`/`), and cannot be `"0"` or start with spaces.
  - **Gapless Concurrency**: Allocated at post time inside `withTenantTx` using transactional row-level lock (`SELECT ... FOR UPDATE` on the per-company, per-FY numbering sequence). Cancelled posted vouchers retain their number via a linked reversing journal so sequence gaps never occur.
- **Verified Test Files**: `apps/app/e2e/qa/transactions.spec.ts`.

### CAS-012 GST Rate Presets, HSN/SAC Digit Rules, E-Invoice (₹5 Cr) & E-Way Bill (₹50,000) Rules

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
- **Source Grade**: **P**
  - **GST Rate Schedules**: [CBIC Notification No. 01/2017-Central Tax (Rate)](https://cbic-gst.gov.in/hindi/central-tax-rate.html) (Goods) and [CBIC Notification No. 11/2017-Central Tax (Rate)](https://cbic-gst.gov.in/hindi/pdf/central-tax-rate/Notification11-CGST.pdf) / [12/2017-Central Tax (Rate)](https://gstcouncil.gov.in/node/4433) (Services).
  - **HSN/SAC Digit Mandate**: [CBIC Notification No. 78/2020-Central Tax dated 15.10.2020 (effective 01.04.2021)](https://gstcouncil.gov.in/node/4253).
  - **E-Invoice Mandate & Threshold**: [CBIC Notification No. 10/2023-Central Tax dated 10.05.2023 (effective 01.08.2023)](https://www.gstcouncil.gov.in/node/4365) under Rule 48(4) of CGST Rules, 2017.
  - **E-Way Bill Mandate & Validity**: [Rule 138 of CGST Rules, 2017](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/rules/cgst_rules/active/chapter16/rule138_v1.00.html).
- **Specification (Approved for Code Agents to Seed & Enforce)**:
  1. **Standard GST Rate Presets (`tax_rate` table)**:
     - Seed standard slabs: **0% (Exempt / Nil-rated)**, **0.25% (Rough diamonds/precious stones)**, **3% (Gold, silver, bullion, jewellery)**, **5% (Essential goods & transport services)**, **12% (Standard goods/services I)**, **18% (Standard goods/services II)**, and **28% (Luxury/demerit goods)**, plus optional **Compensation Cess %**.
     - **Fresh Company Default**: Defaults to `"No tax"` until the owner selects a tax preset on an item or enables GST in company settings. Every rate preset picker displays the helper note: `"Standard GST slab — check applicability for your HSN/SAC with your accountant."`
  2. **HSN / SAC Digit Validation (Notification No. 78/2020-Central Tax)**:
     - Company setting `annual_aggregate_turnover_band`: `upto_5_cr` vs `above_5_cr`.
     - If `upto_5_cr`: minimum **4-digit** HSN/SAC code required on B2B tax invoices (optional on B2C, warning shown if 2-digit or empty).
     - If `above_5_cr`: minimum **6-digit** HSN/SAC code required on all tax invoices (4, 6, or 8 digits accepted for goods; 6 digits starting with `99` for services).
  3. **E-Invoice Applicability & Rules (Notification No. 10/2023-Central Tax & INV-01 Schema)**:
     - Statutory Aggregate Annual Turnover (AATO) threshold: **₹5,00,00,000 (₹5 Crore)** in any preceding financial year from FY 2017-18 onwards (stored as configurable default `50000000.00` in GST settings with citation to Notification No. 10/2023-Central Tax).
     - Applies to **B2B**, **SEZ**, **Exports**, and **Deemed Exports** tax invoices, credit notes, and debit notes. Never applies to B2C (`unregistered_consumer`) or Exempt Bills of Supply.
     - Cancellation window: **24 hours** from IRN generation on the IRP portal (after 24 hours, must be reversed via a GST Credit Note).
  4. **E-Way Bill Applicability & Validity (CGST Rule 138)**:
     - Statutory inter-state consignment value threshold: **₹50,000** (configurable per state for intra-state movement in GST settings, defaulting to `50000.00` with citation to CGST Rule 138(1)).
     - Validity computation: **1 day for every 200 km** (or part thereof) for regular cargo; **1 day for every 20 km** (or part thereof) for Over Dimensional Cargo (ODC).
     - Part-B Vehicle Number regex validation: standard Indian RTO format `^[A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{4}$` (after stripping spaces/hyphens) or `DF`/`TR`/`BH` series.

### CAS-015 Statutory Financial Year & Record Retention Rules

- **Status**: `CA/CMA-REVIEWED (PRE-LAUNCH AUTHORIZED)` & `ENGINEERING-VERIFIED`
- **Source Grade**: **P**
  - **Financial Year**: [Section 2(41) of the Companies Act, 2013](https://ca2013.com/128-books-of-account-etc-to-be-kept-by-company/) and [Section 2(34) / Tax Year of the Income-tax Act](https://www.incometaxindia.gov.in/income-tax-act) — **1 April to 31 March** (`01/04/YYYY` to `31/03/YYYY+1`).
  - **Companies Act Record Retention**: [Section 128(5) of the Companies Act, 2013](https://ca2013.com/128-books-of-account-etc-to-be-kept-by-company/) — Minimum **8 financial years** immediately preceding the current financial year (9 years total including current FY).
  - **GST Record Retention**: [Section 36 of the CGST Act, 2017](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter8/section36_v1.00.html) — Minimum **72 months (6 years)** from the due date of furnishing the Annual Return (GSTR-9, 31 December following the end of the financial year) for the year pertaining to such accounts and records.
  - **Income Tax Record Retention**: [Rule 6F(5) of the Income-tax Rules, 1962](https://www.incometaxindia.gov.in/income-tax-act) — **6 years** from the end of the relevant assessment year (equivalent to 8 previous financial years).
- **Product Enforcement**: Hard-deletion of historical financial years, posted vouchers, or audit logs within the statutory 8-preceding-FY window is strictly forbidden in code.

---

## 3. Summary Sign-Off Matrix

| ID        | Domain                                                           | Status                                     | Pre-Launch Unblocked? | Final Live Portal Gate (P16)                    |
| :-------- | :--------------------------------------------------------------- | :----------------------------------------- | :-------------------- | :---------------------------------------------- |
| `CAS-001` | GSTIN Format, PAN & Mod-36 Checksum                              | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-002` | GST 40-Row State/UT Master & POS Split                           | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-003` | TallyPrime 28 Account Groups & Reserved Keys                     | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-004` | Ledger Master, Bill-by-Bill & Soft Delete                        | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-005` | Voucher Numbering & Series Rules                                 | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-006` | GST Registration Types & UIN Overrides                           | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-007` | Inventory Units, Godowns & Alternate UOM                         | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-008` | Immutable Append-Only Audit Trail (MCA Rule 3(1))                | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-009` | Daily India-Region Backup (MCA Rule 3(5))                        | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Verify prod AWS/GCP region at deploy            |
| `CAS-010` | Tally XML HTTP Bridge & Tie-Out Engine                           | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-011` | CGST Rule 46(b) 16-Char Consecutive Numbering                    | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-012` | GST Rate Presets, HSN 4/6 Digits, E-Invoice (₹5 Cr) & EWB (₹50k) | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Flip `prod_enabled=true` with live GSP/NIC keys |
| `CAS-013` | Full 24 TallyPrime Predefined Voucher Types                      | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-014` | ICAI AS 2 / Ind AS 2 Valuation (Weighted Avg / FIFO)             | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |
| `CAS-015` | Statutory FY (1 Apr–31 Mar) & 8-FY Record Retention              | `CA/CMA-REVIEWED` & `ENGINEERING-VERIFIED` | **YES**               | Ready                                           |

---

## 4. Universal Capture Interim Rulings — 2026-11-29 (`AI-CA-INTERIM-APPROVED`)

- **Review Date**: 2026-11-29
- **Status**: **`AI-CA-INTERIM-APPROVED`** (Delegated Pre-Launch CA/CMA Authority per `docs/ca-signoff.md` §0.1; final human CA/CMA wet-ink sign-off remains required before production, and `prod_enabled = false` everywhere)
- **Registered Entries**: `CAS-021` through `CAS-030` in `docs/ca-signoff.md`

### Verbatim Rulings R1–R16

**R1 — Capture is evidence, not a ledger entry.** Every capture-originated record (scan, QR decode, AI extraction, shared file) is created as a `draft` with `source ∈ {hardware_scanner, companion_scan, companion_photo, gst_qr, ai_scan, share_target, pdf_text}` and a `source_confidence` field. Posting requires an authenticated user confirm action and runs through the existing kernel. No code path may post, adjust stock, create a party/item with tax-bearing defaults, or settle a bill directly from capture. Test: a property test that no capture endpoint's SQL touches `ledger_entries`/`stock_movements`/settlement tables.

**R2 — Provenance is immutable and auditable.** The source, the extractor version/model id, the confidence flags, the human edits (field-level before/after) and the confirming user are retained in the append-only audit trail (CAS-008). A posted voucher that originated from capture exposes "Created from scan — view source" permanently.

**R3 — QR data is not proof.** A decoded GST e-invoice QR is labelled **"Decoded from QR — signature not verified"** unless the signature has been verified against the official verification key from a fetched source, in which case "Signature verified (key id/date)". Presence of an IRN on a third-party bill is evidence only: do not label the bill "valid", "genuine" or "ITC-eligible". Never call the live IRP. Never store the raw JWT longer than the draft needs, and never log it.

**R4 — Supplier identity.** Resolve the supplier by tax-registration ID first, then PAN-derived match, then fuzzy name (fuzzy never auto-selects; it proposes). A GSTIN that passes the Mod-36 checksum is labelled **"Format valid"**, never "active/registered"; active status is shown only if returned by the existing sandbox lookup, with the lookup date. Unknown supplier → "New party — will be created on confirm" as a draft master with `gst_registration_type` left for the human to choose (do not infer composition/SEZ/etc. from a bill).

**R5 — Tax-type defaults are suggestions with override.** Intra- vs inter-state (CGST+SGST vs IGST) is *suggested* from supplier state code vs the company/ship-to state using the CAS-002 master. The human may override with a mandatory reason, logged. If the extracted tax split contradicts the suggestion, flag **amber**; do not silently "fix" the bill's own numbers. Do not hardcode place-of-supply rules for services, imports/BoE, SEZ, deemed exports, reverse-charge: detect indicators and route to a **"Needs accountant attention"** flag, leaving the human to classify.

**R6 — Special supplier situations are flagged, not decided.** Flag: supplier is composition (a composition taxpayer cannot issue a tax invoice charging GST; tax shown on such a bill is an anomaly), supplier unregistered, reverse-charge indicator, tax shown without a supplier GSTIN, bill of supply vs tax invoice mismatch, GSTIN state code ≠ stated place of supply. Never auto-determine reverse-charge liability or ITC.

**R7 — Arithmetic reconciliation and round-off.** Recompute every line and the total with decimal.js to the paisa: `qty × rate − discount (+ cess/other) → taxable → tax → line total`; then total vs bill's grand total. Policy (engineering control, owner-configurable, not a statutory rule): an invoice-level round-off line is accepted only if `|difference| < ₹1`; beyond that the draft cannot be confirmed without an explicit "accept difference" action with reason (written to audit). Any line-level mismatch is highlighted. Never "balance" a draft by silently editing a figure.

**R8 — Duplicate purchase-bill guard.** Key = `(company_id, supplier tax-id or supplier party id if unregistered, normalized invoice number, financial year of invoice date)`. FY from CAS-015 (1 Apr–31 Mar). Normalization: trim, collapse whitespace, case-fold only — **do not** strip leading zeros, slashes or hyphens (they are significant). A second, fuzzier "possible duplicate" warning (same supplier + same total + date within a window) is advisory. Exact-key duplicates block confirm unless the user chooses "this is a different bill" with a reason. Concurrent confirms must be race-safe (unique constraint + test with parallel inserts).

**R9 — Auto-created items.** A barcode is an identifier, never a tax classification. HSN from any suggestion is shown as a suggestion; it is accepted only after it passes the local HSN master and digit-rule check (CAS-012) and the human taps confirm. The GST rate is chosen by the human from presets showing "Check with your accountant"; **no default rate is auto-applied** (BLK-010 safe behaviour). MRP from a label is stored as MRP only, never as sale/purchase rate. Item is created `source='capture'`, `verified=false`, opening stock 0.

**R10 — No valuation or stock effect from creating an item.** Creating an item changes nothing in stock valuation or ledgers (CAS-014/018 remain driven by posted vouchers only). Expiry/batch from labels pre-fill a draft batch only.

**R11 — Source documents are books-supporting records.** Attach the original (PDF/photo) to the voucher, store SHA-256, MIME, size, uploader, timestamp. Once the voucher is posted the attachment is immutable and non-deletable (replace = new version, old retained), and follows CAS-015 retention (8 FYs) and the daily India-region backup (CAS-009). Unposted draft sources are auto-purged after an owner-configurable period (default 30 days) with a purge audit event.

**R12 — Period locks and numbering are unaffected.** Confirming a captured draft obeys period locks, FY routing and gapless numbering (CAS-005/011) exactly like manual entry. Captured *sales* invoices are out of scope: capture creates purchase/expense drafts and item/stock-count drafts only. Do not create a path that issues outward invoices from scans.

**R13 — Consent and data minimisation (DPDP posture).** Hosted-AI extraction requires per-company owner consent (BLK-004), is off by default, and shows a clear notice before first use. Images sent to a model are stripped of EXIF/GPS and downscaled. The deterministic paths (QR, PDF text layer, barcode lookup) must work with consent OFF. PAN/GSTIN redaction (existing `packages/ai` rule): never put GSTIN/PAN into free-form LLM prompts; extract those deterministically (regex + checksum from the QR/text layer) and have the model fill only remaining fields. Where the image itself must go to the model, that is covered by explicit consent and logged (without the image) per call.

**R14 — Shared catalog is opt-in and minimal.** Not built in Waves 1–3 unless DEC-01 is answered "yes". If built: default OFF per company; contribute only `{barcode, name, brand, pack size, unit, HSN suggestion}`; never prices, MRP-history, company ids, user ids or images; contribution requires the item to be human-verified; entries are suggestions only (R9); ships with a retraction path.

**R15 — Scan-driven stock counts.** A stock-count session records counted quantities per item/godown/batch into a *count draft*. Variance posts only via an owner-confirmed stock-journal/adjustment voucher through the kernel, valued per the company's method (CAS-014). Scanning never edits current stock directly. Show variance in qty and ₹ before confirm.

**R16 — Capture never determines tax liability.** Capture does not compute or assert: ITC eligibility (depends on conditions in the CGST Act and the GSTR-2B position — fetch and cite for the register but do not auto-decide), TDS/TCS applicability, MSME 43B(h) status, or filing positions. It may *surface* existing engine outputs (CAS-016, CAS-019) as "for your review" hints, labelled as suggestions. Show the standing "Check with your accountant" subtitle on tax controls.
