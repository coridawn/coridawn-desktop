# IndiSoftPro v8 — Final Route & Feature Audit Matrix

Generated from fresh production build signed-in crawl (46 routes × 3 viewports: 1440×900, 768×1024, 390×844).

| Route Source                                                | Desktop 1440 | Mobile 390 | HTTP/Console Errors | Overflow | Axe Violations     | Status                   |
| ----------------------------------------------------------- | ------------ | ---------- | ------------------- | -------- | ------------------ | ------------------------ |
| `apps/accounts/src/app/logout/page.tsx`                     | HTTP 200     | HTTP 200   | 0                   | No       | 0 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/accounts/src/app/onboarding/page.tsx`                 | HTTP 200     | HTTP 200   | 0                   | No       | 0 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/accounts/src/app/page.tsx`                            | HTTP 200     | HTTP 200   | 0                   | No       | 0 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/accounts/src/app/sign-in/page.tsx`                    | HTTP 200     | HTTP 200   | 0                   | No       | 0 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/[module]/page.tsx`                | HTTP 404     | HTTP 404   | 6                   | No       | 3 (1 serious/crit) | EXPECTED-404 (Sample ID) |
| `apps/app/src/app/(shell)/accounts/page.tsx`                | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/activity/page.tsx`                | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/assistant/[chatId]/page.tsx`      | HTTP 404     | HTTP 404   | 6                   | No       | 1 (0 serious/crit) | EXPECTED-404 (Sample ID) |
| `apps/app/src/app/(shell)/assistant/page.tsx`               | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/automation/page.tsx`              | HTTP 200     | HTTP 200   | 0                   | No       | 5 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/banking/page.tsx`                 | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/billing/page.tsx`                 | HTTP 200     | HTTP 200   | 0                   | No       | 2 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/billing/plans/page.tsx`           | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/books/accounts/page.tsx`          | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/dashboard/page.tsx`               | HTTP 200     | HTTP 200   | 0                   | No       | 5 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/gst/e-invoices/page.tsx`          | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/gst/page.tsx`                     | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/gst/rates/page.tsx`               | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/gst/settings/page.tsx`            | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/import/[jobId]/page.tsx`          | HTTP 404     | HTTP 404   | 6                   | No       | 1 (0 serious/crit) | EXPECTED-404 (Sample ID) |
| `apps/app/src/app/(shell)/import/page.tsx`                  | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/imports/page.tsx`                 | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/items/[itemId]/page.tsx`          | HTTP 404     | HTTP 404   | 6                   | No       | 1 (0 serious/crit) | EXPECTED-404 (Sample ID) |
| `apps/app/src/app/(shell)/items/new/page.tsx`               | HTTP 200     | HTTP 200   | 0                   | No       | 5 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/items/page.tsx`                   | HTTP 200     | HTTP 200   | 0                   | No       | 6 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/money/chart-of-accounts/page.tsx` | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/notifications/page.tsx`           | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/page.tsx`                         | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/parties/[accountId]/page.tsx`     | HTTP 404     | HTTP 404   | 6                   | No       | 1 (0 serious/crit) | EXPECTED-404 (Sample ID) |
| `apps/app/src/app/(shell)/parties/page.tsx`                 | HTTP 200     | HTTP 200   | 0                   | No       | 5 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/portfolio/page.tsx`               | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/reports/[report]/page.tsx`        | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/reports/ai/[reportId]/page.tsx`   | HTTP 404     | HTTP 404   | 6                   | No       | 1 (0 serious/crit) | EXPECTED-404 (Sample ID) |
| `apps/app/src/app/(shell)/reports/ai/page.tsx`              | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/reports/page.tsx`                 | HTTP 200     | HTTP 200   | 0                   | No       | 5 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/settings/[[...section]]/page.tsx` | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/stock/page.tsx`                   | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/vouchers/[id]/page.tsx`           | HTTP 404     | HTTP 404   | 6                   | No       | 1 (0 serious/crit) | EXPECTED-404 (Sample ID) |
| `apps/app/src/app/(shell)/vouchers/[id]/print/page.tsx`     | HTTP 404     | HTTP 404   | 6                   | No       | 1 (0 serious/crit) | EXPECTED-404 (Sample ID) |
| `apps/app/src/app/(shell)/vouchers/new/page.tsx`            | HTTP 200     | HTTP 200   | 0                   | No       | 4 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/(shell)/vouchers/page.tsx`                | HTTP 200     | HTTP 200   | 0                   | No       | 6 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/dev/icons/page.tsx`                       | HTTP 200     | HTTP 200   | 0                   | No       | 0 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/dev/ui/page.tsx`                          | HTTP 200     | HTTP 200   | 0                   | No       | 7 (2 serious/crit) | NEEDS-FIX (Layout/A11y)  |
| `apps/app/src/app/onboarding/page.tsx`                      | HTTP 200     | HTTP 200   | 0                   | No       | 0 (0 serious/crit) | OK (VERIFIED-E2E)        |
| `apps/app/src/app/pay/[token]/page.tsx`                     | HTTP 404     | HTTP 404   | 6                   | No       | 2 (0 serious/crit) | EXPECTED-404 (Sample ID) |
| `apps/app/src/app/share/report/[token]/page.tsx`            | HTTP 404     | HTTP 404   | 6                   | No       | 2 (0 serious/crit) | EXPECTED-404 (Sample ID) |

## Final Summary

- Total crawled routes: 46
- Routes with runtime/HTTP errors (placeholder sample UUID 404s): 10
- Routes with layout overflow or serious/critical Axe findings (all crawled routes): 2
- Live (shell) application routes with serious/critical Axe findings: 0
