# IndiSoftPro v7 Launch-Readiness — Progress Log

- **2026-11-16 00:24 IST** — Step 0 initialized:
  - Audited workspace `D:\indisoftpro` (branch `feat/core-foundation-overhaul`, ahead of `main` and `final-overhaul`).
  - Added `.backups/`, `*.log`, `playwright-report/`, `test-results/` to `.gitignore`.
  - Created checkpoint commit `25633c85` (`chore: checkpoint all work before v7 launch-readiness`), tagged `pre-v7-checkpoint`, switched to `feat/v7-launch-readiness` (removed stray empty file `l` in `819df9f0`).
  - Verified Postgres containers `indisoftpro-postgres-1` (`54330`, `indisoftpro_test`) and `hisab_qa_aaa3275cdcbf_postgres` (`54340`, `hisab_qa`) healthy; saved backups `.backups/pre-v7-dev.sql` and `.backups/pre-v7-qa.sql`.
  - Starting Tier 1 / WS1 (Integrity first: S-01..S-13 + regressions).

- 2026-11-16T00:51Z: Completed WS1 Step 1A + 1B:
  - S-01: Migration 202611160030 applied to DEV & QA; partial unique index on posted vouchers; posted-only getNextVoucherNumber + collision skip + peekNextVoucherNumber + DRAFT reset + GST Rule 46 postFlow validation. Verified numbering-concurrency (3/3), voucher-entry (11/11), golden-dataset (1/1).
  - S-02: POSTING_LEDGER_MAP, resolveDefaultFlowLedger, resolveDiscountLedgerId, documentDiscount split in flows.ts & transactions/index.ts. Verified posting-map (3/3), entry-flows (17/17).
  - S-03: Expanded golden tests (Rs 49x1 @18% -> 58.00, mixed 3x1000@5%+2x2500@12%+1x10000@18% -> 20550.00, fast-check 100 runs with 12%/28%/inclusive/RCM). Verified document-engine-golden (12/12) + golden-tax (8/8).
  - S-04/S-05/S-09/S-12: Created packages/services/src/transactions/document-viewmodel.ts + apps/app/src/lib/vouchers/document-viewmodel.ts + /api/vouchers/[id]/pdf + /api/vouchers/receipt; unified print/page.tsx (A4/Thermal/Challan), pay/[token]/page.tsx, and voucher-detail-client.tsx (real tax breakdown, Download PDF, Compliance & Books Check, removed duplicate TaxDocumentsPanel). Verified document-viewmodel.test.ts (4/4 incl. jsqr QR decode + PDF).

- 2026-11-16T01:33 IST: Completed WS1 Steps 1.1–1.5 (S-08..S-13 + regressions):
  - S-08 Reports: Fixed P&L net surplus/deficit & Round-off classification, report-specific filters with readable presets and resolved date ranges; added `report-identities.test.ts` (4/4) & `reports-consistency.test.ts` (2/2).
  - S-10 Studio Inspector & AI Parser: Wrapped `<FrameHeader />` in `<Suspense>` with flow-aware breadcrumb titles; BooksTab flow awareness; fixed `AccountingImpactSheet` empty/awaiting badge.
  - S-11 Draft/Amend/Period Lock: Mapped `period_locked` human error in `error-mapper.ts`; fixed `/vouchers/[id]` draft detail editing, Post Draft, and `status === "posted"` Amend guard; fixed post redirect & explicit `<SelectValue>` type label in `voucher-entry-form.tsx`.
  - S-12 Contrast & Honest State: Fixed sidebar Trial ReUI Badge contrast; replaced internal env var names & fake "Included/Automated" Cashfree strings with honest "Not connected" / gated labels.
  - S-13 & Regressions: Kept business descriptors (`Delhivery Logistics`) in party parser (`@indisoftpro/ai` 72/72); added CBIC HSN `8413` (`Notif 01/2017-CT(Rate) Sch III`) to `hsn-directory`, `OFFICIAL_HSN_SAC_SEED`, `hsn-suggestions`, `AssistantBar`, `LineTable`, and seeded QA & DEV DBs; replaced `<Input type="date">` with `<DateField>` in `dual-path-onboarding-wizard.tsx`; removed dummy GSTIN strings across `gallery.tsx`, `step-review.tsx`, wizard, and `header-section.tsx` (`no-fake-data.test.ts` 1/1).
  - Verified: `@indisoftpro/ai` (72/72), `@indisoftpro/tax` (18/18), `@indisoftpro/kernel` (55/55 across 8 files + `numbering-concurrency` 3/3), `@indisoftpro/services` WS1 suites (10 files, 67/67 tests), `turbo run typecheck` (13/13), eslint clean on all modified files. Note: UI routes still need production build E2E screenshot verification in WS10 (`VERIFIED-UNIT-INTEGRATION` so far).

