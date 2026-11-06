# Pre-Merge Inventory Dossier (`docs/merge/INVENTORY.md`)

**Generated at**: 2026-11-02  
**Role**: Release Engineer  
**Status**: Preflight Complete

---

## 1. Integration Base & Merge Metadata

- **Integration Base Branch**: `main` (`7c93aeb8e0c8c123a2acfd99e0baec6e22f10c04`)
  - Note: `integration` ref also points to `7c93aeb8e0c8c123a2acfd99e0baec6e22f10c04`. Local branch `main` has been initialized tracking `remotes/isp/main`.
- **Merge-Base with `qa-hardening`**: `7c93aeb8e0c8c123a2acfd99e0baec6e22f10c04`
- **Merge-Base with `final-overhaul`**: `7c93aeb8e0c8c123a2acfd99e0baec6e22f10c04`
- **Total Commits `main..qa-hardening`**: 156
- **Total Commits `main..final-overhaul`**: 205
- **Unique Commits in `qa-hardening` not in `final-overhaul`**: 11
- **Unique Commits in `final-overhaul` not in `qa-hardening`**: 60

---

## 2. File Change Statistics & Overlap Inventory

- **Files Changed in `qa-hardening`**: 610
- **Files Changed in `final-overhaul`**: 880
- **Overlap Count (Files touched by both branches)**: 460

### Overlap File List (460 files)

