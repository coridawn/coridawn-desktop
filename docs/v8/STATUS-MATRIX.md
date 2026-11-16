# IndiSoftPro v8 — Route & Feature Audit Matrix

Generated from production build signed-in crawl (44 routes × 3 viewports: 1440×900, 768×1024, 390×844).

| Route Source | Desktop 1440 | Mobile 390 | HTTP/Console Errors | Overflow | Axe Violations | Status |
|---|---|---|---|---|---|---|
| `apps/accounts/src/app/logout/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 1 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/accounts/src/app/onboarding/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 0 (0 serious/crit) | OK (VERIFIED-SANDBOX) |
| `apps/accounts/src/app/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 0 (0 serious/crit) | OK (VERIFIED-SANDBOX) |
| `apps/accounts/src/app/sign-in/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 0 (0 serious/crit) | OK (VERIFIED-SANDBOX) |
| `apps/app/src/app/(shell)/[module]/page.tsx` | HTTP 404 | HTTP 404 | 6 | No | 3 (1 serious/crit) | BROKEN (Errors) |
| `apps/app/src/app/(shell)/accounts/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/activity/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/assistant/[chatId]/page.tsx` | HTTP 404 | HTTP 404 | 6 | No | 2 (1 serious/crit) | BROKEN (Errors) |
| `apps/app/src/app/(shell)/assistant/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 13 (3 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/automation/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 19 (6 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/banking/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 16 (6 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/billing/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 5 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/billing/plans/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 16 (6 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/books/accounts/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/dashboard/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 15 (2 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/gst/e-invoices/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/gst/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 12 (2 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/gst/rates/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/gst/settings/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/import/[jobId]/page.tsx` | HTTP 404 | HTTP 404 | 6 | No | 2 (1 serious/crit) | BROKEN (Errors) |
| `apps/app/src/app/(shell)/items/[itemId]/page.tsx` | HTTP 404 | HTTP 404 | 6 | No | 2 (1 serious/crit) | BROKEN (Errors) |
| `apps/app/src/app/(shell)/items/new/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 22 (9 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/items/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 22 (6 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/money/chart-of-accounts/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/notifications/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/parties/[accountId]/page.tsx` | HTTP 404 | HTTP 404 | 6 | No | 2 (1 serious/crit) | BROKEN (Errors) |
| `apps/app/src/app/(shell)/parties/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 19 (6 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/portfolio/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/reports/[report]/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/reports/ai/[reportId]/page.tsx` | HTTP 404 | HTTP 404 | 6 | No | 2 (1 serious/crit) | BROKEN (Errors) |
| `apps/app/src/app/(shell)/reports/ai/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 14 (4 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/reports/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 14 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/settings/[[...section]]/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/stock/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 15 (5 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/vouchers/[id]/page.tsx` | HTTP 404 | HTTP 404 | 6 | No | 2 (1 serious/crit) | BROKEN (Errors) |
| `apps/app/src/app/(shell)/vouchers/[id]/print/page.tsx` | HTTP 404 | HTTP 404 | 6 | No | 2 (1 serious/crit) | BROKEN (Errors) |
| `apps/app/src/app/(shell)/vouchers/new/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 11 (1 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/(shell)/vouchers/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 22 (6 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/dev/icons/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 2 (2 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/dev/ui/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 24 (11 serious/crit) | NEEDS-FIX (Layout/A11y) |
| `apps/app/src/app/onboarding/page.tsx` | HTTP 200 | HTTP 200 | 0 | No | 0 (0 serious/crit) | OK (VERIFIED-SANDBOX) |
| `apps/app/src/app/pay/[token]/page.tsx` | HTTP 404 | HTTP 404 | 6 | No | 6 (0 serious/crit) | BROKEN (Errors) |
| `apps/app/src/app/share/report/[token]/page.tsx` | HTTP 404 | HTTP 404 | 6 | No | 6 (0 serious/crit) | BROKEN (Errors) |

## Baseline Summary
- Total crawled routes: 44
- Routes with runtime/HTTP errors: 10
- Routes with layout overflow or serious/critical Axe findings: 30

## Pre-Resolved in v8 Batch 1 (`045139cc`)
- `D-12`..`D-16` + Gemini Primary + `shadcn/ui` AI Elements overhaul (`VERIFIED-E2E` against production build via `apps/app/e2e/assistant.spec.ts` 4/4 passed).