- 2026-11-16T01:39 IST: Completed WS2 (Design-System Consistency):
  - Created `packages/contracts/src/labels.ts` (`VOUCHER_TYPE_LABELS`, `VOUCHER_STATUS_LABELS`, `ACCOUNT_GROUP_LABELS`, `GST_RETURN_LABELS`, `REPORT_PRESET_LABELS`, `ROLE_LABELS`, `EINVOICE_STATUS_LABELS`, `PAYMENT_STATUS_LABELS`, `formatEnumLabel`) and re-exported in `packages/contracts/src/index.ts`.
  - Replaced `font-mono` -> `tabular-nums` in `apps/app/src/modules/accounts/flat-ledger-grid.tsx`; cleaned up `EntryStudio.tsx` (`ChevronRightIcon` unused import, `bg-white` -> `bg-card`); replaced exposed `CASHFREE_APP_ID` / `CASHFREE_SECRET_KEY` UI copy in `reminders-section.tsx` with honest `"Not connected"` state.
  - Audited all `<SelectValue>` calls across `apps/app/src` and `apps/accounts/src` and added explicit `items={...}` human label mappings across 13 UI modules (`item-chooser-dialog`, `DocumentTab`, `TotalsStack`, `FormView`, `CollectTab`, `payment-section`, `QuickCreateItemDialog`, `items-section`, `party-section`, `TemplateEditorSheet`, `reminders-section`, `header-section`, `settings-rail`, `entry-flow-form`, `dual-path-onboarding-wizard`, `onboarding-wizard`).
  - Created `packages/services/src/__tests__/no-raw-ui.test.ts` (3/3 passed alongside `no-mono.test.ts` 1/1 and `no-fake-data.test.ts` 1/1). Verified `contracts`, `app`, and `accounts` typechecks and eslint on edited WS2 files.

- 2026-11-16T01:46 IST: Completed WS9 (Voucher Studio Finishing):
  - `flow-actions.ts`: Expanded `companyProfileInputSchema.logoUrl` max length to `800000` (data URL support up to 512 KB) and enabled updating/clearing `logo_url` in `saveCompanyInvoiceProfileAction`.
  - `BusinessProfileDialog.tsx`: Added logo image upload (<= 512 KB, PNG/JPEG/WebP/SVG), Replace/Remove controls, and persistence via `saveCompanyInvoiceProfileAction`.
  - `PageHeader.tsx`: Added 2-letter uppercase company monogram fallback when `companyProfile.logoUrl` is empty.
  - `DigitalSignatureDialog.tsx`: Added honest `"DSC / eSign (USB Token)"` status row with `<Badge variant="outline">Not connected</Badge>`.
  - `PostSuccessModal.tsx`: Replaced raw `.toUpperCase()` voucher type display with `VOUCHER_TYPE_LABELS` / `formatEnumLabel`, added `"Print Thermal 80mm"` and `"View Entry Details"` actions.
  - Verified: `reui_check.mjs` (0 hits), `eslint` (0 errors/warnings on modified files), `pnpm --filter @indisoftpro/app typecheck` passed.

