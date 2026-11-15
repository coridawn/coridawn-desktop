# IndiSoftPro v7 Launch-Readiness — Morning Handoff Report

- **Branch**: `feat/v7-launch-readiness` (branched from tag `pre-v7-checkpoint` at `25633c85`)
- **Release-Candidate Tag**: `v7-rc1` (local only — **not pushed**, **not merged**, `main` untouched)
- **Generated**: `2026-11-16T02:30+05:30`
- **Databases Touched**: Local DEV (`indisoftpro_test` on `:54330`) and isolated QA (`hisab_qa` on `:54340`); pre-v7 SQL dumps preserved in `.backups/pre-v7-dev.sql` and `.backups/pre-v7-qa.sql`. Production untouched.

> This report states facts directly observed from command output, Playwright production runs (`next build && next start`), and screenshot inspection. No secrets were printed or committed.

---

## 1. Status Summary (Strict Truth Vocabulary)

Status definitions used below: `VERIFIED-E2E` (asserted in Chromium against production `next start` + fresh seeded company with screenshot evidence), `VERIFIED-SANDBOX` (real HTTP call to provider sandbox — none executed without credentials), `IMPLEMENTED-UNVERIFIED` (code/unit/integration tests only, no live E2E click-through of that external integration), `GATED` (blocked on owner credentials/env secrets), `NEEDS-HUMAN-VERIFY` (requires human/desktop verification such as live Tally Prime or CA review).

