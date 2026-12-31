# Coridawn / Coridawn Ecosystem Architecture (`LAYOUT = B`)

## 1. Repository Map

| GitHub Repository (`coridawn/*`)              | Role                                                                                                                           | Vercel Project (Team `coridawn`)                        | Vercel Root Directory | Production Host                 |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- | --------------------- | ------------------------------- |
| `coridawn/coridawn-desktop`                   | Main accounting monorepo (`apps/app`, `apps/accounts`, `apps/tally-bridge`, all `packages/*`, `scripts/`, `docs/`, `content/`) | `coridawn-desktop` (`prj_ic9z9OC6xpAeC6p6WWIh9jkmZnBK`) | `apps/app`            | `https://app.coridawn.com`      |
| `coridawn/coridawn-desktop` (`apps/accounts`) | Authentication, sign-up/onboarding, organization switcher & Handoff                                                            | `coridawn-auth` (`prj_i18JVlJWDPW1e43fguCIqvHn5AXO`)    | `apps/accounts`       | `https://accounts.coridawn.com` |
| `coridawn/coridawn-website`                   | Standalone public marketing site, `/privacy`, `/terms`, `/security`, `/contact`, `/api/health`                                 | `coridawn-website` (`prj_yuuDvJtM7ZVA5AKQ1ubclIxLi2AN`) | `""` (repo root)      | `https://www.coridawn.com`      |

Archive reference repo (unmodified base history): `tanishq-xin/isp`.

---

## 2. Shared Cross-Service Contracts

1. **Auth Session Cookie (`coridawn-auth` <-> `coridawn-desktop`):**
   - `BETTER_AUTH_SECRET`: `>= 32` characters, **identical** on `coridawn-auth` and `coridawn-desktop`.
   - `COOKIE_DOMAIN`: `.coridawn.com` in production (`HttpOnly; Secure; SameSite=Lax`); host-only on `localhost`.
   - `cookiePrefix`: `"coridawn"` (`packages/auth/src/auth.ts`) -> `indisoftpro.session_token`.
   - `cookieCache.enabled = false`; session includes `activeCompanyId`; DB-backed rate limiting (`schema.rateLimit`).
2. **Database Schema & Tenancy:**
   - Single PostgreSQL database (Supabase) with Drizzle migrations (`packages/db/drizzle` + `packages/db/migrations`, 73 lane migrations).
   - Migrations live **only** in `coridawn-desktop`. Runtime uses `DATABASE_URL` (transaction pooler `:6543`, no `?pgbouncer=true`, least-privilege `NOBYPASSRLS` role). Migrations use `DATABASE_URL_DIRECT` (`:5432` direct IPv6 or session-mode pooler).
3. **Origin & URL Resolution:**
   - `ROOT_DOMAIN=coridawn.com`, `URL_SCHEME=https` -> canonical `WWW_URL`, `ACCOUNTS_URL`, `APP_URL`.
   - Open-redirect validation via `@coridawn/config/urls` `validateReturnTo()` + Better Auth `getTrustedAuthOrigins()`.
4. **Statutory Safety Switches:**
   - `PROD_ENABLED=false`, `EINVOICE_LIVE=OFF`, `EWAYBILL_LIVE=OFF`, `GST_FILING_LIVE=OFF` remain disabled across all services until human CA/CMA sign-off.

---

## 3. Environment Matrix (Production Scope — Names Only)

| Variable Group                 | Variable Names                                                                                                                                                                                                                    | `coridawn-website` | `coridawn-auth`                     | `coridawn-desktop`                                                   |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ----------------------------------- | -------------------------------------------------------------------- |
| **Domain & URLs**              | `ROOT_DOMAIN`, `NEXT_PUBLIC_ROOT_DOMAIN`, `URL_SCHEME`, `WWW_URL`, `ACCOUNTS_URL`, `APP_URL`, `NEXT_PUBLIC_WWW_URL`, `NEXT_PUBLIC_ACCOUNTS_URL`, `NEXT_PUBLIC_APP_URL`, `SITE_INDEXING`, `EXTRA_ALLOWED_HOSTS`, `TRUSTED_ORIGINS` | Required           | Required                            | Required                                                             |
| **Security Headers**           | `HSTS_MAX_AGE`, `HSTS_INCLUDE_SUBDOMAINS`, `HSTS_PRELOAD`, `TRUST_CLOUDFLARE_PROXY`                                                                                                                                               | Required           | Required                            | Required                                                             |
| **Auth & Cookies**             | `BETTER_AUTH_SECRET`, `COOKIE_DOMAIN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SIGNUP_MODE`, `SIGNUP_ALLOWLIST`                                                                                                              | —                  | Required (must match desktop)       | Required (must match auth)                                           |
| **Database**                   | `DATABASE_URL`, `DATABASE_URL_DIRECT`                                                                                                                                                                                             | —                  | `DATABASE_URL`                      | `DATABASE_URL` (+ `DATABASE_URL_DIRECT` for CLI migrate)             |
| **Transactional Email**        | `RESEND_API_KEY`, `AUTH_FROM_EMAIL`, `RESEND_FROM_DOMAIN`                                                                                                                                                                         | —                  | Required                            | Required                                                             |
| **Jobs / Cron / AI / Billing** | `CRON_SECRET`, `JOB_RUNNER_SECRET`, `INTERNAL_API_SECRET`, `GEMINI_API_KEY`, `NVIDIA_API_KEY`, `OPENROUTER_API_KEY`, `BILLING_ENABLED`, `NEXT_PUBLIC_BILLING_ENABLED`, `CASHFREE_*`, `QSTASH_*`, `SANDBOX_*`                      | —                  | Optional AI/Billing flags (`false`) | Required (`CRON_SECRET`, `JOB_RUNNER_SECRET`), Optional Integrations |
| **Beta Safety**                | `DEMO_COMPANY_ENABLED`, `ALLOW_DEV_ROUTES`, `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER`, `PROD_ENABLED`, `EINVOICE_LIVE`, `EWAYBILL_LIVE`, `GST_FILING_LIVE`                                                                               | —                  | Required (`false` / `OFF`)          | Required (`false` / `OFF`)                                           |

---

## 4. Release Order & Rollback Procedure

### Safe Release Order

1. **Schema Migration (if any):** Run `pnpm prod:readiness` -> `PROD_MIGRATE=1 pnpm db:migrate:prod` -> `pnpm db:seed:reference` from `coridawn-desktop` against `DATABASE_URL_DIRECT`. (Additive migrations only — must remain backward-compatible with currently deployed code).
2. **Auth (`coridawn-auth`):** Deploy `apps/accounts` so session schema/hook changes match the DB first.
3. **App (`coridawn-desktop`):** Deploy `apps/app` immediately after `coridawn-auth`.
4. **Website (`coridawn-website`):** Deploy `apps/web` (stateless; independent cadence safe unless canonical URLs change).
5. **Post-Release Verification:** Run `node scripts/smoke-live.mjs --root coridawn.com`.

### Rollback Procedure

- **Application Rollback (no destructive DB changes):** In Vercel (`coridawn-desktop`, `coridawn-auth`, `coridawn-website`), use **Instant Rollback** to the previous known-good production deployment, or revert the PR via `git revert` on `main`.
- **Auth Secret Rotation:** Never rotate `BETTER_AUTH_SECRET` on one service alone — update `coridawn-auth` and `coridawn-desktop` together and redeploy both simultaneously.
- **Database Rollback:** Forward-fix migrations only (`packages/db/migrations` are additive; never drop/rewrite ledger or tax history rows in production).