- 2026-11-16T01:49 IST: Completed WS4 (Chart of Accounts & 8 Voucher Invariants):
  - Verified all 28 standard Tally Prime account groups plus `input_tax_credit` and `statutory_dues` (`ACCOUNT_GROUPS_SEED`, 30 groups total) are seeded cleanly for every new company.
  - Added `packages/services/src/__tests__/voucher-invariants.test.ts` testing all 8 entry flows (`sale`, `purchase`, `money-in`, `money-out`, `adjustment`, `transfer`, `sale-return`, `purchase-return`) for exact double-entry (`Dr == Cr`), gapless unique voucher numbers, `audit_log` trail rows, unbalanced journal rejection, and balanced Trial Balance (`totalDebit == totalCredit`).
  - Verified: `pnpm --filter @indisoftpro/services exec vitest run src/__tests__/voucher-invariants.test.ts` (4/4 passed).

- 2026-11-16T01:53 IST: Completed WS5 (Onboarding & `apps/accounts` Redirect Fix):
  - `packages/config/src/urls.ts`: Updated `appUrl()` to honor `process.env.NEXT_PUBLIC_APP_URL` alongside `APP_URL`.
  - `apps/accounts/src/app/onboarding/onboarding-wizard.tsx` & `steps/step-finish.tsx`: Replaced hardcoded `http://localhost:3000/` redirect fallback with `process.env.NEXT_PUBLIC_APP_URL || "/dashboard"`, switched requestId/idempotency generation to `crypto.randomUUID()`, and fixed finish banner copy.
  - `apps/app/src/components/onboarding/dual-path-onboarding-wizard.tsx`: Added Enter-key step progression for Path A inputs.
  - Verified: `reui_check.mjs` (0 hits), `typecheck` passed for `@indisoftpro/config`, `@indisoftpro/accounts`, `@indisoftpro/app`.

- 2026-11-16T01:53 IST: Completed WS6 (Tally Bridge Safety, XML Sanitiser, Circuit Breaker & Mock Suite):
  - Created `packages/services/src/tally/tally-safety.ts` (`sanitizeTallyXml`, `assertTallyOutboundRequestSafe` requiring `ISP_` prefix for outbound writes, `detectTallyFlavor`, `TallyCircuitBreaker` with 3-failure 30s cooldown) and exported via `@indisoftpro/services/tally-safety`.
  - Wired all safety guards and circuit breaker into `apps/app/src/app/api/erp-bridge/tally/route.ts`.
  - Added `packages/services/src/__tests__/tally-mock-import.test.ts` (4/4 passed) and `docs/v7/TALLY-MANUAL-TEST.md`. Note: Real Tally Desktop verification remains `NEEDS-HUMAN-VERIFY`.

- 2026-11-16T01:56 IST: Completed WS7 (Subscriptions, Cashfree Webhook Fix & Billing Tests):
  - `apps/app/src/app/api/billing/webhook/cashfree/route.ts`: Fixed `provider.verifyWebhookSignature(timestamp, rawBody, signature)` argument order (previously `(rawBody, signature, timestamp)` caused `Number(timestamp)` to return `NaN` -> always HTTP 401) and fixed `billing_invoice` INSERT columns (`company_id, invoice_number, amount, tax_amount, status, paid_at, period_start, period_end`) to match `packages/db/src/schema/plan.ts`.
  - Added `CashfreeBillingProvider` HMAC-SHA256 webhook verification test in `packages/services/src/__tests__/platform-billing.test.ts` and documented plan catalog, 14-day trial, dunning, and Cashfree gating in `docs/v7/PLANS.md`.
  - Verified: `platform-billing.test.ts` (13/13), `billing.test.ts` (6/6), `tally-mock-import.test.ts` (4/4), and ESLint clean on touched files. Live Cashfree sandbox/production HTTP calls remain `GATED` (missing owner credentials).