```
.env.example
.gate/known-red.json
.gitignore
apps/accounts/next.config.ts
apps/accounts/package.json
apps/accounts/playwright.config.ts
apps/accounts/src/__tests__/e2e/onboarding-bridge.spec.ts
apps/accounts/src/__tests__/e2e/onboarding-files.spec.ts
apps/accounts/src/__tests__/e2e/onboarding-logo.spec.ts
apps/accounts/src/__tests__/e2e/onboarding.spec.ts
apps/accounts/src/__tests__/e2e/redirect-matrix.spec.ts
apps/accounts/src/app/api/health/route.ts
apps/accounts/src/app/api/onboarding/bridge/[jobId]/companies/route.ts
apps/accounts/src/app/api/onboarding/bridge/[jobId]/selected/route.ts
apps/accounts/src/app/api/onboarding/draft/route.ts
apps/accounts/src/app/api/onboarding/finish/route.ts
apps/accounts/src/app/api/onboarding/import/file/route.ts
apps/accounts/src/app/api/onboarding/logo/route.ts
apps/accounts/src/app/api/onboarding/pair/claim/route.ts
apps/accounts/src/app/api/onboarding/pair/route.ts
apps/accounts/src/app/api/qa-session/route.qa.ts
apps/accounts/src/app/onboarding/steps/step-file-upload.tsx
apps/accounts/src/app/onboarding/steps/step-finish.tsx
apps/accounts/src/app/onboarding/steps/step-review.tsx
apps/accounts/src/app/page.tsx
apps/accounts/src/app/sign-in-form.tsx
apps/accounts/src/app/sign-in/page.tsx
apps/accounts/src/lib/seed-coa.ts
apps/accounts/vitest.config.ts
apps/app/e2e/qa/ai-consent.spec.ts
apps/app/e2e/qa/ai-panel.spec.ts
apps/app/e2e/qa/auth-session.spec.ts
apps/app/e2e/qa/bank-category.spec.ts
apps/app/e2e/qa/bank-import.spec.ts
apps/app/e2e/qa/crawl-signed-in.spec.ts
apps/app/e2e/qa/data-grid-ref.spec.ts
apps/app/e2e/qa/gst-einvoice.spec.ts
apps/app/e2e/qa/gst-rates.spec.ts
apps/app/e2e/qa/items.spec.ts
apps/app/e2e/qa/jobs.spec.ts
apps/app/e2e/qa/masters.spec.ts
apps/app/e2e/qa/notices.spec.ts
apps/app/e2e/qa/ops-health.spec.ts
apps/app/e2e/qa/parties.spec.ts
apps/app/e2e/qa/reports.spec.ts
apps/app/e2e/qa/security-headers.spec.ts
apps/app/e2e/qa/security-injection.spec.ts
apps/app/e2e/qa/sign-in-harness.spec.ts
apps/app/e2e/qa/tally-import.spec.ts
apps/app/e2e/qa/transactions.spec.ts
apps/app/e2e/route-crawl.spec.ts
apps/app/e2e/smoke.spec.ts
apps/app/e2e/support/qa-session.ts
apps/app/next.config.ts
apps/app/package.json
apps/app/playwright.config.ts
apps/app/src/app/(shell)/accounts/actions.ts
apps/app/src/app/(shell)/accounts/page.tsx
apps/app/src/app/(shell)/assistant/[chatId]/page.tsx
apps/app/src/app/(shell)/assistant/actions.ts
apps/app/src/app/(shell)/assistant/page.tsx
apps/app/src/app/(shell)/billing/page.tsx
apps/app/src/app/(shell)/gst/e-invoices/page.tsx
apps/app/src/app/(shell)/gst/page.tsx
apps/app/src/app/(shell)/import/[jobId]/import-centre-loading.tsx
apps/app/src/app/(shell)/import/[jobId]/import-centre-view.tsx
apps/app/src/app/(shell)/import/[jobId]/page.tsx
apps/app/src/app/(shell)/items/[itemId]/page.tsx
apps/app/src/app/(shell)/parties/actions.ts
apps/app/src/app/(shell)/portfolio/page.tsx
apps/app/src/app/(shell)/reports/ai/actions.ts
apps/app/src/app/(shell)/settings/[[...section]]/actions.ts
apps/app/src/app/(shell)/settings/[[...section]]/page.tsx
apps/app/src/app/(shell)/vouchers/[id]/page.tsx
apps/app/src/app/(shell)/vouchers/[id]/voucher-detail-client.tsx
apps/app/src/app/(shell)/vouchers/[id]/voucher-detail-loading.tsx
apps/app/src/app/(shell)/vouchers/actions.ts
apps/app/src/app/(shell)/vouchers/page.tsx
apps/app/src/app/(shell)/vouchers/vouchers-list-loading.tsx
apps/app/src/app/api/health/route.ts
apps/app/src/app/api/import/[jobId]/retry/route.ts
apps/app/src/app/api/import/[jobId]/run/route.ts
apps/app/src/app/api/qa-session/route.qa.ts
apps/app/src/app/api/switch-company/route.ts
apps/app/src/components/shell/ai-panel-context.tsx
apps/app/src/components/shell/ai-panel.tsx
apps/app/src/components/shell/app-frame.tsx
apps/app/src/components/shell/nav.ts
apps/app/src/components/vouchers/voucher-entry-form.tsx
apps/app/src/lib/ai-context.ts
apps/app/src/lib/dashboard-data.ts
apps/app/src/lib/report-data.ts
apps/app/src/lib/request-security.ts
apps/app/src/modules/accounts/accounts-screen.tsx
apps/app/src/modules/ai/answer-card.tsx
apps/app/src/modules/ai/assistant-screen.tsx
apps/app/src/modules/ai/report-document.tsx
apps/app/src/modules/ai/report-list.tsx
apps/app/src/modules/gst/invoice-queue.tsx
apps/app/src/modules/gst/rates-screen.tsx
apps/app/src/modules/parties/parties-screen.tsx
apps/app/src/modules/parties/party-profile.tsx
apps/app/src/modules/reports/report-view.tsx
apps/app/src/modules/settings/ai-settings.tsx
apps/app/src/modules/settings/fiscal-year-settings.tsx
apps/app/src/modules/stock/items-screen.tsx
apps/app/src/modules/stock/stock-screen.tsx
apps/app/src/modules/transactions/entry-flow-form.tsx
apps/app/src/modules/transactions/tax-documents-panel.tsx
apps/app/src/proxy.ts
docker-compose.qa.yml
docs/QA/BASELINE.md
docs/QA/BLOCKED.md
docs/QA/BUGS.md
docs/QA/COVERAGE.md
docs/QA/RESUME-QA.md
docs/QA/evidence/baseline/accounts-logout-desktop-1440x900.png
docs/QA/evidence/baseline/accounts-logout-mobile-390x844.png
docs/QA/evidence/baseline/accounts-onboarding-desktop-1440x900.png
docs/QA/evidence/baseline/accounts-onboarding-mobile-390x844.png
docs/QA/evidence/baseline/accounts-page-tsx-desktop-1440x900.png
docs/QA/evidence/baseline/accounts-page-tsx-mobile-390x844.png
docs/QA/evidence/baseline/accounts-sign-in-desktop-1440x900.png
docs/QA/evidence/baseline/accounts-sign-in-mobile-390x844.png
docs/QA/evidence/baseline/app-dev-ui-desktop-1440x900.png
docs/QA/evidence/baseline/app-dev-ui-mobile-390x844.png
docs/QA/evidence/baseline/app-share-report-token-desktop-1440x900.png
docs/QA/evidence/baseline/app-share-report-token-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-activity-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-activity-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-assistant-chatId-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-assistant-chatId-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-assistant-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-assistant-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-automation-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-automation-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-banking-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-banking-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-billing-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-billing-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-dashboard-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-dashboard-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-gst-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-gst-e-invoices-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-gst-e-invoices-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-gst-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-gst-rates-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-gst-rates-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-gst-settings-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-gst-settings-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-import-jobId-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-import-jobId-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-items-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-items-itemId-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-items-itemId-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-items-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-module-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-module-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-notifications-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-notifications-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-parties-accountId-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-parties-accountId-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-parties-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-parties-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-portfolio-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-portfolio-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-reports-ai-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-reports-ai-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-reports-ai-reportId-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-reports-ai-reportId-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-reports-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-reports-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-reports-report-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-reports-report-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-settings-section-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-settings-section-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-stock-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-stock-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-vouchers-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-vouchers-id-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-vouchers-id-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-vouchers-mobile-390x844.png
docs/QA/evidence/baseline/app-shell-vouchers-new-desktop-1440x900.png
docs/QA/evidence/baseline/app-shell-vouchers-new-mobile-390x844.png
docs/QA/evidence/baseline/crawl-results.json
docs/QA/evidence/baseline/phase-2-gate.txt
docs/QA/evidence/baseline/phase-2-initial-findings.txt
docs/QA/evidence/phase-0/.gitkeep
docs/QA/evidence/phase-0/qa-doctor-run-1.txt
docs/QA/evidence/phase-0/qa-doctor-run-2.txt
docs/QA/evidence/phase-0/qa-doctor.txt
docs/QA/evidence/phase-0/qa-production-apps.txt
docs/QA/evidence/phase-0/qa-reset-run-1.txt
docs/QA/evidence/phase-0/qa-reset-run-2.txt
docs/QA/evidence/phase-1/owner-dashboard.png
docs/QA/evidence/phase-1/verification.txt
docs/QA/evidence/phase-3-1/auth-session-test.txt
docs/QA/evidence/phase-3-1/company-switch.png
docs/QA/evidence/phase-3-1/cross-user-chat-denied.png
docs/QA/evidence/phase-3-1/cross-user-company-denied.png
docs/QA/evidence/phase-3-1/cross-user-item-denied.png
docs/QA/evidence/phase-3-1/cross-user-party-denied.png
docs/QA/evidence/phase-3-1/cross-user-report-denied.png
docs/QA/evidence/phase-3-1/cross-user-voucher-denied.png
docs/QA/evidence/phase-3-1/inactive-membership.png
docs/QA/evidence/phase-3-1/public-shared-report.png
docs/QA/evidence/phase-3-1/revoked-session.png
docs/QA/evidence/phase-3-10/jobs-authorized-replay-test.txt
docs/QA/evidence/phase-3-10/jobs-retry-ui-test.txt
docs/QA/evidence/phase-3-10/jobs-unauthorized-test.txt
docs/QA/evidence/phase-3-10/notices-activity-checklist-test.txt
docs/QA/evidence/phase-3-10/reminder-transport-test.txt
docs/QA/evidence/phase-3-11/bank-categories-reconciliation.png
docs/QA/evidence/phase-3-11/bank-category-test.txt
docs/QA/evidence/phase-3-11/bank-import-match-draft.png
docs/QA/evidence/phase-3-11/bank-import-match-reversed.png
docs/QA/evidence/phase-3-11/bank-import-test.txt
docs/QA/evidence/phase-3-11/banking-regressions-test.txt
docs/QA/evidence/phase-3-12/real-dump-replay.txt
docs/QA/evidence/phase-3-12/tally-import-test.txt
docs/QA/evidence/phase-3-12/tally-import-tieout-resume.png
docs/QA/evidence/phase-3-14/data-grid-xlsx-test.txt
docs/QA/evidence/phase-3-2/bridge-pairing.png
docs/QA/evidence/phase-3-2/csv-import.png
docs/QA/evidence/phase-3-2/draft-reload.png
docs/QA/evidence/phase-3-2/fresh-start-dashboard.png
docs/QA/evidence/phase-3-2/gstin-validation.png
docs/QA/evidence/phase-3-2/logo-upload-validation.png
docs/QA/evidence/phase-3-2/onboarding-bridge-test.txt
docs/QA/evidence/phase-3-2/onboarding-files-test.txt
docs/QA/evidence/phase-3-2/onboarding-logo-test.txt
docs/QA/evidence/phase-3-2/onboarding-test.txt
docs/QA/evidence/phase-3-2/tally-xml-import.png
docs/QA/evidence/phase-3-2/unsupported-files.png
docs/QA/evidence/phase-3-3/account-groups-and-predefined-accounts.png
docs/QA/evidence/phase-3-3/account-merge-preserves-balances.png
docs/QA/evidence/phase-3-3/fiscal-year-close-reopen.png
docs/QA/evidence/phase-3-3/fiscal-year-settings.png
docs/QA/evidence/phase-3-3/masters-test.txt
docs/QA/evidence/phase-3-3/numbering-by-fiscal-year.png
docs/QA/evidence/phase-3-3/opening-balance-difference.png
docs/QA/evidence/phase-3-3/opening-balance-suspense.png
docs/QA/evidence/phase-3-3/opening-balance-test.txt
docs/QA/evidence/phase-3-3/period-lock-edit-blocked.png
docs/QA/evidence/phase-3-4/opening-bill-ageing-test.txt
docs/QA/evidence/phase-3-4/opening-bill-settlement-test.txt
docs/QA/evidence/phase-3-4/opening-bill-settlement.png
docs/QA/evidence/phase-3-4/parties-import-test.txt
docs/QA/evidence/phase-3-4/parties-test.txt
docs/QA/evidence/phase-3-4/party-import-report.png
docs/QA/evidence/phase-3-4/party-import-unit-test.txt
docs/QA/evidence/phase-3-4/party-merge-preview.png
docs/QA/evidence/phase-3-4/party-reminder-draft.png
docs/QA/evidence/phase-3-4/party-statement.png
docs/QA/evidence/phase-3-5/item-masters.png
docs/QA/evidence/phase-3-5/items-test.txt
docs/QA/evidence/phase-3-5/stock-by-godown-count-transfer.png
docs/QA/evidence/phase-3-5/stock-summary-print.png
docs/QA/evidence/phase-3-5/stock-summary-report-test.txt
docs/QA/evidence/phase-3-5/stock-summary.png
docs/QA/evidence/phase-3-5/stock-valuation-test.txt
docs/QA/evidence/phase-3-6/adjustment-unbalanced.png
docs/QA/evidence/phase-3-6/draft-before-post.png
docs/QA/evidence/phase-3-6/money-in-advance.png
docs/QA/evidence/phase-3-6/money-out-on-account.png
docs/QA/evidence/phase-3-6/purchase-open-bill.png
docs/QA/evidence/phase-3-6/purchase-return-posted.png
docs/QA/evidence/phase-3-6/sale-amendment-preview.png
docs/QA/evidence/phase-3-6/sale-cancellation-confirmation.png
docs/QA/evidence/phase-3-6/sale-open-bill.png
docs/QA/evidence/phase-3-6/sale-return-posted.png
docs/QA/evidence/phase-3-6/transaction-print-test.txt
docs/QA/evidence/phase-3-6/transactions-test.txt
docs/QA/evidence/phase-3-6/transfer-same-account.png
docs/QA/evidence/phase-3-6/voucher-print-view.png
docs/QA/evidence/phase-3-7/balance-sheet-print.png
docs/QA/evidence/phase-3-7/cash-bank-print.png
docs/QA/evidence/phase-3-7/cash-bank.png
docs/QA/evidence/phase-3-7/day-book-print.png
docs/QA/evidence/phase-3-7/empty-period.png
docs/QA/evidence/phase-3-7/ledger-drilldown.png
docs/QA/evidence/phase-3-7/ledger-print.png
docs/QA/evidence/phase-3-7/payables-print.png
docs/QA/evidence/phase-3-7/payables-report-test.txt
docs/QA/evidence/phase-3-7/payables.png
docs/QA/evidence/phase-3-7/profit-loss-print.png
docs/QA/evidence/phase-3-7/purchase-register-print.png
docs/QA/evidence/phase-3-7/purchase-register-test.txt
docs/QA/evidence/phase-3-7/purchase-register.png
docs/QA/evidence/phase-3-7/receivables-print.png
docs/QA/evidence/phase-3-7/receivables.png
docs/QA/evidence/phase-3-7/reports-ageing-print-csv-test.txt
docs/QA/evidence/phase-3-7/reports-balance-sheet-print-csv-test.txt
docs/QA/evidence/phase-3-7/reports-cash-bank-print-csv-test.txt
docs/QA/evidence/phase-3-7/reports-day-book-print-csv-test.txt
docs/QA/evidence/phase-3-7/reports-export-print-test.txt
docs/QA/evidence/phase-3-7/reports-filter-test.txt
docs/QA/evidence/phase-3-7/reports-ledger-print-csv-test.txt
docs/QA/evidence/phase-3-7/reports-period-test.txt
docs/QA/evidence/phase-3-7/reports-print-test.txt
docs/QA/evidence/phase-3-7/reports-profit-loss-print-test.txt
docs/QA/evidence/phase-3-7/reports-quarter-test.txt
docs/QA/evidence/phase-3-7/reports-register-print-test.txt
docs/QA/evidence/phase-3-7/reports-row-cap-test.txt
docs/QA/evidence/phase-3-7/reports-test.txt
docs/QA/evidence/phase-3-7/reports-trial-balance-csv-test.txt
docs/QA/evidence/phase-3-7/sales-register-print.png
docs/QA/evidence/phase-3-7/sales-register-row-cap.png
docs/QA/evidence/phase-3-7/sales-register.png
docs/QA/evidence/phase-3-7/trial-balance-print.png
docs/QA/evidence/phase-3-7/trial-balance.png
docs/QA/evidence/phase-3-8/einvoice-missing-seller-gstin.png
docs/QA/evidence/phase-3-8/gst-einvoice-retry-test.txt
docs/QA/evidence/phase-3-8/gst-einvoice-test.txt
docs/QA/evidence/phase-3-8/gst-einvoice-validation-test.txt
docs/QA/evidence/phase-3-8/gst-owner-added-rate-test.txt
docs/QA/evidence/phase-3-8/gst-rates-test.txt
docs/QA/evidence/phase-3-8/mock-einvoice-generated.png
docs/QA/evidence/phase-3-8/mock-einvoice-queue.png
docs/QA/evidence/phase-3-8/owner-added-unverified-rate.png
docs/QA/evidence/phase-3-8/unverified-rates.png
docs/QA/evidence/phase-3-9/ai-browser-test.txt
docs/QA/evidence/phase-3-9/ai-config-test.txt
docs/QA/evidence/phase-3-9/ai-consent-settings.png
docs/QA/evidence/phase-3-9/ai-panel-answer.png
docs/QA/evidence/phase-4-1/dependency-audit.txt
docs/QA/evidence/phase-4-1/dependency-remediation-checks.txt
docs/QA/evidence/phase-4-1/gitleaks-history-scan.txt
docs/QA/evidence/phase-4-1/gitleaks-working-tree-scan.txt
docs/QA/evidence/phase-4-1/import-job-foreign-denied.png
docs/QA/evidence/phase-4-1/import-job-idor-test.txt
docs/QA/evidence/phase-4-1/open-redirect-test.txt
docs/QA/evidence/phase-4-1/ops-health-test.txt
docs/QA/evidence/phase-4-1/report-csv-formula-injection.txt
docs/QA/evidence/phase-4-1/rls-meta-test.txt
docs/QA/evidence/phase-4-1/security-headers-test.txt
docs/QA/evidence/phase-4-1/security-headers-vercel-test.txt
docs/QA/evidence/phase-4-1/security-headers-vercel.png
docs/QA/evidence/phase-4-1/security-headers.png
docs/QA/evidence/phase-4-1/security-injection-test.txt
docs/QA/evidence/phase-4-1/stock-item-injection-browser.txt
docs/QA/evidence/phase-4-1/switch-company-csrf-browser.txt
docs/QA/evidence/phase-4-1/tenancy-test-rerun.txt
docs/QA/evidence/phase-4-2/concurrency-test.txt
docs/QA/evidence/phase-4-2/deletion-history-browser.txt
docs/QA/evidence/phase-4-2/idempotent-post-test.txt
docs/QA/evidence/phase-4-2/import-replay-idempotency.txt
docs/QA/evidence/phase-4-2/period-lock-post-recheck.txt
docs/QA/evidence/phase-4-2/random-posting-invariants.txt
docs/QA/evidence/phase-4-3/accessibility-viewport-crawl.txt
docs/QA/evidence/phase-4-4/pair-claim-rate-limit.txt
docs/QA/evidence/phase-4-5/authorization-inventory.md
docs/QA/posthog-reference.md
docs/RUNBOOK.md
docs/prompt-book/QA_HARDENING_PROMPT.md
docs/prompt-book/ui-feature-overhaul.md
docs/reference/0779070b-2094-43bf-9c7c-44e8ef83544c (1).png
docs/reference/0779070b-2094-43bf-9c7c-44e8ef83544c.png
docs/reference/1bb36567-8473-4164-a2ef-40cc7a57d2a3.png
docs/reference/23c17788-9b28-497f-ae0a-27541c20592e.png
docs/reference/401b1e45-f299-4c2b-bc29-eb94cea1cb6c.png
docs/reference/6a59b6a1-d0b0-46a8-aa52-c2faa04a389c.png
docs/reference/8d86bc02-14cc-47c8-86ea-342ed451d615.png
docs/reference/9ab4d130-cc59-4f32-89e3-675d57285516.png
docs/reference/Collapsed_Sidebar.webp
docs/reference/d48f2c4e-2e90-41c1-ba42-6aa14fb466ba.png
docs/reference/f86a6726-307a-4fc0-b54f-a81f84bed528.png
docs/reference/fcc7d0d4-0b91-4e83-8e12-ec793e8f168e.png
docs/ui/main-72252a018601.css
package.json
packages/auth/package.json
packages/auth/src/auth.ts
packages/auth/src/client.ts
packages/auth/src/testing/session.ts
packages/auth/vitest.config.ts
packages/config/eslint/__tests__/no-direct-icon-imports.test.js
packages/config/eslint/no-direct-icon-imports.js
packages/config/src/urls.test.ts
packages/config/src/urls.ts
packages/contracts/src/common.ts
packages/db/drizzle.config.ts
packages/db/drizzle/0015_numbering_sequence_fiscal_year.sql
packages/db/drizzle/0016_pair_claim_rate_limit.sql
packages/db/drizzle/0017_pair_claim_rate_limit_gc.sql
packages/db/drizzle/meta/_journal.json
packages/db/migrations/202611011000_lane-d-ai_hosted-usage.sql
packages/db/migrations/202611021000_lane-f-bank-match_reversal.sql
packages/db/src/__tests__/qa-target.test.ts
packages/db/src/__tests__/rls-meta.test.ts
packages/db/src/__tests__/smoke.test.ts
packages/db/src/index.ts
packages/db/src/schema/bank.ts
packages/db/src/schema/fiscal_year.ts
packages/db/src/schema/kernel.ts
packages/db/src/seeds/index.ts
packages/db/vitest.config.ts
packages/kernel/package.json
packages/kernel/src/__tests__/golden-dataset.test.ts
packages/kernel/src/__tests__/migration-dump-replay.test.ts
packages/kernel/src/__tests__/migration-import.test.ts
packages/kernel/src/__tests__/voucher-entry.test.ts
packages/kernel/src/index.ts
packages/kernel/src/migration/commit.ts
packages/kernel/vitest.config.ts
packages/services/package.json
packages/services/src/__tests__/ai-assistant.test.ts
packages/services/src/__tests__/ai-config.test.ts
packages/services/src/__tests__/automation-contracts.test.ts
packages/services/src/__tests__/automation-jobs.test.ts
packages/services/src/__tests__/parties-import.test.ts
packages/services/src/__tests__/period.test.ts
packages/services/src/__tests__/reports-consistency.test.ts
packages/services/src/__tests__/stock-valuation.test.ts
packages/services/src/accounts/index.ts
packages/services/src/ai/answer.ts
packages/services/src/ai/config.ts
packages/services/src/ai/reports.ts
packages/services/src/automation/contracts.ts
packages/services/src/bank/csv.ts
packages/services/src/csv.ts
packages/services/src/parties/import.ts
packages/services/src/parties/index.ts
packages/services/src/period.ts
packages/services/src/report-queries.ts
packages/services/src/reports/registers.ts
packages/services/src/stock/postings.ts
packages/services/src/transactions/index.ts
packages/services/vitest.config.ts
packages/ui/src/components/data-grid/cell-types/index.tsx
packages/ui/src/components/data-grid/components/DataGridContextMenu.tsx
packages/ui/src/components/data-grid/components/KeyboardShortcutsOverlay.tsx
packages/ui/src/components/data-grid/hooks/useInlineEdit.ts
packages/ui/src/components/data-grid/hooks/useKeyboardNavigation.ts
packages/ui/src/components/data-grid/hooks/useServerSide.ts
packages/ui/src/components/data-grid/hooks/useVirtualization.ts
packages/ui/src/components/data-grid/types.ts
packages/ui/src/components/data-grid/utils/export.test.ts
packages/ui/src/components/data-grid/utils/export.ts
packages/ui/src/components/ui/amount-in-words.tsx
packages/ui/src/components/ui/data-grid.tsx
packages/ui/src/components/ui/date-text.tsx
packages/ui/src/components/ui/item-chip.tsx
packages/ui/src/components/ui/money.tsx
packages/ui/src/components/ui/party-chip.tsx
packages/ui/src/components/ui/percent-text.tsx
packages/ui/src/components/ui/quantity.tsx
packages/ui/src/hooks/use-mobile.ts
packages/ui/src/tokens/index.ts
pnpm-lock.yaml
scripts/env.mjs
scripts/gate.mjs
scripts/qa-bundle-check.mjs
scripts/qa-route-inventory.mjs
scripts/qa-seed.ts
scripts/qa-target.d.mts
scripts/qa-target.mjs
scripts/qa.mjs
turbo.json
```

