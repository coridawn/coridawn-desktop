# Indisoftpro Production Security Architecture & Audit (`Phase 9`)

## 1. Authentication & Cross-App Session Boundary

- **Session Provider**: Better Auth (`packages/auth/src/auth.ts`, `packages/auth/src/config.ts`) running under `apps/accounts` (`/api/auth/[...all]`).
- **Domain Separation**:
  - `apps/accounts` (`ACCOUNTS_ORIGIN` / `NEXT_PUBLIC_ACCOUNTS_URL`) handles login (`sign-in` via 6-digit Email OTP + WebAuthn Passkeys + Google OAuth), `/enroll-passkey`, `/account`, `/onboarding`, and `/logout`.
  - `apps/app` (`APP_ORIGIN` / `NEXT_PUBLIC_APP_URL`) checks sessions in `apps/app/src/proxy.ts` via `getActiveSessionFromHeaders(request.headers)`.
- **Security Headers & Cache Control**:
  - `apps/app/next.config.ts` applies `Content-Security-Policy: base-uri 'self'; object-src 'none'; frame-ancestors 'none'`, `Permissions-Policy: camera=(), geolocation=(), microphone=()`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `poweredByHeader: false`, and HSTS on `VERCEL === "1"`.
  - `apps/app/src/proxy.ts` stamps `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate` and `Pragma: no-cache` on authenticated responses.
  - Multi-tab logout synchronization revokes DB sessions server-side and notifies open tabs via `BroadcastChannel("isp_auth_channel")`, `storage` fallback, and `pageshow` bfcache checks.
- **CSRF / Origin Validation**:
  - `packages/auth/src/csrf.ts` (`assertSameOriginRequest`) validates `Origin` and `Referer` against `getAllowedOrigins()` and rejects cross-site `Sec-Fetch-Site` headers.
- **Open Redirect Protection**:
  - Return targets (`return_to` / `next`) validate origin and disallow protocol-relative (`//evil.example`) or arbitrary external hosts, falling back cleanly to default app routes.

## 2. Multi-Tenant & Role-Based Access Control (RLS)

- **URL-Wins Tenant Resolution**: Company-scoped URLs (`/c/{companyHandle}/...`) rewrite inside `apps/app/src/proxy.ts` with `x-isp-company-handle`; unrecognised or unauthorised handles return HTTP `404` rather than `403` to block workspace enumeration. Renamed handles stored in `company.previous_handles` return `308`.
- **Database Enforcement (`FORCE ROW LEVEL SECURITY`)**:
  - Every tenant transaction enters via `withTenantTx` (`packages/db/src/index.ts`), setting `app.company_id` and `app.user_id` for PostgreSQL RLS policies.
  - Phase 7 (`notification_event`, `notification`, `notification_preference`, `notification_delivery`) and Phase 8 (`dashboard_layout`, `dashboard_custom_card`, `saved_report`, `report_studio_audit`) enforce `FORCE ROW LEVEL SECURITY` scoped on `app.company_id` (plus `app.user_id` on user layouts and private notifications).
- **Non-Superuser App Role**:
  - Runtime reporting views (`reporting.rpt_vouchers`, `rpt_ledger_entries`, `rpt_invoices`, `rpt_bills`, `rpt_parties`, `rpt_items_stock`, `rpt_cost_centres`, `rpt_budgets`) filter strictly by `company_id = NULLIF(current_setting('app.company_id', true), '')::uuid` and are granted read-only to the non-superuser `app` / `indisoftpro_app` role without `BYPASSRLS`.

## 3. Report Studio Guarded Read-Only SQL (`Scale`)

`packages/services/src/reports/studio.ts` enforces defence-in-depth before executing any SQL in Studio or saving SQL reports:

1. **Entitlement Check**: `requireFeature(scope.companyId, "sql_report_studio")` denies non-Scale (and non-demo) companies.
2. **Static SQL Validator (`validateGuardedSql`)**:
   - Rejects multi-statement queries (`;`), line (`--`) and block (`/* */`) comments, string-bypass attempts, and dangerous keywords (`INSERT`, `UPDATE`, `DELETE`, `DROP`, `ALTER`, `TRUNCATE`, `CREATE`, `COPY`, `SET`, `DO`, `pg_sleep`, `set_config`, `current_setting`, `dblink`, `pg_catalog`, `information_schema`, etc.).
   - Allows only single `SELECT` or `WITH` CTE statements querying from the 8 curated `reporting.rpt_*` views.
3. **Database Execution Sandbox**:
   - Runs under `getSafeReadSqlClient()` (`app` non-superuser role) inside `withTenantTx` with `SET TRANSACTION READ ONLY`, `SET LOCAL statement_timeout = '5000ms'`, and `SET LOCAL search_path = reporting, public`.
   - Executes `EXPLAIN (FORMAT JSON)` first and rejects queries exceeding `MAX_EXPLAIN_COST = 250_000`.
   - Wraps result sets in `LIMIT 500` (`MAX_SQL_ROWS`).
4. **Audit Trail**: Every Visual, Guarded SQL, and Custom Card execution logs query text, row count, duration, and rejection/error status to `report_studio_audit`.

## 4. Production Lockdown of Dev, QA & Demo Affordances

- **Dev Routes**: `apps/app/src/proxy.ts` and route pages (`apps/app/src/app/dev/ui/page.tsx`, `apps/app/src/app/dev/icons/page.tsx`) return HTTP `404` when `NODE_ENV === "production"`.
- **Demo Switcher & Sign-In Links**: `isDemoPersonaSwitcherEnabled()` (`packages/auth/src/demo-session.ts`) requires both `NODE_ENV !== "production"` and `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER === "true"`. All `/api/demo/*` endpoints return `403`, and `apps/accounts` omits Local Demo Workspaces links in production builds.
- **QA Session Route**: `apps/app/next.config.ts` disables the `/api/_qa/session` rewrite when `NODE_ENV === "production"` or `QA_MODE !== "1"`, verified by `pnpm qa:bundle-check` (`scripts/qa-bundle-check.mjs`).

## 5. Financial, Webhook & Export Integrity

- **Money Precision**: Monetary arithmetic uses PostgreSQL `numeric(18,2)` and `decimal.js` (no floating-point math for financial totals or voucher postings).
- **Double-Entry Kernel**: All accounting postings run strictly through `packages/kernel` inside atomic transactions (`createAndPostVoucher`, `postVoucher`); AI tools remain draft/suggestion-only.
- **Cashfree Webhook Hardening (`packages/services/src/billing/provider.ts`, `webhook.ts`)**: Verifies HMAC SHA-256 webhook signature (`timestamp + rawBody`) with constant-time `crypto.timingSafeEqual` and rejects stale timestamps outside a 5-minute (`300s`) replay window.
- **CSV Formula Injection Prevention**: Exported reports and Report Studio CSV downloads sanitize every cell via `sanitizeCsvCell` (`@indisoftpro/ui/components/data-grid`).
- **Removed Developer API Settings**: Legacy `/settings/developer` routes and sidebar items remain removed (`404`).
