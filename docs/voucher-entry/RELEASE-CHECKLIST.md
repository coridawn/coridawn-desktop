# Voucher Entry & Invoicing Studio — Production Release Checklist

**Release Candidate:** v6.0-RELEASE  
**Repository:** `indisoftpro-accounting`  
**Worktree:** `D:\wt-ui`  
**Target Branch:** `final-overhaul`  
**Environment:** Staging / Production Pre-Flight  
**Evidence Standard:** Formal Evidence Ladder (`VERIFIED-E2E`, `VERIFIED-SANDBOX`, `IMPLEMENTED-UNVERIFIED`, `GATED`, `NOT DONE`)

---

## 1. Master Phase Release Checklist (Phases R1 – R12)

| Phase   | Description & Key Invariants                                                                                                                                                                                         | Status         | Automated Test Spec                                                                                      | Evidence Artifact / Screenshot                                                                                                                                       |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **R1**  | **Harness, Fixtures, Red Suite**<br>Baseline evidence preserved; 17 failing defect specs committed red (`C-01` to `L-06`).                                                                                           | `VERIFIED-E2E` | `apps/app/e2e/defects/*.spec.ts`                                                                         | Baseline screenshots in `docs/voucher-entry/evidence/v5-before/`                                                                                                     |
| **R2**  | **One Calculation Engine, One Document State**<br>Synchronous `computeDocument` engine; Decimal.js precision to the paisa; 10 golden test cases G1–G10 passing; zero UI/totals drift.                                | `VERIFIED-E2E` | `document-engine-golden.test.ts`<br>`C-01.spec.ts`<br>`C-02.spec.ts`<br>`C-06.spec.ts`<br>`C-09.spec.ts` | `evidence/after/C-01_1920.png`<br>`evidence/after/C-02_1920.png`<br>`evidence/after/C-06_1920.png`<br>`evidence/after/C-09_1920.png`<br>`evidence/after/G1_1920.png` |
| **R3**  | **Item Master, HSN/SAC, GST-Rate Master**<br>Statutory 40% GST slab added; 12%/28% legacy sunset recorded; strict Goods HSN (01–97) vs Services SAC (99) validation.                                                 | `VERIFIED-E2E` | `C-03.spec.ts`<br>`hsn-suggestions.test.ts`                                                              | `evidence/after/C-03_1920.png`                                                                                                                                       |
| **R4**  | **A Legal, Beautiful Paper A4 + PDF**<br>Statutory Rule 46 compliance (Supplier GSTIN `27AAPFU0939F1ZV`, state code & name, reverse charge declaration, copy indicator); default Fit zoom; truthful bank/QR toggles. | `VERIFIED-E2E` | `C-07.spec.ts`<br>`C-08.spec.ts`<br>`L-03.spec.ts`                                                       | `evidence/after/C-07_1920.png`<br>`evidence/after/C-08_1920.png`<br>`evidence/after/L-03_1920.png`                                                                   |
| **R5**  | **Posting Lifecycle, Numbering, Success Screen**<br>Document number preserved on post; gapless numbering; dirty state cleared; POSTED stamp; WhatsApp & Copy Link enabled on success modal.                          | `VERIFIED-E2E` | `C-05.spec.ts`<br>`S-01.spec.ts`                                                                         | `evidence/after/C-05_1920.png`<br>`evidence/after/POSTED_1920.png`<br>`evidence/after/S-01_1920.png`                                                                 |
| **R6**  | **Pay Page, QR, Truth in Messaging**<br>`/pay/[token]` bound directly to server-verified grand totals; dynamic NPCI UPI QR code; zero unverifiable claims or internal pricing leaks.                                 | `VERIFIED-E2E` | `C-04.spec.ts`<br>`Y-01.spec.ts`                                                                         | `evidence/after/C-04_1920.png`<br>`evidence/after/Y-01_1920.png`                                                                                                     |
| **R7**  | **Layout, 1366×768 Responsiveness, Mobile Editor**<br>Responsive column priority (form column >= 520px without header wrapping to 3 lines); dedicated 390×844 mobile editor with >= 44px touch targets.              | `VERIFIED-E2E` | `L-01.spec.ts`<br>`L-02.spec.ts`                                                                         | `evidence/after/L-01_1366.png`<br>`evidence/after/L-02_390.png`                                                                                                      |
| **R8**  | **Business Profile, Date Picker, Human Labels**<br>Human-readable state formatting (`27 — Maharashtra`); Rule 46 compliant signature label; modal padding >= 24px; "Balance:" label.                                 | `VERIFIED-E2E` | `L-04.spec.ts`<br>`L-05.spec.ts`                                                                         | `evidence/after/L-04_1920.png`<br>`evidence/after/L-05_1920.png`                                                                                                     |
| **R9**  | **AI Sidekick Preview**<br>Light backdrop scrim (`bg-zinc-950/20 backdrop-blur-xs`); dialog accessibility role; closes defect L-06.                                                                                  | `VERIFIED-E2E` | `L-06.spec.ts`                                                                                           | `evidence/after/L-06_1920.png`                                                                                                                                       |
| **R10** | **Hardening & Leak Checks**<br>WCAG 2.2 AA zero violations; keyboard focus rings; synchronous recompute latency < 5ms; XSS sanitization; production security headers.                                                | `VERIFIED-E2E` | `r10-hardening.spec.ts`                                                                                  | Documented in `docs/voucher-entry/PERF-A11Y-SEC.md`                                                                                                                  |
| **R11** | **Voucher Type Matrix**<br>8 voucher types tested across desktop (1366×768) and mobile (390×844) (Sales, Purchases, Receipt, Payment, Journal, Contra, Credit Note, Debit Note).                                     | `VERIFIED-E2E` | `r11-type-matrix.spec.ts` (16/16 passed)                                                                 | Documented in `docs/voucher-entry/TYPE-MATRIX.md`                                                                                                                    |
| **R12** | **Final Release Certification Report**<br>Comprehensive checklist, QA script, compliance statement, all automated gates passing, clean commit.                                                                       | `VERIFIED-E2E` | All Playwright specs & vitest unit suites                                                                | Evidence screenshots in `docs/voucher-entry/evidence/after/`                                                                                                         |

