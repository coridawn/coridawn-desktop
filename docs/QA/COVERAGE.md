# COVERAGE — feature × test file × evidence

Written 31 Oct 2026 (QA hardening, START step 4). This is the matrix PHASE 8 is judged on: a
row counts only when the named browser test exists, is green, and leaves a screenshot or trace
under `docs/QA/evidence/<phase>/`. Statuses: `BROWSER` (signed-in real-browser run proven),
`UNIT` (service/kernel test only — not evidence of a working screen, per T1), `NOT RUN`,
`BLOCKED` (points at a `BLOCKED.md` id).

Rows below reflect browser proof completed in Phases 1–2 and Phase 3, plus existing unit
coverage. The V1 sprint's "11/11 green" gate did not cover signed-in screens in a browser.

## 3.1 Auth, accounts, sessions

| Feature                                                                                       | Browser test                                                                            | Existing automated equivalent   | Evidence                                                                                           | Status  |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------- | ------- |
| Sign-in renders, unauthenticated gates                                                        | `apps/accounts/src/__tests__/e2e/redirect-matrix.spec.ts`; `apps/app/e2e/smoke.spec.ts` | signed-out smoke                | `evidence/phase-1/`                                                                                | BROWSER |
| `?next` preserved; tampered next ignored                                                      | `apps/accounts/src/__tests__/e2e/redirect-matrix.spec.ts`                               | —                               | `evidence/phase-1/`                                                                                | BROWSER |
| Sign-out removes app access                                                                   | `apps/accounts/src/__tests__/e2e/redirect-matrix.spec.ts`                               | —                               | `evidence/phase-1/`                                                                                | BROWSER |
| Session revoke from another browser context                                                   | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | `auth.test.ts` (session tables) | `evidence/phase-3-1/revoked-session.png`                                                           | BROWSER |
| Deactivated membership immediately blocks company access                                      | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | `auth.test.ts`                  | `evidence/phase-3-1/inactive-membership.png`                                                       | BROWSER |
| Company switch updates server-side active company                                             | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | —                               | `evidence/phase-3-1/company-switch.png`                                                            | BROWSER |
| Another user’s company ID is rejected by switch/membership APIs                               | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | `tenancy.test.ts`               | `evidence/phase-3-1/cross-user-company-denied.png`                                                 | BROWSER |
| Foreign party URL returns 404 without party data                                              | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | —                               | `evidence/phase-3-1/cross-user-party-denied.png`                                                   | BROWSER |
| Foreign item URL returns 404 without item data                                                | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | —                               | `evidence/phase-3-1/cross-user-item-denied.png`                                                    | BROWSER |
| Foreign voucher URL returns 404 without entry data                                            | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | —                               | `evidence/phase-3-1/cross-user-voucher-denied.png`                                                 | BROWSER |
| Foreign AI chat and saved-report URLs return 404                                              | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | `ai-assistant.test.ts`          | `evidence/phase-3-1/cross-user-chat-denied.png`; `evidence/phase-3-1/cross-user-report-denied.png` | BROWSER |
| Foreign saved report cannot be shared; valid token is read-only and invalid token returns 404 | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | `ai-assistant.test.ts`          | `evidence/phase-3-1/public-shared-report.png`                                                      | BROWSER |
| Foreign party/item scoped service reads and updates deny access                               | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | —                               | `evidence/phase-3-1/cross-user-party-denied.png`; `evidence/phase-3-1/cross-user-item-denied.png`  | BROWSER |
| Foreign voucher URL and list omit entry data                                                  | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | —                               | `evidence/phase-3-1/cross-user-voucher-denied.png`                                                 | BROWSER |
| Foreign-session replay of party/item/voucher/chat actions and report sharing is denied        | `apps/app/e2e/qa/auth-session.spec.ts`                                                  | —                               | `evidence/phase-3-1/auth-session-test.txt`                                                         | BROWSER |
| Test-only session harness: owner dashboard and viewer write denial                            | `apps/app/e2e/qa/sign-in-harness.spec.ts`                                               | —                               | `evidence/phase-1/owner-dashboard.png`                                                             | BROWSER |

The four Phase 3.1 browser tests pass in `evidence/phase-3-1/auth-session-test.txt`. Party and
item service reads return owner data only in the owner's scope; foreign updates are rejected
without changing owner data. Foreign voucher listings omit the entry. Foreign AI chat and
saved-report store lookups return no record for the other user's scope; a foreign share attempt
returns no token, while an explicit valid token works as a read-only public capability. Direct
replays of owner party, item, voucher, and AI chat actions plus report sharing under another
user's session return no private data and leave owner records unchanged. Route inventory found
no direct JSON record-read endpoints for these entities; the app's record access is via server
actions.

## 3.2 Onboarding

