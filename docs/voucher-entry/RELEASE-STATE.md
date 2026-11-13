# Voucher Entry Studio v6-RELEASE State & Audit Log

**Repository:** `D:\indisoftpro-accounting`  
**Worktree:** `D:\wt-ui`  
**Branch:** `final-overhaul`  
**Date:** 2026-11-13  
**Auditor / Engineer:** Principal Full-Stack & Systems Engineer  

---

## 0. Current Phase & Progress

- **Current Phase:** `PHASE R2 — One calculation engine, one document state (P0 · closes C-01, C-02, C-06, C-09)` [COMPLETE]
- **What is done:**
  - Preserved 12 v5 baseline screenshots in `docs/voucher-entry/evidence/v5-before/`.
  - Installed verified test tooling (`jsqr`, `pdf-parse`, `pngjs`, `fast-check`).
  - Authored test harness fixtures and assertions in `e2e/fixtures/golden.ts` and `e2e/support/helpers.ts`.
  - Authored QA company setup & teardown harness in `e2e/support/qa-company-setup.ts`.
  - Configured Playwright for isolated production builds (`webServer` starts production server, `reuseExistingServer: false`, reporter: `line`).
  - Authored 17 defect test specifications in `apps/app/e2e/defects/` (`C-01.spec.ts` through `L-06.spec.ts`).
  - Authored pure synchronous calculation engine `computeDocument` with half-up rounding to the paisa (`Decimal.ROUND_HALF_UP`) and Indian words conversion in `packages/services/src/transactions/document-engine.ts`.
  - Authored 10 golden test cases G1–G10 in `packages/services/src/__tests__/document-engine-golden.test.ts` (intra/inter-state, inclusive, mixed rates, document discount allocation, roundoff both directions, reverse charge, ₹99,99,99,999.99 large numbers, <50ms 200 lines, balanced journal, fast-check 100 random docs) — **10/10 passed**.
  - Exported `./transactions/document-engine` from `@indisoftpro/services` for client-safe bundle purity without database driver dependencies.
  - Wired `computeDocument` synchronously across `entry-flow-form.tsx`, `<FormView />`, `<TotalsStack />`, `<FooterBlocks />`, and `<LineTable />`.
  - Fixed Base UI `<SelectValue>` to render human-readable `${matched.rate}% GST` instead of raw UUIDs.
  - Upgraded `LineTable` to semantic HTML `table` with `tr` and `td`, preventing line table drop at 105% zoom.
  - Refactored `ReviewPopover` badge to display blocking issues count only on a single line, turning green "Ready to post" when blocking issues are 0.
  - Executed Playwright E2E suite against production build: **C-01, C-02, C-06, C-09 all passed (4/4 passed in 44.1s)**.
- **What is red (remaining defect backlog):**
  - `C-03.spec.ts`: HSN 9983 on goods pumps, literal placeholder "HSN/SAC".
  - `C-04.spec.ts`: Pay page amount disparity (₹47.00 vs ₹53,100.00).
  - `C-05.spec.ts`: Internal voucher code `SLS/0001` instead of series number `INV/26-27/0001`.
  - `C-07.spec.ts`: Missing mandatory Rule 46 invoice fields (TAX INVOICE, supplier GSTIN/state, RCM).
  - `C-08.spec.ts`: Bank/UPI toggles ON with no bank configured.
  - `S-01.spec.ts`: Header still shows "Unsaved changes" after post; missing WhatsApp and Copy Link.
  - `Y-01.spec.ts`: Pay page lacks dynamic QR, shows "256-Bit SSL Encrypted & RBI Compliant" and leaks "0% platform fee".
  - `L-01.spec.ts`: 1366x768 laptop form column width squeezed below 520px.
  - `L-02.spec.ts`: Mobile 390x844 items card is read-only summary with no item entry controls.
  - `L-03.spec.ts`: Paper opens at 105% cutting off footer.
  - `L-04.spec.ts`: US date format, raw 27 PoS without state name, "Bal:" jargon.
  - `L-05.spec.ts`: Business Profile dialog controls flush to edge with <20px padding, misleading "Add Digital Signature".
  - `L-06.spec.ts`: Sidekick popover causes heavy full-app blur and overlaps layout improperly.
- **Next Step:**
  - Commit Phase R2.
  - Begin **PHASE R3 — Item master, HSN/SAC, GST-rate master (P0 · closes C-03)**.