| Workstream / Area | Scope & Key Changes | Status | Evidence / Test Proof |
|---|---|---|---|
| **WS1 — Accounting & Data Integrity (`S-01`..`S-13`)** | Gapless post-time numbering (`S-01`), posting map + ledger resolution (`S-02`), single `decimal.js` tax engine (`S-03`), unified document viewmodel/print/PDF + real UPI QR (`S-04`/`S-05`), stock moving weighted average & godown selection (`S-06`), Walk-in & `paid_full` cash settlement (`S-07`), P&L/Trial Balance filter & sign fixes (`S-08`), honest GSTR status & UI badges (`S-09`/`S-12`), Studio frame/BooksTab (`S-10`), draft/amend/period-lock (`S-11`), CBIC HSN `8413` + DateField (`S-13`). Auto-numbered customer bill posting fix in `packages/services/src/transactions/index.ts`. | **`VERIFIED-E2E`** (Core Sales, Tax, Print A4/Thermal + QR, Stock Valuation, P&L, Trial Balance) | `v7-evidence.spec.ts` (`1/1`), `entry-flows.test.ts` (`20/20`), `golden-tax.test.ts` (`8/8`), `stock-valuation.test.ts` (`8/8`), `reports-consistency.test.ts` (`2/2`), `document-viewmodel.test.ts` (`4/4`), `@indisoftpro/kernel` (`55/55`), `@indisoftpro/tax` (`18/18`), `@indisoftpro/ai` (`72/72`), 9 PNGs in `docs/v7/evidence/` |
| **WS2 — Design-System & Human Labels** | Created `@indisoftpro/contracts` `labels.ts` (`VOUCHER_TYPE_LABELS`, `REPORT_PRESET_LABELS`, `VOUCHER_STATUS_LABELS`, etc.); wired explicit `<SelectValue items={...}>` across UI modules; removed raw env var names from Settings UI; replaced `font-mono` with `tabular-nums`. | **`VERIFIED-E2E`** (Home, Studio, Stock, Reports P&L/TB, `route-crawl`, `smoke`) | `no-raw-ui.test.ts` (`3/3`), `no-fake-data.test.ts` (`1/1`), `no-mono.test.ts` (`1/1`), `smoke.spec.ts` (`5/5`), `route-crawl.spec.ts` (`1/1`), `v7-evidence.spec.ts` (`1/1`) |
| **WS3 — Motion, Skeletons & Accent Customisation** | Refactored paper luminance/hex generation (`accent-color.ts`, `accent-color-picker.tsx`) to pass `indisoftpro/no-raw-design-tokens`; fixed `entry-flow-form.tsx` hook deps; verified `motion-reduce:` support. | **`IMPLEMENTED-UNVERIFIED`** (lint/unit verified; color-picker click-through not in `v7-evidence.spec.ts`) | `pnpm lint` (`0` errors), `voucher-entry-studio.test.ts` (`20/20`), `reui_check.mjs` (`0` hits) |
| **WS4 — Chart of Accounts (28 Groups) & 8 Voucher Types** | Seeded all 28 Tally Prime groups + `input_tax_credit` + `statutory_dues`; tested all 8 entry flows (`sale`, `purchase`, `money-in`, `money-out`, `adjustment`, `transfer`, `sale-return`, `purchase-return`) for `Dr == Cr`, gapless numbering, audit log trail, and balanced TB. | **`IMPLEMENTED-UNVERIFIED`** (DB integration tests pass across all 8 types; E2E UI tested `sale` only) | `voucher-invariants.test.ts` (`4/4`), `masters-idempotent.test.ts` (`4/4`) |
| **WS5 — Onboarding & Accounts Redirect** | Fixed `appUrl()` (`packages/config/src/urls.ts`), removed hardcoded `localhost:3000` fallback in `apps/accounts` wizard (`onboarding-wizard.tsx`, `step-finish.tsx`), switched idempotency keys to `crypto.randomUUID()`, added Enter-key step progression in dual-path wizard. | **`IMPLEMENTED-UNVERIFIED`** (`/onboarding` auth gate verified in `smoke.spec.ts` & `route-crawl.spec.ts`; full multi-step wizard submit not E2E tested) | `smoke.spec.ts`, `route-crawl.spec.ts`, `pnpm typecheck` (`13/13`), `pnpm lint` (`12/12`) |
| **WS6 — Tally XML Safety, Circuit Breaker & Bridge** | Added `sanitizeTallyXml`, `assertTallyOutboundRequestSafe` (`ISP_` sandbox prefix), `detectTallyFlavor`, and 30s `TallyCircuitBreaker` in `packages/services/src/tally/tally-safety.ts`; wired into `/api/erp-bridge/tally`. | **`NEEDS-HUMAN-VERIFY`** (mock HTTP tests pass; requires live desktop TallyPrime XML listener on port `9000`) | `tally-mock-import.test.ts` (`4/4`), checklist in [`docs/v7/TALLY-MANUAL-TEST.md`](file:///d:/indisoftpro/docs/v7/TALLY-MANUAL-TEST.md) |
| **WS7 — Subscriptions & Cashfree Webhook** | Fixed `verifyWebhookSignature(timestamp, rawBody, signature)` argument order in `/api/billing/webhook/cashfree`; fixed `billing_invoice` INSERT column names to match `packages/db/src/schema/plan.ts`; documented ₹20 mandate/14-day trial/grace state machine. | **`GATED`** (HMAC webhook & state machine verified in unit/integration tests; live/sandbox Cashfree HTTP calls blocked on missing credentials) | `platform-billing.test.ts` (`13/13`), `billing.test.ts` (`6/6`), [`docs/v7/PLANS.md`](file:///d:/indisoftpro/docs/v7/PLANS.md) |
| **WS8 — Security, Tenant IDOR, Audit Chain & Runbook** | Fixed `uuid = text` cast in `getTimeline()` (`packages/services/src/transactions/index.ts`); added cross-tenant IDOR + `NOBYPASSRLS` + `verifyAuditChain` tamper detection suite; verified `GET /api/health` and security headers. | **`IMPLEMENTED-UNVERIFIED`** (DB RLS/IDOR integration + security suite pass; `/api/health` checked) | `tenant-idor.test.ts` (`3/3`), `security-hardening.test.ts` (`15/15`), [`docs/v7/RUNBOOK.md`](file:///d:/indisoftpro/docs/v7/RUNBOOK.md) |
| **WS9 — Studio Business Profile, Logo & Post Modal** | Logo upload (<= 512 KB data URL) persistence, 2-letter monogram fallback (`PageHeader`), honest `"DSC / eSign (USB Token): Not connected"` badge, human labels + Thermal 80mm popup in `PostSuccessModal`. | **`VERIFIED-E2E`** (Monogram, Thermal 80mm popup, human voucher type label verified in `v7-evidence.spec.ts`) | `v7-evidence.spec.ts`, `reui_check.mjs` (`0` hits) |
| **WS10 — Production Builds, E2E Evidence & Handoff** | Verified production `next build`, production `next start` E2E walkthrough (`v7-evidence.spec.ts`, `smoke.spec.ts`, `route-crawl.spec.ts`), fixed `?format=thermal` query normalization and auto-numbered customer bill posting, captured 9 PNG screenshots. | **`VERIFIED-E2E`** | All gates documented in Section 3 below |

---

## 2. Commit Log on `feat/v7-launch-readiness`

- `25633c85` — `chore: checkpoint all work before v7 launch-readiness` (tagged `pre-v7-checkpoint`)
- `819df9f0` — `chore: remove stray empty file l`
- `78a51c86` — `feat(ws1): unify tax engine, print/PDF renderer, and S-01..S-05 integrity`
- `e3c0dd19` — `feat(ws1): fix S-06 stock valuation/godown routing and S-07 cash-sale settlement`
- `4a07ccd9` — `feat(ws1): fix S-08..S-13 reports, studio inspector, draft/amend, and regressions`
- `f86e1b01` — `feat(ws2): enforce design-system labels, SelectValue human text, and no-raw-ui test`
- `26ce3f05` — `feat(ws9): studio business profile logo upload, signature dialog, and post modal`
- `a87c6fa8` — `feat(ws4): 28 Tally CoA groups and 8-voucher invariant suite`
- `4ac726bd` — `feat(ws5): typeform onboarding flow and accounts redirect fix`
- `8c6a1118` — `feat(ws6): tally bridge safety guards, XML sanitiser, circuit breaker, and mock suite`
- `cf9dbad2` — `feat(ws7): fix cashfree webhook signature and invoice columns, add billing tests and PLANS.md`
- `6c68b854` — `feat(ws8): tenant IDOR test suite, hash-chained audit verification, and operations runbook`
- `da04d4a8` — `feat(ws3): workspace accent customisation cleanup and motion/skeleton compliance`
- **WS10 commits**: includes final fixes in [`packages/services/src/transactions/index.ts`](file:///d:/indisoftpro/packages/services/src/transactions/index.ts), [`apps/app/src/app/(shell)/vouchers/[id]/print/page.tsx`](file:///d:/indisoftpro/apps/app/src/app/(shell)/vouchers/[id]/print/page.tsx), [`apps/app/e2e/qa/v7-evidence.spec.ts`](file:///d:/indisoftpro/apps/app/e2e/qa/v7-evidence.spec.ts), 9 evidence PNGs, and handoff docs.

---

## 3. Verification & Gate Results (Exact Observed Output)

### Ran After Final Code Edits

| Command | Result | Notes |
|---|---|---|
| `pnpm typecheck` | **PASS** (`13/13` packages, `23.505s`) | `@indisoftpro/services`, `@indisoftpro/app`, and `@indisoftpro/accounts` ran uncached (`next typegen && tsc --noEmit`). |
| `pnpm lint` | **PASS** (`12/12` packages, `0` errors, `1` pre-existing warning) | Warning only at `packages/ui/src/components/reui/data-grid/data-grid.tsx:1142:5` (`react-hooks/exhaustive-deps`). |
| `pnpm --filter @indisoftpro/app build` | **PASS** (exit `0`, `40` routes) | Clean Turbopack + TypeScript production build (`next build`) after all source edits. |
| `pnpm --filter @indisoftpro/app exec playwright test e2e/qa/v7-evidence.spec.ts` | **PASS** (`1/1`, `34.3s`) | Against production `next start` (`:3300` & `:3301`) + fresh QA company + opening stock `100 @ ₹100`: posted `INV/26-27/0001` (`₹53,100.00`), decoded real UPI QR (`pa=hindustaneng@sbi&am=53100.00&cu=INR&tn=INV/26-27/0001`) via `jsqr`, verified Thermal 80mm popup, verified `/stock` (`90` qty, `₹9,000.00`), `/reports/profit-loss` (`Sales Account 45,000.00`, `COGS 1,000.00`, `Net profit 44,000.00`), `/reports/trial-balance` (`Total 63,100.00 == 63,100.00`), zero console errors, zero overflow, zero leaks. |
| `pnpm --filter @indisoftpro/app exec playwright test e2e/smoke.spec.ts e2e/route-crawl.spec.ts` | **PASS** (`6/6`, `28.5s`) | Verified production `next start` across root app & accounts routes, command palette, AI panel, Quick Start, `/dev/ui`, auth redirect gates, and zero console/page errors. |
| `pnpm --filter @indisoftpro/services exec vitest run src/__tests__/entry-flows.test.ts src/__tests__/voucher-invariants.test.ts` | **PASS** (`24/24`) | `entry-flows.test.ts` (`20/20`) + `voucher-invariants.test.ts` (`4/4`) against Postgres after final `packages/services/src/transactions/index.ts` edit. |
| `pnpm --filter @indisoftpro/services exec vitest run src/__tests__/no-raw-errors.test.ts` | **FAIL** (`6/7` passed, `1` failed) | Pre-existing assertion drift in test 1 (`no-raw-errors.test.ts:24` expected `"Choose an item from your catalog or create a new one."` vs actual `"A ledger account for this voucher line is invalid. Check the item, party, or default account mapping."`). |

### Ran Earlier in Session (Unchanged Packages Since Run)

| Command | Result | Notes |
|---|---|---|
| `pnpm qa:doctor` | **PASS** (`16/16` checks) | Verified QA Postgres `:54340`, `20/20` Drizzle migrations, `21/21` lane migrations, `70` company tables with `ENABLE + FORCE RLS` (`0` unprotected). |
| `pnpm --filter @indisoftpro/tax test` | **PASS** (`2/2` files, `18/18` tests) | Includes GSTIN checksums, intra/inter-state, inclusive tax, mixed slabs, round-off. |
| `pnpm --filter @indisoftpro/ai test` | **PASS** (`3/3` files, `72/72` tests) | Parser & evals (`0` edits to `@indisoftpro/ai` afterward). |
| `pnpm --filter @indisoftpro/kernel test` | **PASS** (`8/8` files, `55/55` tests) | Includes `500` property-based postings, `20` parallel numbering posts, golden dataset (`0` edits to `@indisoftpro/kernel` afterward). |
| `pnpm --filter @indisoftpro/app exec vitest run src/modules/transactions/__tests__/voucher-entry-studio.test.ts` | **PASS** (`20/20`) | Studio UI unit suite. |
| `pnpm --filter @indisoftpro/accounts build` | **PASS** (exit `0`) | Ran prior to final edits to `@indisoftpro/services/src/transactions/index.ts` and `@indisoftpro/app` print page. |
| `pnpm --filter @indisoftpro/services test` (`vitest run --no-file-parallelism`) | **42/46 files passed (`499/526` tests)** | Ran prior to final `transactions/index.ts` edit. **4 pre-existing failing/skipped files** (untouched): <br>1. `src/__tests__/gst-summary.test.ts` (`13` skipped — `beforeAll` line 166 expects `2` seeded tax rates, finds `9` official rates).<br>2. `src/__tests__/gst-tenancy.test.ts` (`1/2` failed — line 119 expects `"1"` `tax_rate` row for new tenant, finds `"10"`).<br>3. `src/__tests__/no-raw-errors.test.ts` (`6/7` — line 24 error copy drift).<br>4. `src/__tests__/ai-assistant.test.ts` (`10/22`, `12` failed — assertions expect legacy deterministic assistant skeletons). |

---

## 4. Production Evidence Screenshots (`docs/v7/evidence/`)

All screenshots were captured by [`apps/app/e2e/qa/v7-evidence.spec.ts`](file:///d:/indisoftpro/apps/app/e2e/qa/v7-evidence.spec.ts) against production `next start` (`:3300`) and visually inspected:

- `home-desktop-da04d4a8.png` (`1440×900`): Onboarding checklist (`40%`, `2 of 5 tasks complete`), high-contrast Trial badge (`14-day free trial Pro tier`), clean English UI.
- `studio-desktop-da04d4a8.png` (`1440×900`): Draft invoice `INV/26-27/0001`, `HE` monogram, `Apex Logistics Pvt Ltd`, `Industrial Pumps Model X` (`10 Nos` × `₹4,500.00`), `₹53,100.00` total, Setup rail with human labels (`Original for Recipient`, `Business customer (B2B)`).
- `studio-mobile-da04d4a8.png` (`390×844`): Responsive mobile Studio draft (`₹53,100.00`, zero horizontal overflow).
- `studio-posted-desktop-da04d4a8.png` (`1440×900`): `POSTED` invoice celebration modal (`Sales Invoice • INV/26-27/0001 • ₹53,100.00`) with WhatsApp, PDF, Thermal 80mm, Ledger actions.
- `print-a4-desktop-da04d4a8.png` (`1440×900`): Tax Invoice A4 (`INV/26-27/0001`, `Apex Logistics Pvt Ltd`, `Taxable ₹45,000.00`, `CGST ₹4,050.00`, `SGST ₹4,050.00`, `Grand Total ₹53,100.00`, scannable UPI QR decoded cleanly by `jsqr`, Authorised Signatory).
- `print-thermal-desktop-da04d4a8.png` (`1440×900`): 80mm Thermal receipt rendered from `/vouchers/[id]/print?format=thermal` with QR and identical totals.
- `stock-desktop-da04d4a8.png` (`1440×900`): `Stock matches books` (`90` qty @ `₹100.00` = `₹9,000.00`), negative stock policy selector `Warn me`.
- `reports-pnl-desktop-da04d4a8.png` (`1440×900`): `Did I make money?` (`This financial year`, `Income 45,000.00` from `Sales Account`, `Expenses 1,000.00` from `Cost of goods sold`, `Net profit 44,000.00`, no bogus ledgers or raw presets).
- `reports-tb-desktop-da04d4a8.png` (`1440×900`): `Account balances check` (`7` ledgers, balanced `Total 63,100.00` Dr == Cr across `Stock opening`, `COGS`, `Sales Account`, `Output CGST/SGST`, `Stock-in-hand`, `Apex Logistics Pvt Ltd`).

---

## 5. Known Open / Polish Items Found During Visual & Test Inspection

1. **Test Fixture / Pre-existing Suite Drift (`@indisoftpro/services`)**:
   - `gst-summary.test.ts` (13 skipped) and `gst-tenancy.test.ts` (1 failed) expect old 2-row `tax_rate` seeds instead of 9 seeded GST rates; `no-raw-errors.test.ts` test 1 expects older copy for `lines.0.accountId`; `ai-assistant.test.ts` (12 failed) asserts legacy deterministic assistant outputs. Kept untouched per plan rather than altering existing tests without review.
2. **Stock Opening Seeding in `setupQaCompany` (`apps/app/e2e/support/qa-company-setup.ts`)**:
   - `setupQaCompany` populates `stockItem.openingQuantity` directly in Drizzle without calling `postOpeningStock()`, so E2E tests verifying stock movement deductions (such as `v7-evidence.spec.ts`) must call `postOpeningStock()` explicitly unless `setupQaCompany` is updated.
3. **Minor Visual Clipping Inside Scrollable Wide Containers at `1440×900`**:
   - In `reports-tb-desktop-da04d4a8.png` (with the left sidebar expanded), the rightmost `Closing Cr` figures (`10,000.00` / `63,100.00`) extend to the right edge of the table's horizontal scroll container.
   - In `studio-desktop-da04d4a8.png` (at `100%` zoom with inspector open), the line-item right-hand amount cell clips (`₹45...`) until zoomed with `Fit` or collapsing sidebar/inspector.
4. **Auth Cookie Warning Log in QA Mode**:
   - Production test server logs `[Better Auth]: Cookie cache payload failed schema validation` warnings during QA session requests (non-fatal; E2E assertions and auth gates pass).

---

## 6. Morning Owner Checklists (`GATED` & `NEEDS-HUMAN-VERIFY`)

### A. Credential-Gated Integrations (`GATED`)
Supply in `.env` / secrets manager before enabling live integrations (never print or commit values):
1. **Cashfree Subscriptions**: `BILLING_PROVIDER=cashfree`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_WEBHOOK_SECRET`, `CASHFREE_ENV` — then verify against Cashfree Sandbox (`VERIFIED-SANDBOX`).
2. **Platform Tax Invoice Details**: `PLATFORM_SELLER_NAME`, `PLATFORM_SELLER_GSTIN`, `PLATFORM_SELLER_ADDRESS`, `PLATFORM_SELLER_STATE_CODE`.
3. **Resend Email Delivery**: `RESEND_API_KEY`, `REMINDER_FROM_EMAIL`.
4. **GST / E-Invoice / E-Way Bill / QStash / Google OAuth**: GSP/NIC credentials (`prod_enabled` stays `false` until wet-ink CA review), QStash signing keys if background webhooks run externally, Google OAuth `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.

### B. Human / Desktop Verification (`NEEDS-HUMAN-VERIFY`)
1. **Live TallyPrime Desktop Sync**: Follow [`docs/v7/TALLY-MANUAL-TEST.md`](file:///d:/indisoftpro/docs/v7/TALLY-MANUAL-TEST.md) against an isolated `ISP_SANDBOX_*` company on `127.0.0.1:9000`.
2. **Statutory CA / CMA Wet-Ink Sign-off**: Review [`docs/ca-signoff.md`](file:///d:/indisoftpro/docs/ca-signoff.md) before enabling any live GST portal filing flag (`prod_enabled = true`).
3. **Git Review**: Inspect `git log pre-v7-checkpoint..v7-rc1` before merging `feat/v7-launch-readiness` into your target branch.