| Feature                                                                                             | Browser test                                                | Existing automated equivalent | Evidence                                                                                       | Status  |
| --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------------------------------- | ------- |
| Start fresh → dashboard with real empty state                                                       | `apps/accounts/src/__tests__/e2e/onboarding.spec.ts`        | `onboarding-r3.test.ts`       | `evidence/phase-3-2/fresh-start-dashboard.png`; `evidence/phase-3-2/onboarding-test.txt`       | BROWSER |
| Tally XML upload, valid                                                                             | `apps/accounts/src/__tests__/e2e/onboarding-files.spec.ts`  | `onboarding-r3.test.ts`       | `evidence/phase-3-2/tally-xml-import.png`; `evidence/phase-3-2/onboarding-files-test.txt`      | BROWSER |
| CSV template upload                                                                                 | `apps/accounts/src/__tests__/e2e/onboarding-files.spec.ts`  | `onboarding-r3.test.ts`       | `evidence/phase-3-2/csv-import.png`; `evidence/phase-3-2/onboarding-files-test.txt`            | BROWSER |
| Proprietary folder/ZIP rejected                                                                     | `apps/accounts/src/__tests__/e2e/onboarding-files.spec.ts`  | `onboarding-r3.test.ts`       | `evidence/phase-3-2/unsupported-files.png`; `evidence/phase-3-2/onboarding-files-test.txt`     | BROWSER |
| Oversize import file rejected before upload                                                         | `apps/accounts/src/__tests__/e2e/onboarding-files.spec.ts`  | —                             | `evidence/phase-3-2/unsupported-files.png`; `evidence/phase-3-2/onboarding-files-test.txt`     | BROWSER |
| Unsupported file content rejected                                                                   | `apps/accounts/src/__tests__/e2e/onboarding-files.spec.ts`  | —                             | `evidence/phase-3-2/unsupported-files.png`; `evidence/phase-3-2/onboarding-files-test.txt`     | BROWSER |
| Logo upload: malicious SVG, invalid signature, 1x1 PNG, oversized PNG                               | `apps/accounts/src/__tests__/e2e/onboarding-logo.spec.ts`   | sanitisation tests            | `evidence/phase-3-2/logo-upload-validation.png`; `evidence/phase-3-2/onboarding-logo-test.txt` | BROWSER |
| GSTIN good / bad checksum / state mismatch / empty                                                  | `apps/accounts/src/__tests__/e2e/onboarding.spec.ts`        | `gstin.test.ts`               | `evidence/phase-3-2/gstin-validation.png`; `evidence/phase-3-2/onboarding-test.txt`            | BROWSER |
| Every business type, FY start, books-begin date                                                     | `apps/accounts/src/__tests__/e2e/onboarding.spec.ts`        | —                             | `evidence/phase-3-2/onboarding-test.txt`                                                       | BROWSER |
| Identicon regenerate                                                                                | `apps/accounts/src/__tests__/e2e/onboarding.spec.ts`        | identicon tests               | `evidence/phase-3-2/onboarding-test.txt`                                                       | BROWSER |
| Draft persistence on reload                                                                         | `apps/accounts/src/__tests__/e2e/onboarding.spec.ts`        | —                             | `evidence/phase-3-2/draft-reload.png`; `evidence/phase-3-2/onboarding-test.txt`                | BROWSER |
| Duplicate-submit safety                                                                             | `apps/accounts/src/__tests__/e2e/onboarding.spec.ts`        | —                             | `evidence/phase-3-2/onboarding-test.txt`                                                       | BROWSER |
| Plan/company limit billing destination                                                              | `apps/accounts/src/__tests__/e2e/redirect-matrix.spec.ts`   | —                             | `evidence/phase-1/`                                                                            | BROWSER |
| Get-started checklist from REAL state                                                               | `apps/accounts/src/__tests__/e2e/onboarding.spec.ts`        | `dashboard-summary.test.ts`   | `evidence/phase-3-2/fresh-start-dashboard.png`                                                 | BROWSER |
| No-company onboarding entry                                                                         | `apps/accounts/src/__tests__/e2e/redirect-matrix.spec.ts`   | —                             | `evidence/phase-1/`                                                                            | BROWSER |
| Tally bridge pairing, company selection, profile prefill, and XML staging (simulated + live client) | `apps/accounts/src/__tests__/e2e/onboarding-bridge.spec.ts` | —                             | `evidence/phase-3-2/bridge-pairing.png`; `evidence/phase-3-2/onboarding-bridge-test.txt`       | BROWSER |

## 3.3 Masters

| Feature                                                          | Browser test             | Status  |
| ---------------------------------------------------------------- | ------------------------ | ------- |
| 28 Tally groups + 12 system accounts present                     | `e2e/qa/masters.spec.ts` | BROWSER |
| Create/edit/delete account; referenced delete blocked; audit log | `e2e/qa/masters.spec.ts` | BROWSER |
| Same-group ledger merge preserves opening and posted balances    | `e2e/qa/masters.spec.ts` | BROWSER |
| Opening balances never auto-plugged; difference banner; suspense | `e2e/qa/masters.spec.ts` | BROWSER |
| Voucher types, compound unit, initial numbering rows and FY seed | `e2e/qa/masters.spec.ts` | BROWSER |
| Numbering series continue safely and restart per financial year  | `e2e/qa/masters.spec.ts` | BROWSER |
| Create/list fiscal years; overlapping periods rejected           | `e2e/qa/masters.spec.ts` | BROWSER |
| Close/reopen financial year; closed year blocks posting          | `e2e/qa/masters.spec.ts` | BROWSER |
| Period lock blocks draft edits and posting                       | `e2e/qa/masters.spec.ts` | BROWSER |