---

## 3. Database Migrations Added

### Drizzle Migrations (`packages/db/drizzle/`)

#### `qa-hardening` (5 migrations):

1. `0015_numbering_sequence_fiscal_year.sql` (when: 1793516473494) — Scope auto-numbering sequences to financial years.
2. `0016_pair_claim_rate_limit.sql` (when: 1793600000000) — PostgreSQL function consume_pair_claim_rate_limit.
3. `0017_pair_claim_rate_limit_gc.sql` (when: 1793600000001) — Rate limit garbage collection.
4. `0018_auth_rate_limit.sql` (when: 1793608783267) — Better Auth rate limiting table.
5. `0019_auth_rate_limit_id.sql` (when: 1793609060947) — Primary key id for auth_rate_limit.

#### `final-overhaul` (3 migrations):

1. `0015_numbering_sequence_fiscal_year.sql` (when: 1793516473494)
2. `0016_pair_claim_rate_limit.sql` (when: 1793600000000)
3. `0017_pair_claim_rate_limit_gc.sql` (when: 1793600000001)

_Resolution_: `qa-hardening` superset contains all 5 Drizzle migrations. Drizzle journal will preserve 0015 through 0019 in exact order.

### Lane Migrations (`packages/db/migrations/`)

#### `qa-hardening` (3 lane migrations):

