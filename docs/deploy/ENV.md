# Environment Variable Matrix (Private Beta)

> **Rule:** Set actual values ONLY in Vercel Project Settings -> Environment Variables (never commit `.env` or secret values). All examples below use placeholder `example.test`.

## 1. Shared Domain & Auth Core (`apps/accounts` & `apps/app`)

| Variable                  | Apps                     | Secret?    | Example / Default              | Notes                                                                                                                 |
| ------------------------- | ------------------------ | ---------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| `ROOT_DOMAIN`             | `web`, `accounts`, `app` | Config     | `example.test`                 | Primary registrable domain (bare domain, no `https://`). Derives `www`, `accounts`, `app` origins and Passkey `rpID`. |
| `NEXT_PUBLIC_ROOT_DOMAIN` | `web`, `accounts`, `app` | Public     | `example.test`                 | Exposed to client links (`Sign in`, `Open app`, `company/c/...` preview).                                             |
| `COOKIE_DOMAIN`           | `accounts`, `app`        | Config     | `.example.test`                | Shared parent domain for `indisoftpro.session_token` cookie (`HttpOnly; Secure; SameSite=Lax`).                       |
| `BETTER_AUTH_SECRET`      | `accounts`, `app`        | **Secret** | `openssl rand -hex 32`         | **MUST be identical** between `apps/accounts` and `apps/app` (>= 32 chars).                                           |
| `GOOGLE_CLIENT_ID`        | `accounts`, `app`        | Config     | `*.apps.googleusercontent.com` | Authorized redirect URI: `https://accounts.<ROOT_DOMAIN>/api/auth/callback/google`.                                   |
| `GOOGLE_CLIENT_SECRET`    | `accounts`, `app`        | **Secret** | From Google Cloud Console      | OAuth 2.0 client secret.                                                                                              |
| `RESEND_API_KEY`          | `accounts`, `app`        | **Secret** | `re_...`                       | Required for Email OTP delivery and alerts in production.                                                             |
| `AUTH_FROM_EMAIL`         | `accounts`, `app`        | Config     | `auth@example.test`            | Sender address on verified Resend domain.                                                                             |
| `RESEND_FROM_DOMAIN`      | `app`                    | Config     | `example.test`                 | Domain for invoice/billing transactional emails (`billing@<domain>`).                                                 |

## 2. Database (`apps/accounts`, `apps/app`, Migrations)

| Variable              | Apps / Tool                                       | Secret?    | Format / Purpose                                                                                                                                                                                                                               |
| --------------------- | ------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | `accounts`, `app`, `preflight`                    | **Secret** | Supavisor transaction pooler (`:6543`, `?sslmode=require` — do **not** add `?pgbouncer=true`) connecting as `<role>.<project-ref>` (e.g. `indisoftpro_app.<ref>` or `app.<ref>`, `NOBYPASSRLS`).                                               |
| `DATABASE_URL_DIRECT` | CLI only (`db:migrate:prod`, `db:seed:reference`) | **Secret** | Session-mode pooler (`postgres.<ref>@aws-0-<region>.pooler.supabase.com:5432?sslmode=require`, IPv4) or Direct host (`postgres@db.<ref>.supabase.co:5432?sslmode=require`, IPv6). Do **not** store in Vercel serverless runtime unless needed. |

## 3. Private Beta Gates & Hard Kill-Switches

| Variable                                              | Apps                     | Default       | Production Requirement                                                                         |
| ----------------------------------------------------- | ------------------------ | ------------- | ---------------------------------------------------------------------------------------------- |
| `SIGNUP_MODE`                                         | `accounts`, `app`        | `invite_only` | Keep `invite_only` during private beta.                                                        |
| `SIGNUP_ALLOWLIST`                                    | `accounts`, `app`        | _(empty)_     | Comma-separated allowlisted emails or `@domain`s (`founder@example.test,@beta-ca.in`).         |
| `DEMO_COMPANY_ENABLED`                                | `accounts`               | `false`       | Must stay `false` in production.                                                               |
| `SITE_INDEXING`                                       | `web`                    | `off`         | Keep `off` (emits `Disallow: /` + `X-Robots-Tag: noindex`) until public launch.                |
| `TRUST_CLOUDFLARE_PROXY`                              | `accounts`, `app`        | `0`           | Set `1` **only** if traffic passes through Cloudflare proxy (Orange cloud) in front of Vercel. |
| `HSTS_MAX_AGE`                                        | `web`, `accounts`, `app` | `300`         | Start at `300`s during verification; raise later only with `HSTS_INCLUDE_SUBDOMAINS=1`.        |
| `PROD_ENABLED`                                        | `app`                    | `false`       | Statutory portal live switch — must stay `false` until CA/CMA wet-ink sign-off.                |
| `EINVOICE_LIVE` / `EWAYBILL_LIVE` / `GST_FILING_LIVE` | `app`                    | `OFF`         | Must stay `OFF` until CA/CMA wet-ink sign-off.                                                 |

## 4. Forbidden in Production (Boot Fails Fast if Set)

Never set any of the following on Vercel Production:

- `QA_MODE`
- `QA_SESSION_SECRET`
- `QA_SESSION_ROUTE_ENABLED`
- `E2E_TEST_MODE`
- `ALLOW_DEV_ROUTES=true`
- `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER=true`

## 5. Cron & Optional Integrations (`apps/app`)

| Variable                                                   | Secret?             | Notes                                                                                                    |
| ---------------------------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------- |
| `CRON_SECRET`                                              | **Secret**          | `openssl rand -hex 32`; Vercel sends `Authorization: Bearer <CRON_SECRET>` to `/api/internal/jobs/tick`. |
| `JOB_RUNNER_SECRET`                                        | **Secret**          | Optional bearer secret for `/api/jobs/run`.                                                              |
| `GEMINI_API_KEY` / `OPENROUTER_API_KEY` / `NVIDIA_API_KEY` | **Secret**          | Optional AI providers (beta drafts only).                                                                |
| `CASHFREE_*` / `BILLING_ENABLED`                           | Config / **Secret** | Keep `BILLING_ENABLED=false` during private beta unless explicitly testing sandbox billing.              |
