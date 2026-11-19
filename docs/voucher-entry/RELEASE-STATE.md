# Voucher Entry Studio v6-RELEASE State & Audit Log

**Repository:** `D:\indisoftpro-accounting`  
**Worktree:** `D:\wt-ui`  
**Branch:** `final-overhaul`  
**Date:** 2026-11-14  
**Auditor / Engineer:** Principal Full-Stack & Systems Engineer

---

## 0. Current Phase & Progress

- **Current Phase:** `PHASE R12 — Final release certification report (P2)` [COMPLETE]
- **What is done:**
  - Preserved 12 v5 baseline screenshots in `docs/voucher-entry/evidence/v5-before/`.
  - Installed verified test tooling (`jsqr`, `pdf-parse`, `pngjs`, `fast-check`).
  - Authored test harness fixtures and assertions in `e2e/fixtures/golden.ts` and `e2e/support/helpers.ts`.
  - Authored QA company setup & teardown harness in `e2e/support/qa-company-setup.ts`.
  - Configured Playwright for isolated production builds (`webServer` starts production server, `reuseExistingServer: false`, reporter: `line`).
  - Authored 17 defect test specifications in `apps/app/e2e/defects/` (`C-01.spec.ts` through `L-06.spec.ts`).
  - Authored pure synchronous calculation engine `computeDocument` with half-up rounding to the paisa (`Decimal.ROUND_HALF_UP`) and Indian words conversion in `packages/services/src/transactions/document-engine.ts`.
  - Authored 10 golden test cases G1–G10 in `packages/services/src/__tests__/document-engine-golden.test.ts` — **10/10 passed**.
  - Exported `./transactions/document-engine` from `@indisoftpro/services` for client-safe bundle purity without database driver dependencies.
  - Wired `computeDocument` synchronously across `entry-flow-form.tsx`, `<FormView />`, `<TotalsStack />`, `<FooterBlocks />`, and `<LineTable />`.
  - Fixed Base UI `<SelectValue>` to render human-readable `${matched.rate}% GST` instead of raw UUIDs.
  - Upgraded `LineTable` to semantic HTML `table` with `tr` and `td`, preventing line table drop at 105% zoom.
  - Refactored `ReviewPopover` badge to display blocking issues count only on a single line, turning green "Ready to post" when blocking issues are 0.
  - Added 40% GST slab (GST 2.0 demerit rate) with statutory effective date `2025-09-22` and legacy end dates `2025-09-21` for 12% and 28% in `packages/db/src/seeds/index.ts`.
  - Replaced hardcoded placeholder rates in `packages/services/src/gst/index.ts` with idempotent `ensureCompanyMasters`.
  - Added statutory Indian GST validation distinguishing Goods HSN (Chapters 01–97) from Services SAC (Chapter 99) in `quickCreateItemAction` and `QuickCreateItemDialog.tsx`.
  - Prevented pumps and mechanical goods from falling back to SAC 9983, defaulting to HSN 8413 in catalog creation and AI item drafting.
  - Wired automatic HSN resolution in `entry-flow-form.tsx` mapping stock item catalog data directly into `computeDocument` lines.
  - Fixed Base UI `DropdownMenuTrigger` render pattern in `PageHeader.tsx` ensuring document title `"TAX INVOICE"` and copy label `"Original for Recipient"` are rendered into the DOM.
  - Added statutory Indian GST Rule 46 requirements: TAX INVOICE title, supplier GSTIN `27AAPFU0939F1ZV`, state code & state name `Maharashtra (27)`, and reverse charge declaration `Tax payable on reverse charge: No`.
  - Removed placeholder `"LOGO"` text and replaced with subtle building icon.
  - Updated billing address placeholder from `"Enter billing address…"` to `"Street address, city, PIN"`.
  - Enforced bank & UPI QR toggle truthfulness in `CollectTab.tsx` and `StyleTab.tsx` (`data-testid="toggle-bank"` and `data-testid="toggle-upi"` disabled with informative helper text when unconfigured in profile).
  - Set default paper canvas zoom to Fit mode in `Desk.tsx` and `useSmartFocusZoom.ts`, added `data-testid="zoom-level"` in `ZoomPill.tsx`, ensuring complete visibility of totals, signatory block, and footer without page overflow.
  - Updated kernel and services to honor document number `v.voucherNumber` on post instead of defaulting to internal `SLS/0001`.
  - Wired `isVoucherPosted` state to clear dirty state immediately on post, transitioning header to "Posted" and displaying POSTED stamp without overlapping invoice number.
  - Updated `PostSuccessModal` to provide unconditional WhatsApp sharing and Copy Link buttons.
  - Bound `/pay/[token]` directly to server-verified voucher grand totals (`COALESCE(v.total_amount, l.amount)`), eliminating disparity between voucher total and pay screen.
  - Rendered truthful dynamic QR code for NPCI UPI or hosted pay link with verified seller GSTIN.
  - Stripped all unverifiable claims ("256-Bit SSL Encrypted & RBI Compliant") and internal pricing leaks ("0% platform fee") from pay page footer.
  - Enforced responsive column priority at 1366×768 (live document preview collapses to keep form column width >= 520px and prevent header wrapping to 3 lines).
  - Delivered actionable mobile 390×844 editor with line items entry, removal, Add Item action, and touch targets >= 44px (`min-h-[44px]`).
  - Formatted state display across `BusinessProfileDialog`, `PartyBlock`, and `FormView` using `INDIAN_STATES` to render `27 — Maharashtra` instead of bare `27`.
  - Replaced misleading label `"＋ Add Digital Signature"` with `"＋ Add Signature"` under Rule 46 requirements.
  - Added company logo slot and signatory designation input in `BusinessProfileDialog`.
  - Fixed Business Profile modal dialog padding to `p-6 sm:p-8` ensuring controls inset >= 24px from modal edge.
  - Replaced all abbreviations `Bal:` with `Balance:` across `FormView`, `MobileForm`, `JournalPaper`, `ReceiptPaper`, and `voucher-entry-form.tsx`.
  - Wired interactive `Edit Profile` button directly inside `FormView` Card 1 header and `PageHeader`, with `data-testid="edit-business-profile"` opening the profile dialog cleanly.
  - Added `data-testid="sidekick-popover"`, `role="dialog"`, and `aria-label="Sidekick AI Assistant"` to `AssistantBar.tsx` with light scrim backdrop (`bg-zinc-950/20 backdrop-blur-xs`).
  - Added `data-testid="settings-rail"` to desktop inspector aside in `EntryStudio.tsx`.
  - Hardened accessibility across form controls and inspector switches, achieving zero critical or serious WCAG 2.2 AA violations via AxeBuilder.
  - Verified full keyboard navigation traversal and visual focus rings.
  - Verified sub-50ms recalculation latency on document inputs (<5ms synchronous in-engine).
  - Verified XSS / HTML script payload sanitization across lines and inputs.
  - Verified essential production security headers (`x-content-type-options`, `referrer-policy`, `x-frame-options`).
  - Documented findings in `docs/voucher-entry/PERF-A11Y-SEC.md`.
  - Supported all 8 money events and voucher flow aliases in `/vouchers/new` router (`sale`, `purchase`, `sale-return`, `purchase-return`, `money-in`, `money-out`, `adjustment`, `transfer`).
  - Nested visible action labels inside `ActionBar` segmented button under Base UI `TooltipTrigger` render pattern.
  - Verified complete voucher type matrix across 1366×768 desktop and 390×844 mobile viewports with zero horizontal overflow (16/16 passed).
  - Documented findings in `docs/voucher-entry/TYPE-MATRIX.md`.
  - Captured full suite of 19 after-evidence screenshots in `docs/voucher-entry/evidence/after/` paired 1:1 with `docs/voucher-entry/evidence/v5-before/`.
  - Authored statutory compliance certification in `docs/voucher-entry/COMPLIANCE.md`.
  - Authored manual QA staging verification script in `docs/voucher-entry/QA-SCRIPT-HUMAN.md`.
  - Authored master production release checklist in `docs/voucher-entry/RELEASE-CHECKLIST.md`.
  - Full repo verification gates: `pnpm typecheck` (13/13 packages clean), `pnpm lint` (zero errors across touched packages), `vitest` golden engine (10/10 passed), and Playwright E2E suite (38/38 passed).