1. `202611011000_lane-d-ai_hosted-usage.sql`
2. `202611021000_lane-f-bank-match_reversal.sql`
3. `202611021200_lane-g-perf_accounting-indexes.sql`

#### `final-overhaul` (2 lane migrations):

1. `202611011000_lane-d-ai_hosted-usage.sql`
2. `202611021000_lane-f-bank-match_reversal.sql`

_Resolution_: `qa-hardening` contains all lane migrations including `lane-g-perf_accounting-indexes.sql`.

---

## 4. Package.json Scripts Added

### Added by `qa-hardening`:

- `"qa:up": "node scripts/qa.mjs up"`
- `"qa:reset": "node scripts/qa.mjs reset"`
- `"qa:down": "node scripts/qa.mjs down"`
- `"qa:doctor": "node scripts/qa.mjs doctor"`
- `"qa:bundle-check": "node scripts/qa-bundle-check.mjs"`

### Added by `final-overhaul`:

- All 5 `qa:*` scripts above, PLUS:
- `"ui:build": "node scripts/ui-build.mjs"`
- `"ui:lint": "pnpm exec tsx scripts/ui-lint.ts"`
- `"ui:shots": "pnpm exec tsx scripts/ui-shots.ts"`
- `"ui:diff": "node scripts/ui-diff.mjs"`