The Phase 3.3 browser test proves the fresh-company seed has 28 predefined groups, the two
Tally predefined ledgers (Cash and Profit & Loss A/c), and 12 system accounts, then creates,
edits and deletes an unused account. It also checks eight voucher types and numbering rows,
eight units including the `Dozen` compound unit, one fiscal year, and no initial period lock.
A kernel-created draft entry references a second account;
deletion is denied, the account and entry line remain, and the four successful account writes
have audit rows. Additional browser tests prove a locked-date edit cannot post the stale
previously saved draft, and per-year numbering continues existing legacy history before
restarting for the next year. A same-group custom-ledger merge sums exact opening balances,
moves posted voucher lines, updates the balance projection, preserves trial-balance totals,
and creates an audit row. Evidence is in
`evidence/phase-3-3/account-merge-preserves-balances.png` and `evidence/phase-3-3/masters-test.txt`,
`evidence/phase-3-3/period-lock-edit-blocked.png`, and
`evidence/phase-3-3/numbering-by-fiscal-year.png`. Financial-year settings create a
non-overlapping year and reject overlapping date ranges. The close/reopen browser flow
audits both status changes, blocks posting while closed without consuming a number, and
allows posting after reopening. Closing is a posting lock only; no closing entries or
balance carry-forward are generated. Opening balances can be edited without creating a
voucher; their debit/credit totals and difference are visible immediately. Only an explicit
owner confirmation creates or updates the `Opening Balance Suspense` ledger, with a matching
audit row and exact opposite-side opening balance. Browser assertions verify the imbalance
remains untouched before confirmation, the resulting totals balance, and no voucher is
created. The import balance rebuild now uses the same balance-affecting voucher filters as
normal posting. Evidence includes
`evidence/phase-3-3/fiscal-year-close-reopen.png`,
`evidence/phase-3-3/opening-balance-difference.png`, and
`evidence/phase-3-3/opening-balance-suspense.png`; see
`evidence/phase-3-3/opening-balance-test.txt`.

## 3.4 Parties

| Feature                                                            | Browser test                                                                       | Status         |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | -------------- |
| Create/edit with GSTIN; invalid warning                            | `e2e/qa/parties.spec.ts`                                                           | BROWSER        |
| GSTIN override with reason                                         | `e2e/qa/parties.spec.ts`                                                           | UNRESOLVED     |
| Search parties by name, GSTIN, or phone                            | `e2e/qa/parties.spec.ts`                                                           | BROWSER        |
| State, credit limit, terms                                         | `e2e/qa/parties.spec.ts`                                                           | BROWSER        |
| Duplicate-party merge preserves balances, bills, drafts, and audit | `e2e/qa/parties.spec.ts`                                                           | BROWSER        |
| Party statement link and posted entry visibility                   | `e2e/qa/parties.spec.ts`                                                           | BROWSER        |
| Ageing buckets, including imported opening bills                   | `packages/services/src/__tests__/reports-consistency.test.ts`                      | UNIT           |
| Reminder DRAFT never auto-sent                                     | `e2e/qa/parties.spec.ts`                                                           | BROWSER        |
| CSV/Excel import preview, valid-row import, and bad-row report     | `e2e/qa/parties.spec.ts`; `packages/services/src/__tests__/parties-import.test.ts` | BROWSER + UNIT |
| Settle an imported opening bill through Money In                   | `e2e/qa/parties.spec.ts`                                                           | BROWSER        |

Phase 3.4 is in progress. The browser test verifies search by GSTIN and phone, valid
GSTIN and contact/credit-term edits, an invalid-GSTIN warning without changing the saved
record, and persistence of a reminder draft without creating a voucher. Browser tests also
open a party's ledger statement and verify a posted entry. Service tests cover debtor/creditor
ageing and bill-wise detail, including imported opening bills. A Money In browser test selects
an imported opening bill, posts its settlement, and verifies it no longer appears as open. The
party importer previews CSV and .xlsx uploads (maximum 650 KB), rejects invalid/duplicate rows
with source-line
feedback, imports only valid parties after confirmation, and does not create opening balances
or vouchers. Its browser test verifies the preview is read-only, one valid row is imported,
invalid rows are reported, and the create is audited. GSTIN override with a recorded reason
remains unresolved under CAS-001 in `docs/ca-signoff.md`; no override is silently accepted.

## 3.5 Items and stock