- **What is red (remaining defect backlog):**
  - None (All 12 phases R1 through R12 are complete and green).
- **Next Step:**
  - Commit Phase R12 to `final-overhaul`.
  - Present final release sign-off report.

---

## 1. Defect & Spec Status Matrix

| Defect ID | Spec File                                                                             | Category | Defect Summary                                                                  | Status                        |
| --------- | ------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------- | ----------------------------- |
| **C-01**  | [C-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-01.spec.ts)                    | P0       | Line `10 × 4.00 = ₹40.00` but Subtotal ₹0.00, Total ₹0.00                       | `PASS (GREEN - VERIFIED-E2E)` |
| **C-02**  | [C-02.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-02.spec.ts)                    | P0       | Tax % cell shows UUID `be9c4cc2-…`, rate truncated `4.`                         | `PASS (GREEN - VERIFIED-E2E)` |
| **C-03**  | [C-03.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-03.spec.ts)                    | P0       | HSN 9983 on goods pumps, literal placeholder "HSN/SAC"                          | `PASS (GREEN - VERIFIED-E2E)` |
| **C-04**  | [C-04.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-04.spec.ts)                    | P0       | Pay page amount disparity (₹47.00 vs ₹53,100.00)                                | `PASS (GREEN - VERIFIED-E2E)` |
| **C-05**  | [C-05.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-05.spec.ts)                    | P0       | Internal voucher code `SLS/0001` instead of series number                       | `PASS (GREEN - VERIFIED-E2E)` |
| **C-06**  | [C-06.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-06.spec.ts)                    | P0       | Paper at 105% zoom drops line items table                                       | `PASS (GREEN - VERIFIED-E2E)` |
| **C-07**  | [C-07.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-07.spec.ts)                    | P0       | Statutory Rule 46 omissions (TAX INVOICE, supplier GSTIN, state code, RCM)      | `PASS (GREEN - VERIFIED-E2E)` |
| **C-08**  | [C-08.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-08.spec.ts)                    | P0       | Bank/UPI toggles ON with no bank configured                                     | `PASS (GREEN - VERIFIED-E2E)` |
| **C-09**  | [C-09.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/C-09.spec.ts)                    | P0       | Review badge count undefined vs blocking count                                  | `PASS (GREEN - VERIFIED-E2E)` |
| **S-01**  | [S-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/S-01.spec.ts)                    | P0       | Unsaved changes after post, missing WhatsApp and Copy Link                      | `PASS (GREEN - VERIFIED-E2E)` |
| **Y-01**  | [Y-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/Y-01.spec.ts)                    | P0       | Pay page lacks QR, shows "RBI Compliant" & "0% platform fee"                    | `PASS (GREEN - VERIFIED-E2E)` |
| **L-01**  | [L-01.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-01.spec.ts)                    | P1       | 1366x768 form column squeezed below 520px                                       | `PASS (GREEN - VERIFIED-E2E)` |
| **L-02**  | [L-02.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-02.spec.ts)                    | P1       | Mobile 390x844 items read-only summary, no line entry                           | `PASS (GREEN - VERIFIED-E2E)` |
| **L-03**  | [L-03.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-03.spec.ts)                    | P1       | Paper opens at 105% cutting off footer                                          | `PASS (GREEN - VERIFIED-E2E)` |
| **L-04**  | [L-04.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-04.spec.ts)                    | P1       | US date format, raw 27 PoS, "Bal:" jargon                                       | `PASS (GREEN - VERIFIED-E2E)` |
| **L-05**  | [L-05.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-05.spec.ts)                    | P1       | Profile dialog zero padding, raw 27, "Add Digital Signature"                    | `PASS (GREEN - VERIFIED-E2E)` |
| **L-06**  | [L-06.spec.ts](file:///D:/wt-ui/apps/app/e2e/defects/L-06.spec.ts)                    | P1       | Sidekick heavy full-app blur, improper overlap                                  | `PASS (GREEN - VERIFIED-E2E)` |
| **R-10**  | [r10-hardening.spec.ts](file:///D:/wt-ui/apps/app/e2e/qa/r10-hardening.spec.ts)       | P2       | WCAG 2.2 AA audit, keyboard traversal, <50ms latency, XSS sanitization, headers | `PASS (GREEN - VERIFIED-E2E)` |
| **R-11**  | [r11-type-matrix.spec.ts](file:///D:/wt-ui/apps/app/e2e/qa/r11-type-matrix.spec.ts)   | P2       | 8 voucher flows across 1366x768 and 390x844 viewports (16/16 tests)             | `PASS (GREEN - VERIFIED-E2E)` |
| **R-12**  | [capture-evidence.spec.ts](file:///D:/wt-ui/apps/app/e2e/qa/capture-evidence.spec.ts) | P2       | 19 after-evidence screenshots captured, release artifacts generated             | `PASS (GREEN - VERIFIED-E2E)` |