### Dependencies Added:

- Root devDependencies: `pngjs: "7.0.0"` (in `final-overhaul` for screenshot diffing).

---

## 5. Environment Variables, Ports & Database Names

### Environment Variable NAMES Added:

- `BILLING_ENABLED` / `NEXT_PUBLIC_BILLING_ENABLED` (defaults to `false` / unbuilt routes gated)
- `DATABASE_OWNER_URL` (owner connection for migration execution)
- `ENABLE_DEV_UI`
- `QA_MODE`, `QA_PORT`, `QA_SESSION_SECRET`, `QA_SESSION_ROUTE_ENABLED`
- `JOB_RUNNER_SECRET`, `JOB_RUNNER_URL`, `JOB_RUNNER_DATABASE_URL`
- `TALLY_DUMP_DIR`
- `BETTER_AUTH_SECRET`, `COOKIE_DOMAIN`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `GEMINI_API_KEY`, `GEMINI_MODEL`
- `RESEND_API_KEY`, `REMINDER_FROM_EMAIL`
- `QSTASH_URL`, `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`

### Ports Used:

- `54340`: Isolated PostgreSQL 17 test container for default QA harness (`hisab_qa`)
- `54341`: Isolated PostgreSQL 17 test container for secondary UI worktree (`hisab_qa_e8f47b67a636_postgres`)
- `3300`: `@indisoftpro/app` production test build (`next start --port 3300`)
- `3301`: `@indisoftpro/accounts` production test build (`next start --port 3301`)
- `3000` / `3001`: Local Next.js dev server ports

### Database Names:

- `hisab_qa` (isolated QA test container database)

---

## 6. Packages Touched

- **`qa-hardening`**:
  - `apps/accounts`
  - `apps/app`
  - `packages/ai`
  - `packages/auth`
  - `packages/config`
  - `packages/contracts`
  - `packages/db`
  - `packages/i18n`
  - `packages/identicon`
  - `packages/kernel`
  - `packages/services`
  - `packages/tax`
  - `packages/ui`
  - Root repo files
- **`final-overhaul`**:
  - `apps/accounts`
  - `apps/app`
  - `packages/ai`
  - `packages/auth`
  - `packages/config`
  - `packages/contracts`
  - `packages/db`
  - `packages/i18n`
  - `packages/kernel`
  - `packages/services`
  - `packages/ui`
  - Root repo files

---

## 7. Lockfile Changes

- `pnpm-lock.yaml` diff between `qa-hardening` and `final-overhaul` is **0 lines** (completely identical).
- Both branches cleanly resolve all dependencies including `decimal.js`, `pngjs`, Base UI, and patched Zod advisories.

---

## 8. Git Logs

### `main..qa-hardening` (156 commits):

