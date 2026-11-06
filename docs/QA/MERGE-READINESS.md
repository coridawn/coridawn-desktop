# Merge Readiness Document: `qa-hardening` Branch

This document prepares branch `qa-hardening` for merge into `integration` / `main`.

---

## 1. Git Metadata

- **Base Branch:** `integration`
- **Merge-Base Commit:** `7c93aeb8e0c8c123a2acfd99e0baec6e22f10c04`
- **Latest Commit:** `b794a62bdf1b8c33cba04ac08af360490bb5381a` (plus closeout commits)
- **Branch Protection Compliance:**
  - Branch has not been pushed to remote (`isp/qa-hardening` tracking unmodified).
  - No destructive commands executed outside `.qa/` and build artifacts.
  - No production database touched; all runs executed against isolated Docker PostgreSQL 17 `hisab_qa`.
  - Zero secrets printed or committed (variable NAMES only).

---

## 2. Shared Files & UI Touchpoints

The parallel UI/UX agent may touch these shared locations; review for merge conflicts:

### Packages & Config

- `packages/ui/src/tokens/index.ts`
- `packages/ui/src/components/ui/icons.tsx`
- `packages/ui/src/components/ui/data-grid.tsx`
- `packages/ui/src/components/data-grid/**`
- `packages/config/src/env.ts` (added boot env validator)
- `package.json`, `pnpm-lock.yaml`, `turbo.json`

### Applications

- `apps/accounts/src/app/error.tsx` (added root error boundary with "Copy details" and request ID)
- `apps/accounts/src/app/onboarding/**`
- `apps/accounts/src/app/sign-in/**`
- `apps/app/src/app/error.tsx` (added root error boundary with "Copy details" and request ID)
- `apps/app/src/app/(shell)/**` (actions and pages)
- `apps/app/src/components/shell/ai-panel.tsx` (static panel preserved; UI agent owns wiring)

### Core Kernel & Services

- `packages/kernel/src/migration/commit.ts` (DATA-01 fix: debit-negative convention normalization & negative quantity quarantine)
- `packages/services/src/stock/valuation.ts`

---

## 3. Database Migrations Added

### Drizzle Migrations (`packages/db/drizzle/`)

1. `0015_numbering_sequence_fiscal_year.sql` — Scopes auto-numbering sequences to fiscal years.
2. `0016_pair_claim_rate_limit.sql` — PostgreSQL stored procedure `consume_pair_claim_rate_limit` for onboarding bridge.
3. `0017_pair_claim_rate_limit_gc.sql` — Rate-limit bucket garbage collection.
4. `0018_auth_rate_limit.sql` — Better Auth rate-limiting schema table (`auth_rate_limit`).
5. `0019_auth_rate_limit_id.sql` — Primary key ID column on `auth_rate_limit`.

### Lane Migrations (`packages/db/migrations/`)

1. `202611011000_lane-d-ai_hosted-usage.sql` — AI hosted usage tracking table with RLS.
2. `202611021000_lane-f-bank-match_reversal.sql` — Bank match reversal audit support.
3. `202611021200_lane-g-perf_accounting-indexes.sql` — Performance accounting indices for voucher line reporting.

---

## 4. Environment Variables & Ports

### Ports Used

- `54340` — PostgreSQL 17 listener for dedicated `hisab_qa` container.
- `3300` — Production build of `@indisoftpro/app` (`next start --port 3300`).
- `3301` — Production build of `@indisoftpro/accounts` (`next start --port 3301`).

### Environment Variable NAMES

- `DATABASE_URL` — Format: `postgres://hisab_qa:<pass>@127.0.0.1:54340/hisab_qa`
- `APP_URL`, `ACCOUNTS_URL` — `http://localhost:3300`, `http://localhost:3301`
- `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_ACCOUNTS_URL`
- `BETTER_AUTH_SECRET`, `COOKIE_DOMAIN`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (production only; test harness bypasses in QA mode)
- `GEMINI_API_KEY`, `GEMINI_MODEL`
- `RESEND_API_KEY`, `REMINDER_FROM_EMAIL`
- `QSTASH_URL`, `QSTASH_TOKEN`, `QSTASH_CURRENT_SIGNING_KEY`
- `JOB_RUNNER_SECRET`, `JOB_RUNNER_URL`, `JOB_RUNNER_DATABASE_URL`
- `QA_MODE`, `QA_PORT`, `QA_SESSION_SECRET`, `QA_SESSION_ROUTE_ENABLED`, `ENABLE_DEV_UI`

---

## 5. Verification Commands

### Full Honest Gate (No Cache, Whole-Repo Checks)

```bash
node scripts/gate.mjs --no-cache
```

Executes:

1. `prettier --check .` (across all repo files)
2. Dependency sanity
3. `turbo run typecheck` (all 13 packages)
4. `turbo run lint` (all 13 packages)
5. `turbo run test:unit`
6. `turbo run test:db`
7. `turbo run test:tenancy`
8. `turbo run build` (Next.js production build for accounts and app)
9. Playwright smoke e2e
10. Playwright route crawl e2e (36 routes x 3 viewports = 108 runs)
11. Skipped tests audit (0 skipped, 0 known-red)