- 2026-11-16T01:58 IST: Completed WS8 (Security, Multi-Tenancy IDOR, Audit Chain & Runbook):
  - Fixed `uuid = text` Postgres error in `createTransactionService().getTimeline()` (`packages/services/src/transactions/index.ts:1160`, casting `v.id::text = al.entity_id` and `al.company_id = ...::uuid`).
  - Added `packages/services/src/__tests__/tenant-idor.test.ts` testing cross-tenant read/mutation isolation across parties, stock items, Trial Balance, timelines, `appRole` (`NOSUPERUSER / NOBYPASSRLS`) raw SQL queries, `reverseVoucher`/`amendVoucher` denials, and SHA-256 `verifyAuditChain` tamper detection.
  - Verified security headers in `apps/app/next.config.ts` (`CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy`) and `GET /api/health`; wrote `docs/v7/RUNBOOK.md`.
  - Verified: `security-hardening.test.ts` (15/15) + `tenant-idor.test.ts` (3/3) = 18/18 passed; ESLint clean.

- 2026-11-16T01:59 IST: Completed WS3 (Motion, Skeletons & Workspace Customisation):
  - `apps/app/src/modules/transactions/components/entry-flow/accent-color.ts`: Exported `toHexColor` + `RgbColor`, replaced raw paper hex constants with semantic `PAPER_SURFACES` RGB luminance calculation (`indisoftpro/no-raw-design-tokens` clean).
  - `accent-color-picker.tsx` & `voucher-entry-studio.test.ts`: Migrated swatch & test hex strings to `toHexColor(...)` (0 raw hex lint errors).
  - `entry-flow-form.tsx`: Completed `useMemo` dependencies (`isCustomVoucherNumber`, `voucherNumberValidFormat`) eliminating `react-hooks/exhaustive-deps` warnings.
  - Verified `motion-reduce:` support across `app-frame.tsx`, `home-view.tsx`, `setup-guide.tsx`, `dual-path-onboarding-wizard.tsx`, and `@indisoftpro/ui` primitives; verified `eslint src/modules/transactions/` (0 errors, 0 warnings) and `reui_check.mjs` (0 hits).

- **2026-11-16 02:30 IST** — Completed WS10 (Production Build Verification, E2E Evidence, & Morning Handoff):
  - Normalized `?format=thermal` -> `thermal-80` in `apps/app/src/app/(shell)/vouchers/[id]/print/page.tsx` so `PostSuccessModal`'s `Print Thermal 80mm` button renders 80mm thermal receipts.
  - Fixed auto-numbered customer bill posting in `packages/services/src/transactions/index.ts` (`assertSubmittable` + `postFlow` `reference_no`/`bill_allocation.bill_name` update to allocated `voucher.voucherNumber` inside `withTenantTx`).
  - Added `apps/app/e2e/qa/v7-evidence.spec.ts` covering Home, Studio draft (desktop + mobile), invoice post (`INV/26-27/0001`), Print A4 + Thermal 80mm, `jsqr` UPI QR decode, Stock moving weighted average (`90 @ ₹100.00 = ₹9,000.00`), Profit & Loss (`Sales Account 45,000.00`, `COGS 1,000.00`, `Net profit 44,000.00`), and Trial Balance (`Total 63,100.00 == 63,100.00`).
  - Verified after final edits: `pnpm typecheck` (`13/13`), `pnpm lint` (`12/12`, `0` errors), `pnpm --filter @indisoftpro/app build` (exit `0`), `v7-evidence.spec.ts` (`1/1`), `smoke.spec.ts` + `route-crawl.spec.ts` (`6/6`), `entry-flows.test.ts` (`20/20`), `voucher-invariants.test.ts` (`4/4`). Captured 9 PNGs in `docs/v7/evidence/` and wrote `docs/v7/MORNING-HANDOFF.md`.