```
20e7efd docs(qa): mark branch ready to merge in RESUME-QA.md
abfdc90 docs(qa): add merge readiness checklist and touchpoints
b794a62 feat(qa): closeout evidence gaps and schedule statutory items post-merge
6716d68 fix(kernel): DATA-01 stock opening value debit-negative convention and quarantine
ca5f0f1 fix(qa): verify/retract claims, add 200-voucher tie-out fixture, name Phase 3 specs
1142d0c chore(qa): verify honest gate with no cache across all packages
60810ef fix(qa): complete qa hardening phases 6, 7, 8 and full green gate
a5db03b fix: handle malformed pairing claims
fc13970 test: cover cross-origin server action replay
986126d docs(qa): record secure cookie configuration checks
edc1dc7 test(qa): simulate lost voucher post response
a329dbd test(qa): recognize shared origin guard helper
ee10197 test(qa): generate authorization handler inventory
f5cde00 security(accounts): rate limit bridge pair claims
de23657 test(qa): add tablet route crawl coverage
3eaa90c fix(kernel): keep duplicate import retries idempotent
f7c84d2 fix(accounts): generate pairing codes with crypto rng
1717807 fix(accounts): scope bridge company reads to owner
79cabaf fix(accounts): guard company onboarding finish origin
4a16854 fix(accounts): guard onboarding logo and pairing routes
9e9e4fd fix(accounts): scope Tally bridge selection to owner
b4e7228 fix(accounts): reject foreign-origin onboarding uploads
95cbbf0 docs(qa): clarify onboarding CSRF coverage
d20ab2e fix(security): protect onboarding drafts from CSRF
bd7251c docs(qa): refresh security continuation status
41da4e0 fix(security): validate origins on import mutations
6ad82c0 fix(security): validate company switch request origin
46d7942 docs(qa): record period lock test result
b8161eb test(kernel): recheck period lock before posting
35ee085 docs(qa): refresh phase four continuation
2d98e5b docs(qa): record phase four browser coverage
e1c7d32 test(qa): cover stock item injection paths
499689c test(qa): protect stock items with history
7a1571f docs(qa): record isolated Tally dump replay
bd6362f docs(qa): close tenancy cleanup race
1846e9c docs(qa): capture repeated tenancy stress passes
5dcaf20 docs(qa): record tenancy stress rerun
ac69920 docs(qa): add operational runbook baseline
99118b5 docs(qa): record voucher retry defect closure
1ca1d1d fix(kernel): make voucher posting retries idempotent
9367bb9 test(qa): verify randomized posting invariants
ca12ca3 test(qa): cover cross-company concurrent posting
b4eb305 test(qa): cover party injection regressions
d7d88b9 test(qa): record open redirect coverage
c25a219 test(qa): record redacted secrets scans
308fe08 docs(qa): reflect partial concurrency coverage
ba142bf docs(qa): record partial accessibility evidence
389be30 feat(ops): add app health endpoints
2e53aa5 docs(qa): mark missing Phase 4 gates accurately
965c391 test(qa): cover Vercel HSTS headers
dc5f4e7 fix(deps): patch kernel Zod advisory
f11ca64 test(qa): verify app security headers
7c2b764 fix(qa): preserve 404 for foreign import jobs
0f7794c test(db): isolate RLS metadata fixtures
eed5089 fix(ui): generate valid DataGrid XLSX exports
2ca9248 test(qa): cover Tally import resume flow
5b6c9c3 test(qa): complete banking match regressions
68b459f Test bank statement import and matching
e4feb8a Test reminder delivery boundaries
83b424c Test notices and activity filters
893c4d9 Test dead-letter retry UI
d91ed09 Verify job runner replay safety
a986628 Verify hosted AI consent and shell panel flows
64dce65 Record AI panel QA status
b797227 Connect the shell AI assistant panel
0149582 Record hosted AI cap QA status
a1bbe3d Enforce per-company hosted AI daily cap
7035a22 Record DataGrid ref fix evidence
c95e4d5 Fix DataGrid imperative ref
7a51d4d Refresh report export browser evidence
6aa1078 Neutralize formulas in report CSV text
48530e0 Clarify remaining report export gaps
71cb764 Verify job runner rejects unauthorized requests
1ba98a9 Verify stock summary print and CSV
0258195 Complete report print and export evidence
b7a18be Refresh Phase 3.7 browser evidence
aba4204 Verify receivables and payables print exports
bb8e69d Verify cash-book print and CSV details
6c844ee Verify balance-sheet print and CSV totals
23abaf2 Align sale stock coverage status
f618ffb Verify day-book print and CSV totals
e78ebdf Cover report exports and register row cap
101ca2b Verify P&L CSV export totals
474c45a Verify P&L print layout
3cb4a75 Verify Trial balance CSV export
5bffa2c Add financial quarter report period
983b410 Cover stock return and count valuation
6c4a95f Verify owner-added GST rate review flow
374e2f9 Verify e-invoice missing GSTIN validation
a7b57eb Verify mock e-invoice retry recovery
378af8c Expand report print and export evidence
26ee990 Isolate QA PostgreSQL ports per worktree
ede4d30 Show readable report account filter labels
c4eb3bb Refresh Phase 3.7 report screenshots
b7663fb Verify purchase register print layout
117037f Verify ledger report filters in browser
6b16f11 Verify sales register print layout
21a1d2d Verify Payables report in browser
1169cb2 Run weighted-average tests on isolated QA DB
5d3fc55 Verify financial-year report selection
bb481af Verify stock summary in browser
7e87671 Verify purchase register in browser
dc6d74a Verify mock e-invoice cancellation in browser
a32a410 Cover posted voucher print view in browser
0fca1bc Assert exact Sales register CSV fields
9940a84 Cover report period and empty-state behavior
86f8302 Verify GST placeholders are not auto-applied
8f3586b Cross-check core financial reports in browser
6e1b480 Verify cash-bank report after receipt
1d455d9 Verify receivables report in browser
e60efcf Verify report drilldown keeps custom period
7ec3664 Cross-check report totals in browser
23061eb Verify sales register and CSV in browser
fedb08a Cover sale and purchase returns in QA
3d5f281 Cover atomic voucher amendment in QA
0a1e9df test(qa): cover voucher cancellation reversal
b06e512 test(qa): cover in-place voucher draft posting
5d9ce16 test(qa): cover advance and on-account settlements
781de18 test(qa): cover journal and transfer guards
c253a46 test(qa): cover supplier bill settlement
99dad62 test(qa): cover credit sale bill settlement
184d40c test(qa): cover item and stock workflows
8eff898 test(qa): cover party imports and opening bill settlement
e133c20 test(parties): verify ledger statement in browser
4fba214 fix(parties): preserve balances when merging duplicates
024e45e fix(reports): include opening bills in ageing
9af125f test(parties): cover GSTIN search and reminder drafts
8b062f3 feat(accounts): reconcile opening balances explicitly
e95a198 feat(accounts): merge ledgers without losing balances
e217e55 feat(settings): close and reopen financial years
856074b feat(settings): add financial year management
095dc19 fix(kernel): scope voucher sequences by financial year
fb174ce fix(qa): block posting stale drafts after locked edits
6e62f23 test(qa): assert master seed and track numbering gap
27eb096 test(qa): cover Phase 3.3 account masters
a5bc9a8 test(qa): verify live Tally bridge import staging
a189601 test(qa): simulate onboarding Tally bridge pairing
1962202 test(qa): cover onboarding upload edge cases
73ddb8b test(qa): cover onboarding file imports in browser
46aa2db fix(accounts): show onboarding validation errors
9cca14f test(qa): verify onboarding draft reload persistence
4e675bc test(qa): cover fresh company onboarding end to end
b58e437 test(qa): complete auth tenant action isolation checks
099fde5 test(qa): replay tenant actions across user sessions
bc53d97 test(qa): reject foreign party and item updates
6b6a901 test(qa): assert foreign party and item reads stay scoped
c07f896 test(qa): expand tenant isolation and share checks
a650b4b test(qa): cover auth sessions and tenant boundaries
b5985b7 docs(qa): record Phase 2 commit references
a079712 test(qa): complete Phase 2 signed-in baseline
d2506da feat(qa): add test-only sign-in harness
482e966 docs(qa): record authorized phase 0 reset gate
4ba32f7 qa: verify production targets and guard DB resets
ce7eba4 docs(qa): record Phase 0 guard verification
cb4e4f0 qa: isolate test database and add target guards
299ea44 docs(qa): open the QA hardening run — reference notes, bug ledger, blocked list, coverage matrix
```

### `main..final-overhaul` (205 commits):