### QA Doctor Check

```bash
pnpm qa:doctor
```

Verifies Node, pnpm, Docker, ports 3000/3001/3200/3231/3300/3301/54340, DB connectivity, Chromium, migrations, and 56/56 tables with ENABLE + FORCE RLS.

---

## 6. Playwright E2E Suite & UI Roles Asserted

1. `apps/app/e2e/smoke.spec.ts`
   - Heading: "Sign in", "Sign in to Indisoftpro"
   - Button: "Continue with Google"
2. `apps/app/e2e/route-crawl.spec.ts`
   - Unauthenticated redirect assertion to accounts domain sign-in.
3. `apps/app/e2e/qa/crawl-signed-in.spec.ts`
   - Signed-in crawl across all 36 routes (desktop, tablet, mobile).
   - Assertions: no horizontal overflow, zero raw values (`undefined`, `NaN`, `[object Object]`), no banned accounting jargon (`ledger`, `voucher`, `coming soon`), axe-core WCAG 2.2 AA.
4. `apps/app/e2e/qa/sign-in-harness.spec.ts`
   - Better Auth test session creation, cookie domain verification, tenant switching.
5. `apps/app/e2e/qa/items.spec.ts`
   - Roles/Buttons: "Units, godowns and groups", "Add item", "Count stock", "Transfer"
   - Text/Labels: "In hand", "Stock value", "Average rate", "Below reorder level"
   - Regression DATA-01: debit-negative opening values normalize to positive absolute value and quarantine negative quantity.
6. `apps/app/e2e/qa/parties.spec.ts`
   - Roles/Buttons: "New party", "Add customer", "Add supplier"
   - Text: "Receivables", "Payables", party statements.
7. `apps/app/e2e/qa/masters.spec.ts`
   - Roles/Buttons: "New account", "New group"
   - Text: "Assets", "Liabilities", "Income", "Expenses", Chart of Accounts.
8. `apps/app/e2e/qa/transactions.spec.ts`
   - Roles/Buttons: "Entries", "New sales invoice", "New payment", "Post entry"
   - Line items, tax lines, bill allocations.
9. `apps/app/e2e/qa/reports.spec.ts`
   - Roles: "Balance sheet", "Profit and loss", "Trial balance", "Day book", "Stock summary"
   - Button: "Export CSV", "Download XLSX".
10. `apps/app/e2e/qa/gst-einvoice.spec.ts`
    - Roles: "GST & e-invoices", "Invoice queue"
    - Badges/Text: "MOCK", "Generate IRN", "Cancel e-invoice", "The company GSTIN is missing".
11. `apps/app/e2e/qa/gst-rates.spec.ts`
    - Roles: "GST rates", "Owner-entered presets", "Check with your accountant".
12. `apps/app/e2e/qa/bank-import.spec.ts` & `bank-category.spec.ts`
    - Roles: "Banking", "Import statement", "Create rule", "Match transaction", "Matched", "Unmatched".
13. `apps/app/e2e/qa/tally-import.spec.ts`
    - Roles: "Import Centre", "Needs review", "Start import", "Run import again", "Tie-out against Tally", "matched".
14. `apps/app/e2e/qa/exports.spec.ts`
    - CSV formula injection escaping (`=`, `+`, `-`, `@`) and print media stylesheets.
15. `apps/app/e2e/qa/ai-consent.spec.ts` & `ai-panel.spec.ts`
    - Roles: "AI Assistant", "Ask AI", "Enable hosted model", consent gate, draft creation.
16. `apps/app/e2e/qa/jobs.spec.ts`
    - Roles: "Automation", "Scheduled jobs", runner authorization.
17. `apps/app/e2e/qa/notices.spec.ts`
    - Roles: "Notifications", "Mark as read".
18. `apps/app/e2e/qa/stranger-test.spec.ts`
    - Multi-tenant boundary isolation, 403 Forbidden / TenantBlocked checks.
19. `apps/app/e2e/qa/security-headers.spec.ts` & `security-injection.spec.ts`
    - Security headers (CSP, HSTS, X-Content-Type-Options) and input sanitization.
20. `apps/accounts/src/__tests__/e2e/onboarding.spec.ts`
    - Heading: "Let's get your business set up", "Review and finish"
    - Form inputs: legal name, GSTIN, fiscal year.
21. `apps/accounts/src/__tests__/e2e/onboarding-bridge.spec.ts`
    - Pairing flow, IP-based rate limiting (429 Retry-After), Better Auth rate limit persistence.
22. `apps/accounts/src/__tests__/e2e/onboarding-files.spec.ts` & `onboarding-logo.spec.ts`
    - File upload handling, XML staging, logo image uploads.
23. `apps/accounts/src/__tests__/e2e/redirect-matrix.spec.ts`
    - Redirection matrix between accounts and app domains.