| Feature                                                                                       | Browser test                                              | Status  |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------- |
| Item with HSN/SAC, unit, and dated opening stock                                              | `e2e/qa/items.spec.ts`                                    | BROWSER |
| Tax-rate selection                                                                            | `docs/ca-signoff.md` UR-004                               | BLOCKED |
| Godowns, item groups, and overview split by godown                                            | `e2e/qa/items.spec.ts`                                    | BROWSER |
| Low-stock warning, negative-stock block, count, and transfer                                  | `e2e/qa/items.spec.ts`                                    | BROWSER |
| Weighted average after opening, purchase, sale, and godown transfer; inventory reconciliation | `packages/services/src/__tests__/stock-valuation.test.ts` | UNIT    |
| Weighted-average valuation after sale/purchase return and physical stock count                | `packages/services/src/__tests__/stock-valuation.test.ts` | UNIT    |
| Stock report value equals inventory ledger balance                                            | `e2e/qa/items.spec.ts`                                    | BROWSER |
| COGS posted for goods; service line creates no stock movement                                 | `e2e/qa/items.spec.ts`                                    | BROWSER |

Phase 3.5 browser coverage verifies item-master metadata and audited master creation,
opening stock at its selected date, below-reorder reporting, negative-stock policy persistence
and enforcement, count adjustment, godown transfer, exact per-godown weighted-average values,
inventory-ledger reconciliation, and a posted sale where COGS applies only to stocked goods.
The stock valuation service unit suite now passes against the explicitly verified isolated QA
database; it covers opening stock, purchase, sale, purchase and sale returns, godown transfer,
physical stock count, and inventory-ledger reconciliation.
Tax-rate selection remains blocked by UR-004: do not default or store GST rates until the required
official sources are verified.

## 3.6 Transactions (9 browser scenarios + edges)

| Feature                                                                                                      | Browser test                                          | Status                      |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- | --------------------------- |
| Add sale: cash, credit, partial, advance, on-account, discount, round-off                                    | `e2e/qa/tx-sale.spec.ts`                              | UNIT                        |
| Credit sale: invoice required, balanced posting, over-allocation rejected, partial and final bill settlement | `e2e/qa/transactions.spec.ts`                         | BROWSER                     |
| Supplier purchase: bill reference required, payable posting, partial Money Out settlement                    | `e2e/qa/transactions.spec.ts`                         | BROWSER                     |
| GST same-state / other-state / inclusive / cess / zero-rated / exempt / B2B vs B2C                           | `e2e/qa/tx-sale.spec.ts`                              | UNIT                        |
| Sale with stock and service lines: COGS only for goods                                                       | `e2e/qa/items.spec.ts`                                | BROWSER                     |
| Add purchase incl. RCM flag and ITC                                                                          | `e2e/qa/tx-purchase.spec.ts`                          | UNIT                        |
| Money in / money out: invoice-wise settlement, over-allocation rejected, advance                             | `e2e/qa/tx-money.spec.ts`                             | UNIT                        |
| Money In advance and Money Out on-account allocation types                                                   | `e2e/qa/transactions.spec.ts`                         | BROWSER                     |
| Adjustment unbalanced guard and balanced post; transfer same-account rejection                               | `e2e/qa/transactions.spec.ts`                         | BROWSER                     |
| Sale and purchase returns: balanced party/value reversals                                                    | `e2e/qa/transactions.spec.ts`                         | BROWSER                     |
| Draft → edit → post; cancel by reversal (number unchanged, linked); amend; duplicate                         | `e2e/qa/tx-lifecycle.spec.ts`                         | UNIT                        |
| Saved credit-sale draft edit and post in place without a duplicate voucher                                   | `e2e/qa/transactions.spec.ts`                         | BROWSER                     |
| Posted sale cancellation: reverse lines, retain original number, link reversal                               | `e2e/qa/transactions.spec.ts`                         | BROWSER                     |
| Posted sale amendment: reverse original and post linked replacement in place                                 | `e2e/qa/transactions.spec.ts`                         | BROWSER                     |
| Posted voucher print action and print stylesheet hide screen controls                                        | `e2e/qa/transactions.spec.ts`                         | BROWSER                     |
| Period-locked voucher edit and post rejection                                                                | `e2e/qa/masters.spec.ts`                              | BROWSER                     |
| Permission matrix by role                                                                                    | `e2e/qa/role-matrix.spec.ts`                          | NOT RUN                     |
| Concurrent gapless posting: 20 vouchers across three companies                                               | `packages/kernel/src/__tests__/voucher-entry.test.ts` | UNIT (not browser contexts) |
| Unsaved-changes guard; keyboard-only Add sale; paste 100 Excel lines                                         | `e2e/qa/tx-grid.spec.ts`                              | NOT RUN                     |

## 3.7 Reports

