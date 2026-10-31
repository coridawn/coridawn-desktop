# Phase 2 signed-in route baseline

Captured 2026-10-31 by the signed-in filesystem crawl against the isolated QA
apps. The crawl discovered 35 `page.tsx` files and visited each at desktop
(1440x900) and mobile (390x844), for 70 checks and 70 screenshots.

The checkout has no seeded demo company; the crawl created an empty QA company
through onboarding for each viewport. Four dynamic routes use intentionally
missing IDs/tokens and therefore return expected 404s; they are marked `404*`
below and are not classified as application route failures.

## Route results

`BUG-nnn` links each observed defect to its single source-of-truth entry in
[`BUGS.md`](./BUGS.md). A `404*` is the expected response to the synthetic
missing-record probe. All other routes returned 200 at both sizes.

| Source page                                                 | Desktop / mobile | Findings                                    |
| ----------------------------------------------------------- | ---------------: | ------------------------------------------- |
| `apps/accounts/src/app/logout/page.tsx`                     |        200 / 200 | BUG-019                                     |
| `apps/accounts/src/app/onboarding/page.tsx`                 |        200 / 200 | BUG-019, BUG-021                            |
| `apps/accounts/src/app/page.tsx`                            |        200 / 200 | BUG-019                                     |
| `apps/accounts/src/app/sign-in/page.tsx`                    |        200 / 200 | BUG-019                                     |
| `apps/app/src/app/(shell)/[module]/page.tsx`                |        200 / 200 | BUG-018, BUG-019, BUG-020, BUG-021          |
| `apps/app/src/app/(shell)/activity/page.tsx`                |        200 / 200 | BUG-018, BUG-019, BUG-020, BUG-022          |
| `apps/app/src/app/(shell)/assistant/[chatId]/page.tsx`      |      404* / 404* | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/assistant/page.tsx`               |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/automation/page.tsx`              |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/banking/page.tsx`                 |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/billing/page.tsx`                 |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/dashboard/page.tsx`               |        200 / 200 | BUG-018, BUG-019, BUG-020, BUG-022, BUG-023 |
| `apps/app/src/app/(shell)/gst/e-invoices/page.tsx`          |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/gst/page.tsx`                     |        200 / 200 | BUG-018, BUG-019, BUG-020, BUG-023          |
| `apps/app/src/app/(shell)/gst/rates/page.tsx`               |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/gst/settings/page.tsx`            |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/import/[jobId]/page.tsx`          |        200 / 200 | BUG-019, BUG-020                            |
| `apps/app/src/app/(shell)/items/[itemId]/page.tsx`          |      404* / 404* | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/items/page.tsx`                   |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/notifications/page.tsx`           |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/page.tsx`                         |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/parties/[accountId]/page.tsx`     |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/parties/page.tsx`                 |        200 / 200 | BUG-018, BUG-019, BUG-020, BUG-021          |
| `apps/app/src/app/(shell)/portfolio/page.tsx`               |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/reports/[report]/page.tsx`        |        200 / 200 | BUG-018, BUG-019, BUG-020, BUG-022          |
| `apps/app/src/app/(shell)/reports/ai/[reportId]/page.tsx`   |      404* / 404* | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/reports/ai/page.tsx`              |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/reports/page.tsx`                 |        200 / 200 | BUG-018, BUG-019, BUG-020, BUG-021, BUG-023 |
| `apps/app/src/app/(shell)/settings/[[...section]]/page.tsx` |        200 / 200 | BUG-018, BUG-019, BUG-020, BUG-021          |
| `apps/app/src/app/(shell)/stock/page.tsx`                   |        200 / 200 | BUG-018, BUG-019, BUG-020, BUG-023          |
| `apps/app/src/app/(shell)/vouchers/[id]/page.tsx`           |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/vouchers/new/page.tsx`            |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/(shell)/vouchers/page.tsx`                |        200 / 200 | BUG-018, BUG-019, BUG-020                   |
| `apps/app/src/app/dev/ui/page.tsx`                          |        200 / 200 | BUG-018, BUG-019, BUG-020, BUG-021, BUG-023 |
| `apps/app/src/app/share/report/[token]/page.tsx`            |      404* / 404* | BUG-018                                     |

## Findings by category

- **Axe:** 272 rule violations across 65 of 70 checks, covering 12 distinct
  rules. Per-rule occurrence counts and affected-node counts:

  | Axe rule                      | Occurrences | Affected nodes | Bug     |
  | ----------------------------- | ----------: | -------------: | ------- |
  | `color-contrast`              |          40 |            118 | BUG-019 |
  | `label-content-name-mismatch` |          29 |             87 | BUG-020 |
  | `region`                      |          32 |            240 | BUG-018 |
  | `landmark-main-is-top-level`  |          50 |             50 | BUG-018 |
  | `landmark-no-duplicate-main`  |          50 |             50 | BUG-018 |
  | `landmark-unique`             |          50 |             50 | BUG-018 |
  | `landmark-one-main`           |           2 |              2 | BUG-018 |
  | `heading-order`               |           2 |              2 | BUG-018 |
  | `button-name`                 |           6 |              6 | BUG-020 |
  | `label`                       |           2 |              4 | BUG-020 |
  | `empty-table-header`          |           6 |             12 | BUG-023 |
  | `scrollable-region-focusable` |           3 |              5 | BUG-023 |

- **Interactive names:** the crawl's name check found unnamed visible controls
  in 16 checks across assistant, banking, dashboard, GST rates, reports, AI
  reports, stock, and the UI showcase. Axe also found button-name and form-label
  violations (BUG-020).
- **Visible raw values:** 6 checks found `COMPANY_CREATED` on Activity or
  `this_month` on Dashboard and report-period screens (BUG-022).
- **Banned copy:** 18 occurrences across onboarding, the module fallback,
  parties, reports, settings, and the UI showcase: `ledger`, `voucher`,
  `narration`, `later phase`, and `soon` (BUG-021).
- **Layout/runtime:** no horizontal overflow, hydration warnings, React
  key/forwardRef warnings, page errors, or non-404 transport failures were
  observed. The 8 console/HTTP 404 observations are the four intentional
  missing-record probes above. The crawl separately recorded 439
  `net::ERR_ABORTED` request cancellations caused by route changes/prefetch;
  these are not treated as failed transport requests.
- **Logout regression:** the first crawl found the accounts app calling
  `localhost:3001` from its QA origin on port 3301. The QA gate now supplies
  the accounts origin to the Turbo build and hashes it as a build input. The
  latest crawl has no logout browser errors; the crawl asserts this route
  stays free of console, page, HTTP, and transport errors (BUG-017).

## Evidence and gate

- Per-route observations, including axe targets: [`crawl-results.json`](./evidence/baseline/crawl-results.json).
- Desktop/mobile screenshots: [`evidence/baseline/`](./evidence/baseline/).
- Pre-fix lint and logout findings: [`phase-2-initial-findings.txt`](./evidence/baseline/phase-2-initial-findings.txt).
- Full gate output: [`phase-2-gate.txt`](./evidence/baseline/phase-2-gate.txt).
- `pnpm gate` — **PASS**, 11/11 stages; 0 skipped, 0 todo, 0 placeholders.
- The signed-in route crawl passed with 35 routes and 70 checks. The QA
  database was already running; no reset was performed for Phase 2.