```
128cce2 docs(ui): add packages touched and ports used to merge readiness dossier (Task 8)
e344a78 docs(ui): document merge readiness dossier and update resume state (Task 8)
cb4e27c docs(ui): specify Phase 6 and Phase 8.7 definitions for post-merge agent (Task 6)
d84a178 docs(ui): rewrite honest feature ledger with 20 DONE, 9 PARTIAL, 1 NOT STARTED (Task 5)
f132a3b fix(ui): apply real-checks lint fixes, merge preview, closeout evidence, and DATA-01 error chip (Tasks 2, 3, 7)
b692c79 feat(billing): gate billing behind BILLING_ENABLED flag and remove unbuilt mock elements (Task 4)
0ab0c6c docs(ui): establish V3 design contract and single design law (Task 1)
b4fd3ab docs(report): complete Final Overhaul V3 report, close R-01..R-11 audit items (Phase 9)
77b629c ui(billing): build 4-tier plans page B2, Cashfree checkout modal B1 and billing overview (S8.1, S8.2)
5e1f20e ui(assistant): rebuild full-page chat C1, modern message stream and contextual explain (S7.1, S7.2)
c129a5d ui(screens): restyle vouchers, parties, reports, banking and settings to Shopify tokens (S5.5)
c4d7ea6 ui(vouchers): convert Add Sale and voucher flows to Shopify 2-column layout (S5.4)
34a194b ui(items): upgrade items list with Shopify Products pattern, in-stock badges and kebab menu (S5.3)
069fbb2 ui(items): build full 2-column item page with alternate units table (S5.2)
98cbde8 ui(items): add 3-card item chooser dialog and quick-add modal (S5.1)
ca9941c ui(home): build setup home and briefing dashboard matching Shopify Twins H1 and H2 (S4.2)
0d67b56 ui(onboarding): build full-screen dark onboarding wizard with step cards (S4.1)
f5760fc ui(shell): upgrade docked Sidekick assistant panel with 30% width and Ctrl+J shortcut (S3.3)
a30ce86 ui(shell): build standardized FrameHeader with breadcrumbs and assistant trigger (S3.2)
02713c2 ui(shell): rebuild dark navigation shell with company switcher and search pill (S3.1)
f11e3ca ui(controls): standardize MoneyInput, QtyInput, DateField, and primary button (S2.5)
678cd18 ui(controls): build MultiSelect component with chips and square checkboxes (S2.4)
9bc4e0c ui(controls): build PillSelect component for property rows (S2.3)
2477a37 ui(controls): update Combobox with right checkmark, meta support, and action rows (S2.2)
e67c127 ui(controls): rebuild Base UI Select with 32px trigger and right-aligned checkmark (S2.1)
7cff0b7 ui(tokens): update typography scale and status badge pill styles (S1.4)
f6dadd6 ui(docs): document Shopify 3-layer architecture and container rules (S1.3)
15dd93f ui(tokens): replace globals.css with Shopify semantic tokens and purge PostHog tokens (S1.2)
54926ad ui(tokens): extract Shopify Polaris tokens and cross-check reference screenshots (S1.1)
4169c1e ui(audit): complete Phase 0 audit and Shopify reference mapping (S0.1, S0.2)
698f1a3 fix(qa): scope QA compose project by checkout id to isolate concurrent worktrees
78e902f merge(qa): incorporate qa-hardening changes while preserving UI overhaul layout
a329dbd test(qa): recognize shared origin guard helper
ee10197 test(qa): generate authorization handler inventory
f5cde00 security(accounts): rate limit bridge pair claims
de23657 test(qa): add tablet route crawl coverage
3eaa90c fix(kernel): keep duplicate import retries idempotent
f7c84d2 fix(accounts): generate pairing codes with crypto rng
1717807 fix(accounts): scope bridge company reads to owner
79cabaf fix(accounts): guard company onboarding finish origin
4a16854 fix(accounts): guard onboarding logo and pairing routes
9e9e4fd fix(accounts): scope Tally bridge selection to owner
b4e7228 fix(accounts): reject foreign-origin onboarding uploads
95cbbf0 docs(qa): clarify onboarding CSRF coverage
d20ab2e fix(security): protect onboarding drafts from CSRF
bd7251c docs(qa): refresh security continuation status
41da4e0 fix(security): validate origins on import mutations
6ad82c0 fix(security): validate company switch request origin
46d7942 docs(qa): record period lock test result
b8161eb test(kernel): recheck period lock before posting
35ee085 docs(qa): refresh phase four continuation
2d98e5b docs(qa): record phase four browser coverage
e1c7d32 test(qa): cover stock item injection paths
499689c test(qa): protect stock items with history
7a1571f docs(qa): record isolated Tally dump replay
bd6362f docs(qa): close tenancy cleanup race
1846e9c docs(qa): capture repeated tenancy stress passes
5dcaf20 docs(qa): record tenancy stress rerun
ac69920 docs(qa): add operational runbook baseline
99118b5 docs(qa): record voucher retry defect closure
1ca1d1d fix(kernel): make voucher posting retries idempotent
9367bb9 test(qa): verify randomized posting invariants
ca12ca3 test(qa): cover cross-company concurrent posting
b4eb305 test(qa): cover party injection regressions
d7d88b9 test(qa): record open redirect coverage
c25a219 test(qa): record redacted secrets scans
308fe08 docs(qa): reflect partial concurrency coverage
ba142bf docs(qa): record partial accessibility evidence
389be30 feat(ops): add app health endpoints
2e53aa5 docs(qa): mark missing Phase 4 gates accurately
965c391 test(qa): cover Vercel HSTS headers
dc5f4e7 fix(deps): patch kernel Zod advisory
f11ca64 test(qa): verify app security headers
7c2b764 fix(qa): preserve 404 for foreign import jobs
0f7794c test(db): isolate RLS metadata fixtures
eed5089 fix(ui): generate valid DataGrid XLSX exports
2ca9248 test(qa): cover Tally import resume flow
5b6c9c3 test(qa): complete banking match regressions
9760df7 docs(qa): close Phase 5 QA deliverables, add PATTERNS.md, and ensure mobile h1 consistency
68b459f Test bank statement import and matching
e4feb8a Test reminder delivery boundaries
f5c8f77 ui(audit): compile final overhaul report, features catalogue, and after evidence (S8)
163fb10 ui(assistant): implement Hinglish understanding, 15 golden cases, and eliminate all remaining UI law findings (S7.1)
30130ab ui(docs): add tax invoice, thermal 80mm, challan print layouts and share sheet (F-DOC-1..3)
f92183d ui(notices): redesign notifications and import centre with grouped timeline (S4.13)
a196efd ui(settings): redesign settings hub with 220px index and flat L1 forms (S4.12)
e513d0b ui(bank): redesign banking hub with account cards, SavedViewTabs and reconciler (S4.11)
73286f9 ui(automation): redesign automations gallery with recipe cards and SavedViewTabs (S4.10)
83b424c Test notices and activity filters
893c4d9 Test dead-letter retry UI
d23f4c4 ui(reports): redesign reports hub and view with clean L1 containers and DateField (S4.9)
d91ed09 Verify job runner replay safety
c36df0d ui(parties): redesign parties catalogue with SavedViewTabs, DataToolbar and direction words (S4.8)
a986628 Verify hosted AI consent and shell panel flows
3b66afe ui(stock): redesign stock valuation with StatStrip, SavedViewTabs and reorder table (S4.7)
ffada4f ui(items): redesign item detail view with StatStrip and clean movement tables (S4.6)
2a85bcd ui(items): redesign items catalogue with DataTable, SavedViewTabs and DataToolbar (S4.5)
96ac566 ui(vouchers): redesign entries day book with DataTable, SavedViewTabs and DataToolbar (S4.4)
73d9876 ui(vouchers): redesign add sale flow with EntryLayout, PartyPicker and DateField (S4.3)
b82921b ui(dashboard): redesign business overview with ChartPanel, DateField and clean L1 containers (S4.2)
3680835 ui(home): redesign home screen with patterns and working action cards (S4.1)
cb257c0 ui(shell): enforce header sparkle, persistent AI panel and simple mode (S3.2)
cb63b3d ui(shell): enforce U12 navigation, company switcher and Ctrl+K palette (S3.1)
ec62d09 ui(patterns): build state, feedback and auxiliary patterns (S2.4)
30e5014 ui(patterns): build pickers, date, gstin, phone and file-drop inputs (S2.3)
64dce65 Record AI panel QA status
b797227 Connect the shell AI assistant panel
0149582 Record hosted AI cap QA status
a1bbe3d Enforce per-company hosted AI daily cap
7035a22 Record DataGrid ref fix evidence
c95e4d5 Fix DataGrid imperative ref
7a51d4d Refresh report export browser evidence
6aa1078 Neutralize formulas in report CSV text
48530e0 Clarify remaining report export gaps
93fdc82 ui(patterns): build DataTable, DataToolbar and SavedViewTabs (S2.2)
71cb764 Verify job runner rejects unauthorized requests
1ba98a9 Verify stock summary print and CSV
0258195 Complete report print and export evidence
b7a18be Refresh Phase 3.7 browser evidence
aba4204 Verify receivables and payables print exports
bb8e69d Verify cash-book print and CSV details
6c844ee Verify balance-sheet print and CSV totals
23abaf2 Align sale stock coverage status
f618ffb Verify day-book print and CSV totals
e78ebdf Cover report exports and register row cap
101ca2b Verify P&L CSV export totals
474c45a Verify P&L print layout
3cb4a75 Verify Trial balance CSV export
5bffa2c Add financial quarter report period
983b410 Cover stock return and count valuation
6c4a95f Verify owner-added GST rate review flow
1f261f1 ui(patterns): build PageHeader, Section, StatStrip, DetailSheet and EntryLayout (S2.1)
374e2f9 Verify e-invoice missing GSTIN validation
a7b57eb Verify mock e-invoice retry recovery
e1ee1ee ui(primitives): reskin button, input, select, badge, dialog and sheet to U3-U5 (S1.4)
378af8c Expand report print and export evidence
84d023c ui(icons): add 65-concept icon registry, ICONS.md and /dev/icons sheet (S1.3)
e8510b4 ui(type): add U2 type scale and Indian numeral/date components (S1.2)
8acb5a3 ui(tokens): enforce 3-layer surfaces, Code component and zero monospace (S1.1)
2fab9e0 ui(tools): setup ui build, lint, shots and baseline (S0)
26ee990 Isolate QA PostgreSQL ports per worktree
ede4d30 Show readable report account filter labels
c4eb3bb Refresh Phase 3.7 report screenshots
b7663fb Verify purchase register print layout
117037f Verify ledger report filters in browser
6b16f11 Verify sales register print layout
21a1d2d Verify Payables report in browser
1169cb2 Run weighted-average tests on isolated QA DB
5d3fc55 Verify financial-year report selection
bb481af Verify stock summary in browser
7e87671 Verify purchase register in browser
dc6d74a Verify mock e-invoice cancellation in browser
a32a410 Cover posted voucher print view in browser
0fca1bc Assert exact Sales register CSV fields
9940a84 Cover report period and empty-state behavior
86f8302 Verify GST placeholders are not auto-applied
8f3586b Cross-check core financial reports in browser
6e1b480 Verify cash-bank report after receipt
1d455d9 Verify receivables report in browser
e60efcf Verify report drilldown keeps custom period
7ec3664 Cross-check report totals in browser
23061eb Verify sales register and CSV in browser
fedb08a Cover sale and purchase returns in QA
3d5f281 Cover atomic voucher amendment in QA
0a1e9df test(qa): cover voucher cancellation reversal
b06e512 test(qa): cover in-place voucher draft posting
5d9ce16 test(qa): cover advance and on-account settlements
781de18 test(qa): cover journal and transfer guards
c253a46 test(qa): cover supplier bill settlement
99dad62 test(qa): cover credit sale bill settlement
184d40c test(qa): cover item and stock workflows
8eff898 test(qa): cover party imports and opening bill settlement
e133c20 test(parties): verify ledger statement in browser
4fba214 fix(parties): preserve balances when merging duplicates
024e45e fix(reports): include opening bills in ageing
9af125f test(parties): cover GSTIN search and reminder drafts
8b062f3 feat(accounts): reconcile opening balances explicitly
e95a198 feat(accounts): merge ledgers without losing balances
e217e55 feat(settings): close and reopen financial years
856074b feat(settings): add financial year management
095dc19 fix(kernel): scope voucher sequences by financial year
fb174ce fix(qa): block posting stale drafts after locked edits
6e62f23 test(qa): assert master seed and track numbering gap
27eb096 test(qa): cover Phase 3.3 account masters
a5bc9a8 test(qa): verify live Tally bridge import staging
a189601 test(qa): simulate onboarding Tally bridge pairing
1962202 test(qa): cover onboarding upload edge cases
73ddb8b test(qa): cover onboarding file imports in browser
46aa2db fix(accounts): show onboarding validation errors
9cca14f test(qa): verify onboarding draft reload persistence
4e675bc test(qa): cover fresh company onboarding end to end
b58e437 test(qa): complete auth tenant action isolation checks
099fde5 test(qa): replay tenant actions across user sessions
bc53d97 test(qa): reject foreign party and item updates
6b6a901 test(qa): assert foreign party and item reads stay scoped
c07f896 test(qa): expand tenant isolation and share checks
a650b4b test(qa): cover auth sessions and tenant boundaries
b5985b7 docs(qa): record Phase 2 commit references
a079712 test(qa): complete Phase 2 signed-in baseline
d2506da feat(qa): add test-only sign-in harness
482e966 docs(qa): record authorized phase 0 reset gate
4ba32f7 qa: verify production targets and guard DB resets
ce7eba4 docs(qa): record Phase 0 guard verification
cb4e4f0 qa: isolate test database and add target guards
299ea44 docs(qa): open the QA hardening run — reference notes, bug ledger, blocked list, coverage matrix
```