---

## 1. Defect & Spec Status Matrix

| Defect ID | Spec File | Category | Defect Summary | Status |
|---|---|---|---|---|
| **C-01** | [C-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-01.spec.ts) | P0 | Line `10 × 4.00 = ₹40.00` but Subtotal ₹0.00, Total ₹0.00 | `PASS (GREEN - VERIFIED-E2E)` |
| **C-02** | [C-02.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-02.spec.ts) | P0 | Tax % cell shows UUID `be9c4cc2-…`, rate truncated `4.` | `PASS (GREEN - VERIFIED-E2E)` |
| **C-03** | [C-03.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-03.spec.ts) | P0 | HSN 9983 on goods pumps, literal placeholder "HSN/SAC" | `FAIL (RED)` |
| **C-04** | [C-04.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-04.spec.ts) | P0 | Pay page amount disparity (₹47.00 vs ₹53,100.00) | `FAIL (RED)` |
| **C-05** | [C-05.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-05.spec.ts) | P0 | Internal voucher code `SLS/0001` instead of series number | `FAIL (RED)` |
| **C-06** | [C-06.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-06.spec.ts) | P0 | Paper at 105% zoom drops line items table | `PASS (GREEN - VERIFIED-E2E)` |
| **C-07** | [C-07.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-07.spec.ts) | P0 | Statutory Rule 46 omissions (TAX INVOICE, supplier GSTIN, state code, RCM) | `FAIL (RED)` |
| **C-08** | [C-08.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-08.spec.ts) | P0 | Bank/UPI toggles ON with no bank configured | `FAIL (RED)` |
| **C-09** | [C-09.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-09.spec.ts) | P0 | Review badge count undefined vs blocking count | `PASS (GREEN - VERIFIED-E2E)` |
| **S-01** | [S-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/S-01.spec.ts) | P0 | Unsaved changes after post, missing WhatsApp and Copy Link | `FAIL (RED)` |
| **Y-01** | [Y-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/Y-01.spec.ts) | P0 | Pay page lacks QR, shows "RBI Compliant" & "0% platform fee" | `FAIL (RED)` |
| **L-01** | [L-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-01.spec.ts) | P1 | 1366x768 form column squeezed below 520px | `FAIL (RED)` |
| **L-02** | [L-02.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-02.spec.ts) | P1 | Mobile 390x844 items read-only summary, no line entry | `FAIL (RED)` |
| **L-03** | [L-03.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-03.spec.ts) | P1 | Paper opens at 105% cutting off footer | `FAIL (RED)` |
| **L-04** | [L-04.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-04.spec.ts) | P1 | US date format, raw 27 PoS, "Bal:" jargon | `FAIL (RED)` |
| **L-05** | [L-05.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-05.spec.ts) | P1 | Profile dialog zero padding, raw 27, "Add Digital Signature" | `FAIL (RED)` |
| **L-06** | [L-06.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-06.spec.ts) | P1 | Sidekick heavy full-app blur, improper overlap | `FAIL (RED)` |
| **S-01** | [S-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/S-01.spec.ts) | P0 | Unsaved changes after post, missing WhatsApp and Copy Link | `FAIL (RED)` |
| **Y-01** | [Y-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/Y-01.spec.ts) | P0 | Pay page lacks QR, shows "RBI Compliant" & "0% platform fee" | `FAIL (RED)` |
| **L-01** | [L-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-01.spec.ts) | P1 | 1366x768 form column squeezed below 520px | `FAIL (RED)` |
| **L-02** | [L-02.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-02.spec.ts) | P1 | Mobile 390x844 items read-only summary, no line entry | `FAIL (RED)` |
| **L-03** | [L-03.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-03.spec.ts) | P1 | Paper opens at 105% cutting off footer | `FAIL (RED)` |
| **L-04** | [L-04.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-04.spec.ts) | P1 | US date format, raw 27 PoS, "Bal:" jargon | `FAIL (RED)` |
| **L-05** | [L-05.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-05.spec.ts) | P1 | Profile dialog zero padding, raw 27, "Add Digital Signature" | `FAIL (RED)` |
| **L-06** | [L-06.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-06.spec.ts) | P1 | Sidekick heavy full-app blur, improper overlap | `FAIL (RED)` |