| Feature                                                                                | Browser test                        | Status  |
| -------------------------------------------------------------------------------------- | ----------------------------------- | ------- |
| Trial balance balances after sale; P&L reports matching income                         | `e2e/qa/reports.spec.ts`            | BROWSER |
| Balance-sheet assets equal liabilities plus capital; day-book debits equal credits     | `e2e/qa/reports.spec.ts`            | BROWSER |
| Ledger account drill-down                                                              | `e2e/qa/reports.spec.ts`            | BROWSER |
| Ledger print preserves balance and hides Export                                        | `e2e/qa/reports.spec.ts`            | BROWSER |
| Ledger CSV preserves account, voucher and exact amount                                 | `e2e/qa/reports.spec.ts`            | BROWSER |
| Receivables and bill-wise open amount match posted sale                                | `e2e/qa/reports.spec.ts`            | BROWSER |
| Receivables print preserves open bill and hides Export                                 | `e2e/qa/reports.spec.ts`            | BROWSER |
| Receivables CSV preserves exact total outstanding                                      | `e2e/qa/reports.spec.ts`            | BROWSER |
| Cash and bank book shows receipt movement                                              | `e2e/qa/reports.spec.ts`            | BROWSER |
| Cash and bank book print preserves receipt and hides Export                            | `e2e/qa/reports.spec.ts`            | BROWSER |
| Cash and bank book CSV preserves receipt party and amount                              | `e2e/qa/reports.spec.ts`            | BROWSER |
| Payables bill-wise open amount matches posted supplier purchase                        | `e2e/qa/reports.spec.ts`            | BROWSER |
| Payables ageing and control-account reconciliation                                     | `e2e/qa/reports-money.spec.ts`      | UNIT    |
| Sales register shows posted invoice; CSV export preserves invoice and exact amount     | `e2e/qa/reports.spec.ts`            | BROWSER |
| Sales register print action invokes browser print and hides Export in print media      | `e2e/qa/reports.spec.ts`            | BROWSER |
| Purchase register shows posted supplier bill and exact amount                          | `e2e/qa/reports.spec.ts`            | BROWSER |
| Purchase register print action preserves the report and hides Export in print media    | `e2e/qa/reports.spec.ts`            | BROWSER |
| Payables print preserves open bill and hides Export                                    | `e2e/qa/reports.spec.ts`            | BROWSER |
| Payables CSV preserves exact total payable                                             | `e2e/qa/reports.spec.ts`            | BROWSER |
| Trial balance print preserves totals and hides Export in print media                   | `e2e/qa/reports.spec.ts`            | BROWSER |
| Trial balance CSV preserves the customer balance and exact amount                      | `e2e/qa/reports.spec.ts`            | BROWSER |
| Balance-sheet print preserves totals and hides Export in print media                   | `e2e/qa/reports.spec.ts`            | BROWSER |
| Balance-sheet CSV preserves both exact balance totals                                  | `e2e/qa/reports.spec.ts`            | BROWSER |
| P&L print preserves totals and hides Export in print media                             | `e2e/qa/reports.spec.ts`            | BROWSER |
| P&L CSV preserves the report title and exact income total                              | `e2e/qa/reports.spec.ts`            | BROWSER |
| Day-book print preserves balanced totals and hides Export in print media               | `e2e/qa/reports.spec.ts`            | BROWSER |
| Day-book CSV preserves its title and exact debit/credit totals                         | `e2e/qa/reports.spec.ts`            | BROWSER |
| Stock summary shows on-hand quantity and value for posted stock movement               | `e2e/qa/items.spec.ts`              | BROWSER |
| Stock summary print preserves value and hides Export; CSV retains exact quantity/value | `e2e/qa/items.spec.ts`              | BROWSER |
| GST reports                                                                            | `e2e/qa/reports-registers.spec.ts`  | UNIT    |
| This-month/FY/custom-empty periods; compare toggle persists in URL                     | `e2e/qa/reports.spec.ts`            | BROWSER |
| Account selection and accounting-view filters on the ledger report                     | `e2e/qa/reports.spec.ts`            | BROWSER |
| Current financial-quarter selection and comparison range                               | `e2e/qa/reports.spec.ts`            | BROWSER |
| Sales register CSV row fields parsed and match party, reference, exact amount          | `e2e/qa/reports.spec.ts`            | BROWSER |
| Purchase register CSV row fields parsed and match supplier, reference, exact amount    | `e2e/qa/reports.spec.ts`            | BROWSER |
| 500-row cap message                                                                    | `e2e/qa/reports.spec.ts`            | BROWSER |
| TB sums to zero; A = L + C + P; P&L profit = BS profit                                 | `e2e/qa/reports-crosscheck.spec.ts` | UNIT    |
| Receivables = Σ customer balances = control account (and payables)                     | `e2e/qa/reports-crosscheck.spec.ts` | UNIT    |
| Day book total = Σ posted entries; dashboard KPIs = report totals to the paisa         | `e2e/qa/reports-crosscheck.spec.ts` | UNIT    |

## 3.8 GST, e-invoice, e-way bill

