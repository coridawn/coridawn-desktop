# Voucher Entry Studio v6-RELEASE State & Audit Log

**Repository:** `D:\indisoftpro-accounting`  
**Worktree:** `D:\wt-ui`  
**Branch:** `final-overhaul`  
**Date:** 2026-11-13  
**Auditor / Engineer:** Principal Full-Stack & Systems Engineer  

---

## 0. Current Phase & Progress

- **Current Phase:** `PHASE R1 — Harness, Fixtures, Red Suite (P0)`
- **What is done:**
  - Preserved 12 v5 baseline screenshots in `docs/voucher-entry/evidence/v5-before/`.
  - Installed verified test tooling (`jsqr`, `pdf-parse`, `pngjs`, `fast-check`).
  - Authored test harness fixtures and assertions in `e2e/fixtures/golden.ts` and `e2e/support/helpers.ts`.
  - Authored QA company setup & teardown harness in `e2e/support/qa-company-setup.ts`.
  - Configured Playwright for isolated production builds (`webServer` starts production server, `reuseExistingServer: false`, reporter: `line`).
  - Authored 17 defect test specifications in `apps/app/e2e/defects/` (`C-01.spec.ts` through `L-06.spec.ts`).
  - Executed red defect suite against production build (`NODE_ENV=production`).
- **What is red (reproducing defects faithfully):**
  - `C-01.spec.ts`: Subtotal/total calculations out-of-sync with line items.
  - `C-02.spec.ts`: Raw UUID `be9c4cc2-…` in tax cell and truncated numbers after AI apply.
  - `C-03.spec.ts`: HSN 9983 on goods pumps, literal placeholder "HSN/SAC".
  - `C-05.spec.ts`: Success modal shows `SLS/0001` instead of `INV/26-27/0001`.
  - `C-06.spec.ts`: Paper drops line items table at 105% zoom.
  - `C-07.spec.ts`: Missing mandatory Rule 46 invoice fields (TAX INVOICE, supplier GSTIN/state, RCM).
  - `C-09.spec.ts`: Review badge count undefined vs blocking count.
  - `S-01.spec.ts`: Header still shows "Unsaved changes" after post; missing WhatsApp and Copy Link.
  - `Y-01.spec.ts`: Pay page shows unverifiable "256-Bit SSL Encrypted & RBI Compliant" and leaks "0% Indisoftpro platform fee".
  - `L-01.spec.ts`: 1366x768 laptop form column width squeezed below 520px.
  - `L-02.spec.ts`: Mobile 390x844 items card is read-only summary with no item entry controls.
  - `L-03.spec.ts`: Paper opens at 105% cutting off footer.
  - `L-04.spec.ts`: US date format, raw 27 PoS without state name, "Bal:" jargon.
  - `L-05.spec.ts`: Business Profile dialog controls flush to edge with <20px padding, misleading "Add Digital Signature".
  - `L-06.spec.ts`: Sidekick popover causes heavy full-app blur and overlaps layout improperly.
- **Next Step:**
  - Commit Phase R1 as `R1: red suite (17 defect specs failing on production build)`.
  - Begin **PHASE R2 — One calculation engine, one document state (P0 · closes C-01, C-02, C-06, C-09)**.

---

## 1. Defect & Spec Status Matrix (Red Suite)

| Defect ID | Spec File | Category | Defect Summary | Status |
|---|---|---|---|---|
| **C-01** | [C-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-01.spec.ts) | P0 | Line `10 × 4.00 = ₹40.00` but Subtotal ₹0.00, Total ₹0.00 | `FAIL (RED)` |
| **C-02** | [C-02.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-02.spec.ts) | P0 | Tax % cell shows UUID `be9c4cc2-…`, rate truncated `4.` | `FAIL (RED)` |
| **C-03** | [C-03.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-03.spec.ts) | P0 | HSN 9983 on goods pumps, literal placeholder "HSN/SAC" | `FAIL (RED)` |
| **C-04** | [C-04.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-04.spec.ts) | P0 | Pay page amount disparity (₹47.00 vs ₹53,100.00) | `FAIL (RED)` |
| **C-05** | [C-05.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-05.spec.ts) | P0 | Internal voucher code `SLS/0001` instead of series number | `FAIL (RED)` |
| **C-06** | [C-06.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-06.spec.ts) | P0 | Paper at 105% zoom drops line items table | `FAIL (RED)` |
| **C-07** | [C-07.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-07.spec.ts) | P0 | Statutory Rule 46 omissions (TAX INVOICE, supplier GSTIN, state code, RCM) | `FAIL (RED)` |
| **C-08** | [C-08.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-08.spec.ts) | P0 | Bank/UPI toggles ON with no bank configured | `FAIL (RED)` |
| **C-09** | [C-09.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-09.spec.ts) | P0 | Review badge count undefined vs blocking count | `FAIL (RED)` |
| **S-01** | [S-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/S-01.spec.ts) | P0 | Unsaved changes after post, missing WhatsApp and Copy Link | `FAIL (RED)` |
| **Y-01** | [Y-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/Y-01.spec.ts) | P0 | Pay page lacks QR, shows "RBI Compliant" & "0% platform fee" | `FAIL (RED)` |
| **L-01** | [L-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-01.spec.ts) | P1 | 1366x768 form column squeezed below 520px | `FAIL (RED)` |
| **L-02** | [L-02.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-02.spec.ts) | P1 | Mobile 390x844 items read-only summary, no line entry | `FAIL (RED)` |
| **L-03** | [L-03.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-03.spec.ts) | P1 | Paper opens at 105% cutting off footer | `FAIL (RED)` |
| **L-04** | [L-04.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-04.spec.ts) | P1 | US date format, raw 27 PoS, "Bal:" jargon | `FAIL (RED)` |
| **L-05** | [L-05.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-05.spec.ts) | P1 | Profile dialog zero padding, raw 27, "Add Digital Signature" | `FAIL (RED)` |
| **L-06** | [L-06.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-06.spec.ts) | P1 | Sidekick heavy full-app blur, improper overlap | `FAIL (RED)` |
