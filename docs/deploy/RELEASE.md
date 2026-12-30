# Private Beta Release Runbook (Vercel Hobby Plan)

Target setup: **3 separate Vercel projects** in the **`coridawn`** team from this single GitHub repository (`tanishq-xin/isp`), **Mumbai (`bom1`)** region, Node **`22`** (`.nvmrc`).

## 1. Pre-Deploy Database Gate (Owner Terminal)

1. Provision Supabase Postgres (`ap-south-1` Mumbai).
2. Run [`sql/create-app-role.sql`](./sql/create-app-role.sql) in Supabase SQL Editor and rotate password on `indisoftpro_app`.
3. Apply migrations using **Session-Mode Pooler (`:5432`, IPv4)** or **Direct (`:5432`, IPv6)** — never `:6543` or `?pgbouncer=true`:
   ```bash
   PROD_MIGRATE=YES DATABASE_URL_DIRECT="postgresql://postgres.<REF>:<PASS>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require" \
     pnpm db:migrate:prod -- --confirm-host aws-0-ap-south-1.pooler.supabase.com
   ```
4. Seed global reference data (`gst_state` incl. code `99` + `hsn_sac_master` — zero demo companies/users):
   ```bash
   DATABASE_URL_DIRECT="postgresql://postgres.<REF>:<PASS>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require" \
     pnpm db:seed:reference
   ```
5. Verify runtime pooler role (`indisoftpro_app` on `:6543` without `?pgbouncer=true`):
   ```bash
   DATABASE_URL="postgresql://indisoftpro_app.<REF>:<APP_PASS>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require" \
     node scripts/db-prod-preflight.mjs
   ```

## 2. Create the 3 Vercel Projects (Vercel Dashboard — Hobby Plan)

Create 3 projects pointing to `tanishq-xin/isp`, production branch **`main`**:

1. **`indisoftpro-web`** -> Root Directory: `apps/web`
2. **`indisoftpro-accounts`** -> Root Directory: `apps/accounts`
3. **`indisoftpro-app`** -> Root Directory: `apps/app`

Vercel automatically reads each app's `vercel.json` (`installCommand`, `buildCommand`, `ignoreCommand`, `regions: ["bom1"]`, `maxDuration: 60`).

### Set Environment Variables (see [`ENV.md`](./ENV.md))

- Copy keys from [`.env.production.example`](../../.env.production.example) replacing `example.test` with your real `ROOT_DOMAIN`.
- Ensure **`BETTER_AUTH_SECRET`** and **`COOKIE_DOMAIN`** match **identically** between `indisoftpro-accounts` and `indisoftpro-app`.
- Keep `SIGNUP_MODE=invite_only`, add initial testers to `SIGNUP_ALLOWLIST`, `DEMO_COMPANY_ENABLED=false`, `SITE_INDEXING=off`, `PROD_ENABLED=false`.
- Set `CRON_SECRET` on `indisoftpro-app` for the Hobby daily cron (`/api/internal/jobs/tick` at `0 5 * * *`).

## 3. External OAuth, DNS & Email Verification

1. **Google Cloud Console:** Add `https://accounts.<ROOT_DOMAIN>/api/auth/callback/google` as an Authorized Redirect URI, and `https://accounts.<ROOT_DOMAIN>` + `https://app.<ROOT_DOMAIN>` to Authorized JavaScript Origins.
2. **Vercel Custom Domains & Cloudflare DNS:** Attach `www.<ROOT_DOMAIN>`, `accounts.<ROOT_DOMAIN>`, `app.<ROOT_DOMAIN>` per [`DNS.md`](./DNS.md). Configure `.in` -> `www.<ROOT_DOMAIN>` 301 redirect.
3. **Resend:** Verify `ROOT_DOMAIN` SPF/DKIM records and confirm `AUTH_FROM_EMAIL` works.

## 4. Go-Live Smoke Verification

Run [`SMOKE.md`](./SMOKE.md) / `node scripts/smoke-live.mjs --root <ROOT_DOMAIN>`.

## 5. Hobby -> Pro Upgrade Checklist

- On Hobby: `apps/app/vercel.json` runs `/api/internal/jobs/tick` daily (`0 5 * * *`) and serverless functions are capped at `maxDuration: 60`.
- When upgrading to **Vercel Pro**:
  1. Change `"schedule": "0 5 * * *"` to `"0 * * * *"` (hourly) in `apps/app/vercel.json`.
  2. Optionally enable Password/Deployment Protection bypass & team seats.
  3. Raise `HSTS_MAX_AGE=31536000` with `HSTS_INCLUDE_SUBDOMAINS=1` once HTTPS is validated across all subdomains.

## 6. Rollback Procedure

1. **Application rollback:** Use Vercel Dashboard -> Deployments -> **Instant Rollback** to the previous green deployment (do NOT redeploy stale build artifacts).
2. **Emergency invite lock:** Empty `SIGNUP_ALLOWLIST` in Vercel Env (or revoke sessions directly in Postgres `session.revoked_at = NOW()`).
3. **Database rollback:** Do not drop tables on a hot rollback; additive migrations remain backwards-compatible with N-1 code revisions.