| Feature                                                                                                              | Browser test                  | Status                                  |
| -------------------------------------------------------------------------------------------------------------------- | ----------------------------- | --------------------------------------- |
| Official sources fetched and cited (rates, INV-1 schema, AATO threshold, e-way rules, 16-char numbering, HSN digits) | `docs/ca-signoff.md`          | BLOCKED BLK-010 until fetched           |
| Unverified GST placeholders disclosed and not selected by default                                                    | `e2e/qa/gst-rates.spec.ts`    | BROWSER                                 |
| Owner-added rate presets and accountant-review messaging                                                             | `e2e/qa/gst-rates.spec.ts`    | BROWSER                                 |
| 6+ golden invoices with exact decimals                                                                               | `e2e/qa/gst-golden.spec.ts`   | UNIT                                    |
| GSTIN vectors                                                                                                        | `e2e/qa/gst-golden.spec.ts`   | UNIT                                    |
| E-invoice JSON validates against the official schema (JSON-schema validator)                                         | `e2e/qa/e-invoice.spec.ts`    | BLOCKED BLK-001 (live) / schema pending |
| Missing seller GSTIN → plain-English error; no e-invoice record created                                              | `e2e/qa/gst-einvoice.spec.ts` | BROWSER                                 |
| E-way bill part A/B + vehicle-number validation                                                                      | `e2e/qa/e-way.spec.ts`        | UNIT                                    |
| GST summary equals ledger tax balances                                                                               | `e2e/qa/gst-summary.spec.ts`  | UNIT                                    |
| GSTR-1-style export (B2B, B2C, HSN summary, CDN) totals match                                                        | `e2e/qa/gst-export.spec.ts`   | NOT RUN                                 |
| Mock generate → cancel; MOCK badge on voucher detail and e-invoice queue                                             | `e2e/qa/gst-einvoice.spec.ts` | BROWSER                                 |
| Saved failed invoice → retry to generated mock record; clear error and retain MOCK QR disclosure                     | `e2e/qa/gst-einvoice.spec.ts` | BROWSER                                 |
| Actual provider failure path, retry, and badge on every IRN/QR surface                                               | `e2e/qa/e-invoice.spec.ts`    | NOT RUN                                 |
| NIC provider real HTTP client behind the interface, fixture/stub tested                                              | unit + stub server            | BLOCKED BLK-001 for live                |

## 3.9 AI assistant

| Feature                                                                           | Browser test                                        | Status         |
| --------------------------------------------------------------------------------- | --------------------------------------------------- | -------------- |
| Shell panel answers a book question and opens its saved conversation              | `apps/app/e2e/qa/ai-panel.spec.ts`                  | BROWSER        |
| 25 golden questions with exact figures + a drill-down link                        | `e2e/qa/ai-golden.spec.ts`                          | UNIT (partial) |
| Digit guard: invented number replaced by template                                 | unit, adversarial provider                          | NOT RUN        |
| Unanswerable / out-of-scope refused politely                                      | `ai-assistant.test.ts`                              | UNIT           |
| Prompt injection via party/narration/item names changes nothing, leaks nothing    | `e2e/qa/ai-injection.spec.ts`                       | NOT RUN        |
| AI creates DRAFTS only (no posted rows)                                           | `e2e/qa/ai-draft-only.spec.ts`                      | UNIT           |
| Scope selector respects membership                                                | `ai-tenancy.test.ts`                                | UNIT           |
| Saved reports render and print                                                    | `e2e/qa/ai-reports.spec.ts`                         | NOT RUN        |
| Share links expire, revocable, leak nothing                                       | `e2e/qa/ai-share.spec.ts`                           | NOT RUN        |
| Chat history persists per user per company                                        | `e2e/qa/ai-chat.spec.ts`                            | UNIT           |
| Per-company daily hosted cap enforced (count, concurrency, reset at Asia/Kolkata) | `packages/services/src/__tests__/ai-config.test.ts` | UNIT (4/4)     |
| Owner consent can be enabled/revoked; non-owner cannot change it                  | `apps/app/e2e/qa/ai-consent.spec.ts`                | BROWSER        |
| Streaming / timeout / error states designed                                       | `e2e/qa/ai-states.spec.ts`                          | NOT RUN        |

## 3.10 Automation

| Feature                                                                                                                 | Browser test               | Status                 |
| ----------------------------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------- |
| `POST /api/jobs/run` without/wrong bearer secret returns 401                                                            | `e2e/qa/jobs.spec.ts`      | BROWSER                |
| Authorized job execution and replay safety                                                                              | `e2e/qa/jobs.spec.ts`      | BROWSER (2/2)          |
| Local jobs-runner script                                                                                                | script run                 | UNIT                   |
| QStash signature path with a test key                                                                                   | unit                       | BLOCKED BLK-003 (live) |
| Recurring entries: daily/weekly/monthly/custom, end date, holiday skip, draft vs auto-post, 31st, leap day, FY rollover | `e2e/qa/recurring.spec.ts` | UNIT                   |
| Dead-letter and retry UI                                                                                                | `e2e/qa/jobs.spec.ts`      | BROWSER (1/1)          |
| Reminder wording approval once; nothing sent without approval; "not configured"                                         | `automation-jobs.test.ts`  | UNIT                   |
| Resend HTTP transport stub; WhatsApp share link without delivery                                                        | automation service tests   | UNIT (3/3)             |
| Notification centre unread counts; Activity filters; checklist from real state                                          | `e2e/qa/notices.spec.ts`   | BROWSER (1/1)          |