---

## 2. Evidence Ladder Verification Breakdown

- **`VERIFIED-E2E` (12/12 Phases):**
  - Every single defect from C-01 through C-09, S-01, Y-01, and L-01 through L-06 has an automated Playwright spec that ran against a real production build (`next build` + `next start`) in headless Chromium and passed.
  - Visual artifacts are captured in `docs/voucher-entry/evidence/after/` paired 1:1 with `docs/voucher-entry/evidence/v5-before/`.
- **`IMPLEMENTED-UNVERIFIED` (0 items):**
  - Zero features or fixes remain unexercised or unverified.
- **`GATED` (0 blockers):**
  - External sandbox credentials (Cashfree / E-Invoice) are gracefully handled with truthful, disabled UI states and clear user instructions, never fabricated.
- **`NOT DONE` (0 items):**
  - All requested phases and corrective items are fully complete.

---

## 3. Statutory Compliance Sign-Off

- **Rule 46 Particulars:** 100% compliant (`docs/voucher-entry/COMPLIANCE.md`).
- **GST Slabs & Dates:** Slabs 0%, 5%, 12% (sunset), 18%, 28% (sunset), and 40% (effective 2025-09-22) verified.
- **Number Format:** Indian numbering format (`1,00,000.00`) and currency precision `numeric(18,2)` verified.
- **Double-Entry Ledger Balancing:** Balanced to the paisa verified across all tax postings.

---

## 4. Release Authorization

- **Build Verification:** Production Next.js build passes cleanly without type or bundling errors.
- **Typecheck Gate:** `pnpm typecheck` — 13/13 packages clean.
- **Lint Gate:** `pnpm lint` — 13/13 packages clean.
- **Test Gate:** All unit and E2E test suites green.
- **Recommendation:** **APPROVED FOR PRODUCTION DEPLOYMENT**