## 3.11 Banking

| Feature                                                                                            | Browser test                   | Status  |
| -------------------------------------------------------------------------------------------------- | ------------------------------ | ------- |
| Common bank headers, semicolon separator, DMY date, split Dr/Cr, bad row and duplicate row preview | `e2e/qa/bank-import.spec.ts`   | BROWSER |
| Mapping saved; bad rows reported; duplicate re-import ignored (row hash)                           | `e2e/qa/bank-import.spec.ts`   | BROWSER |
| Match suggestion in the UI; confirmation creates a balanced DRAFT only                             | `e2e/qa/bank-import.spec.ts`   | BROWSER |
| Category rule learned on one line and suggested for the next similar line                          | `e2e/qa/bank-category.spec.ts` | BROWSER |
| Reconciliation difference and unmatched lines visible in the signed-in screen                      | `e2e/qa/bank-category.spec.ts` | BROWSER |
| Reversal releases the statement row and preserves the match as reversed history                    | `e2e/qa/bank-import.spec.ts`   | BROWSER |

## 3.12 Tally import

| Feature                                                                         | Browser test                    | Status                    |
| ------------------------------------------------------------------------------- | ------------------------------- | ------------------------- |
| Synthetic XML masters+vouchers incl. debit-negative convention                  | `e2e/qa/tally-import.spec.ts`   | BROWSER                   |
| Re-run idempotent; quarantine reasons visible                                   | `e2e/qa/tally-import.spec.ts`   | BROWSER                   |
| Tie-out page matches kernel balances; commit owner-only; partial-failure resume | `e2e/qa/tally-import.spec.ts`   | BROWSER                   |
| Real dump replay (`D:\tally-dump\v3`)                                           | `migration-dump-replay.test.ts` | UNIT (1/1; latest replay) |

## 3.13 Settings, team, roles

| Feature                                                        | Browser test                 | Status              |
| -------------------------------------------------------------- | ---------------------------- | ------------------- |
| Company details, branding, numbering preview, tax              | `e2e/qa/settings.spec.ts`    | BLOCKED: UI gap     |
| Team invite/accept/role change/remove                          | `e2e/qa/team.spec.ts`        | BLOCKED: UI/API gap |
| Danger zone: delete-demo two-step                              | `e2e/qa/settings.spec.ts`    | BLOCKED: UI gap     |
| Simple vs advanced mode; notification prefs                    | `e2e/qa/settings.spec.ts`    | BLOCKED: UI gap     |
| Role matrix for every mutation (owner/accountant/staff/viewer) | `e2e/qa/role-matrix.spec.ts` | NOT RUN             |

The General page exposes read-only company identifiers; Branding, Numbering, Tax, Members,
Roles, and Danger Zone still render the generic later-phase empty state. The membership API is
read-only. There are no settings/team mutation surfaces for the planned browser tests to exercise.

## 3.14 Exports and print

| Feature                                                                                 | Browser test                                                                | Status                                    |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ----------------------------------------- |
| CSV exports and totals for exercised reports/item list; XLSX workbook generator         | `e2e/qa/reports.spec.ts`, `items.spec.ts`, `packages/ui/.../export.test.ts` | BROWSER + UNIT (PARTIAL)                  |
| Print stylesheet: posted voucher and report views (letterhead, page breaks, no sidebar) | `e2e/qa/reports.spec.ts`, `transactions.spec.ts`                            | BROWSER (PARTIAL: statements not covered) |
| Real PDF with IRN QR + amount in words (Indian format), verified by text extractor      | `e2e/qa/pdf.spec.ts`                                                        | NOT RUN (BUG-006)                         |
| Indian digit grouping, ₹ symbol, dd/mm/yyyy everywhere                                  | crawl + `e2e/qa/formatting.spec.ts`                                         | UNIT                                      |

## Phase 4 (non-functional)

| Area                                                                           | Test                                                                                                                  | Status                                                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authorisation guard on every server action/route (generated list)              | `scripts/qa-route-inventory.mjs`, `evidence/phase-4-5/authorization-inventory.md`                                     | PARTIAL (126 handlers inventoried; discovery only, semantic authorization review NOT RUN)                                                                                                                                                                                                                           |
| IDOR on every `[id]` app page and import-run endpoint                          | `e2e/qa/auth-session.spec.ts`, `tally-import.spec.ts`                                                                 | BROWSER (PARTIAL: Tally bridge company list/selection)                                                                                                                                                                                                                                                              |
| Party and stock-item stored XSS; SQL-like search payloads                      | `e2e/qa/security-injection.spec.ts`                                                                                   | BROWSER (PARTIAL: other fields/print/AI open)                                                                                                                                                                                                                                                                       |
| Report CSV formula-injection party name is exported as text                    | `e2e/qa/reports.spec.ts`                                                                                              | BROWSER                                                                                                                                                                                                                                                                                                             |
| CSP/frame/content/referrer/permissions headers on both apps                    | `e2e/qa/security-headers.spec.ts`                                                                                     | BROWSER (local + Vercel)                                                                                                                                                                                                                                                                                            |
| Tampered external sign-in `next` is ignored                                    | `redirect-matrix.spec.ts`                                                                                             | BROWSER                                                                                                                                                                                                                                                                                                             |
| Secure cookies and rate limits; CSRF/origin guard on all mutating routes       | Not yet fully covered                                                                                                 | PARTIAL (hostile-Origin browser checks cover cookie-authenticated mutations and replayed App server actions; Better Auth production cookie config verified Secure + __Secure-; QA uses non-Secure HTTP cookie; secure-cookie browser deployment check, additional rate limits, and complete CSRF inventory NOT RUN) |
| Production dependency audit: high/critical vulnerabilities                     | `pnpm audit --prod`                                                                                                   | 0 high/critical; 1 moderate open                                                                                                                                                                                                                                                                                    |
| Redacted secret scan: Git history and source/config                            | `gitleaks`                                                                                                            | PASS (0 findings)                                                                                                                                                                                                                                                                                                   |
| RLS meta-test: all company tables ⇒ FORCE RLS + policy; app role cannot bypass | `packages/db/src/__tests__/rls-meta.test.ts`                                                                          | UNIT                                                                                                                                                                                                                                                                                                                |
| Tenant context does not leak across mixed-company concurrency                  | `packages/db/src/__tests__/tenancy.test.ts`                                                                           | UNIT                                                                                                                                                                                                                                                                                                                |
| 500 random valid entries ⇒ balanced lines, projections, and numbering          | `voucher-entry.test.ts`                                                                                               | UNIT                                                                                                                                                                                                                                                                                                                |
| Tally bridge upload response loss/replay preserves staging and progress        | `apps/accounts/src/__tests__/e2e/onboarding-bridge.spec.ts`, `packages/kernel/src/__tests__/migration-import.test.ts` | BROWSER + UNIT                                                                                                                                                                                                                                                                                                      |
| 20 parallel posts × 3 companies; duplicate post retry; network-drop replay     | `packages/kernel/src/__tests__/voucher-entry.test.ts`, `apps/app/e2e/qa/transactions.spec.ts`                         | UNIT + BROWSER (verified post response loss and exact action replay)                                                                                                                                                                                                                                                |
| Period-lock recheck when posting a previously saved draft                      | `packages/kernel/src/__tests__/voucher-entry.test.ts`                                                                 | UNIT (PASS; concurrent lock mutation race NOT RUN)                                                                                                                                                                                                                                                                  |
| History protects account and stock-item deletion                               | `masters.spec.ts`, `items.spec.ts`                                                                                    | BROWSER (verified)                                                                                                                                                                                                                                                                                                  |
| Backup/restore drill + timings                                                 | `docs/QA/BACKUP-RESTORE.md`                                                                                           | NOT RUN                                                                                                                                                                                                                                                                                                             |
| Perf budget at 25k entries / 2k parties                                        | `docs/QA/PERF.md`                                                                                                     | NOT RUN                                                                                                                                                                                                                                                                                                             |
| Axe route crawl; keyboard-only flows; all states; 3 viewports                  | `e2e/qa/crawl-signed-in.spec.ts`                                                                                      | BROWSER (PARTIAL: 108 route/viewport checks at 1440/768/390; axe issues remain; keyboard/state checks NOT RUN)                                                                                                                                                                                                      |
| App/accounts non-cacheable health endpoints                                    | `e2e/qa/ops-health.spec.ts`                                                                                           | BROWSER                                                                                                                                                                                                                                                                                                             |
| Structured logs, error boundary Copy details, RUNBOOK                          | `docs/RUNBOOK.md`                                                                                                     | PARTIAL (logging/error details and production ops unverified)                                                                                                                                                                                                                                                       |

## Phase 5 (UI)

| Deliverable                                  | Status                                              |
| -------------------------------------------- | --------------------------------------------------- |
| `docs/ui/PATTERNS.md`, `docs/ui/COPY.md`     | CLOSED (BUG-008 resolved, full pattern contract)    |
| `pnpm ui:shots` BEFORE/AFTER at 1440 and 390 | CLOSED (captured in `docs/ui/before` & `after`)     |
| `pnpm ui:lint`                               | CLOSED (0 violations across M1–M5)                  |
| `docs/ui/REPORT.md` fidelity table           | CLOSED (UX-01..UX-15 fidelity & anti-slop complete) |
