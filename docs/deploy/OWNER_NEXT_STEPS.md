# Owner Next Steps — Private Beta Go-Live (`coridawn` / `LAYOUT = B`)

> **SECURITY BLOCKER — DO FIRST (Before Any Production Data or Public Access):**  
> Rotate the Postgres database password for role `postgres.ujonrnbwkpcfnqdshnty` (`aws-0-ap-southeast-2.pooler.supabase.com`) in Supabase **immediately**. That legacy file (`packages/db/src/alter-audit-direct.mjs`) existed in earlier `tanishq-xin/isp` git history (`0d4a8286`). It has been deleted from `HEAD` (`dfd160f1`), is stripped from the `coridawn/coridawn-desktop` history, and is NOT in Vercel — rotating the password in Supabase invalidates the old credential permanently.

---

## Step 1: Supabase Postgres Setup & Migrations (`coridawn-desktop`)

1. Create/open your Supabase project (`ap-south-1` / Mumbai recommended to match Vercel `bom1`).
2. Run [`scripts/create-app-role.sql`](../../scripts/create-app-role.sql) in the Supabase SQL Editor (creates the least-privilege `NOBYPASSRLS` application role; replace the role password placeholder before executing).
3. Copy both connection strings (**do NOT append `?pgbouncer=true`** — `postgres.js` rejects unknown startup query params on PostgreSQL 17 and already disables prepared statements automatically):
   - **Important Supavisor username rule:** Every Supavisor pooler URL (`*.pooler.supabase.com`) **must** use `<role>.<project-ref>` as the username (for example `indisoftpro_app.<project-ref>` / `app.<project-ref>` on `:6543`, and `postgres.<project-ref>` on `:5432`), NOT the bare role name (`app` / `postgres`). Only the direct IPv6 endpoint (`db.<project-ref>.supabase.co:5432`) uses the bare role name.
   - **`DATABASE_URL`** (Runtime): Supavisor **Transaction Pooler** (`postgresql://indisoftpro_app.<project-ref>:<APP_PASS>@aws-0-<region>.pooler.supabase.com:6543/postgres?sslmode=require`).
   - **`DATABASE_URL_DIRECT`** (Migrations): Supavisor **Session-Mode Pooler** (`postgresql://postgres.<project-ref>:<PASS>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require`) on IPv4 networks, or Direct IPv6 (`postgresql://postgres:<PASS>@db.<project-ref>.supabase.co:5432/postgres?sslmode=require`).
4. From a clean `coridawn-desktop` checkout (with `DATABASE_URL` and `DATABASE_URL_DIRECT` exported in your shell):
   ```powershell
   pnpm prod:readiness
   $env:PROD_MIGRATE = "YES"; pnpm db:migrate:prod -- --confirm-host aws-0-ap-south-1.pooler.supabase.com
   pnpm db:seed:reference
   node scripts/db-prod-preflight.mjs
   ```
   Confirm `gst_state = 40` and `hsn_sac_master = 39`.

---

## Step 2: Vercel Production Environment Variables (Team `coridawn`)

All three Vercel Hobby projects are pre-created in team `coridawn` (`team_5HKg4eqbLw0QIlKftpiNVXzm`) with `nodeVersion: 22.x`, region `bom1`, preview deployments disabled, non-secret domain defaults (`ROOT_DOMAIN=coridawn.com`, `COOKIE_DOMAIN=.coridawn.com`, `SITE_INDEXING=off`, `SIGNUP_MODE=invite_only`, `DEMO_COMPANY_ENABLED=false`, `PROD_ENABLED=false`, `EINVOICE_LIVE=OFF`, `EWAYBILL_LIVE=OFF`, `GST_FILING_LIVE=OFF`), and matching CSPRNG `BETTER_AUTH_SECRET` (`coridawn-auth` + `coridawn-desktop`) + `CRON_SECRET` / `JOB_RUNNER_SECRET` (`coridawn-desktop`).

Add the remaining secret/account values (**Production** target only):

| Project (`ID`)                                              | Env Variables You Must Add / Populate                                                                                                                                                                                                                                                                                   |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`coridawn-website`** (`prj_yuuDvJtM7ZVA5AKQ1ubclIxLi2AN`) | All required defaults already set (`ROOT_DOMAIN=coridawn.com`, `SITE_INDEXING=off`).                                                                                                                                                                                                                                    |
| **`coridawn-auth`** (`prj_i18JVlJWDPW1e43fguCIqvHn5AXO`)    | `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `AUTH_FROM_EMAIL` (e.g. `Coridawn Auth <auth@send.coridawn.com>`), `RESEND_FROM_DOMAIN` (`send.coridawn.com`), `SIGNUP_ALLOWLIST` (comma-separated beta emails). Ensure `BETTER_AUTH_SECRET` matches `coridawn-desktop` if you rotate it. |
| **`coridawn-desktop`** (`prj_ic9z9OC6xpAeC6p6WWIh9jkmZnBK`) | `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `AUTH_FROM_EMAIL`, `RESEND_FROM_DOMAIN`, `SIGNUP_ALLOWLIST`, `INTERNAL_API_SECRET` (optional), and optional AI keys (`GEMINI_API_KEY`, `NVIDIA_API_KEY`, `OPENROUTER_API_KEY`) if testing AI features. Keep `PROD_ENABLED=false`.         |

---

## Step 3: GitHub Repository Secrets & Organization Settings

Vercel Hobby does not support direct GitHub App integration on private organization-owned repos (`git_namespaces` returned `[]`). Temporary GitHub Actions CLI deploy workflows are included (`deploy-vercel-auth.yml`, `deploy-vercel-desktop.yml` in `coridawn-desktop`, `deploy-vercel-website.yml` in `coridawn-website`).

1. In Vercel Account Settings -> **Tokens**, create a deploy token scoped to team `coridawn`.
2. In **`coridawn/coridawn-desktop` -> Settings -> Secrets and variables -> Actions**, add:
   - `VERCEL_TOKEN`
   - `VERCEL_ORG_ID` = `team_5HKg4eqbLw0QIlKftpiNVXzm`
   - `VERCEL_PROJECT_ID_AUTH` = `prj_i18JVlJWDPW1e43fguCIqvHn5AXO`
   - `VERCEL_PROJECT_ID_DESKTOP` = `prj_ic9z9OC6xpAeC6p6WWIh9jkmZnBK`
3. In **`coridawn/coridawn-website` -> Settings -> Secrets and variables -> Actions**, add:
   - `VERCEL_TOKEN`
   - `VERCEL_ORG_ID` = `team_5HKg4eqbLw0QIlKftpiNVXzm`
   - `VERCEL_PROJECT_ID` = `prj_yuuDvJtM7ZVA5AKQ1ubclIxLi2AN`
4. `.github/CODEOWNERS` defaults to `@tanishq-coridawn` in both repositories; update if adding other org maintainers.
5. In **GitHub Repo Settings -> Code security**: enable **Dependabot alerts** and **Dependabot security updates** (available on free private repos). See Step 11 for secret scanning/push protection & rulesets.

---

## Step 4: Google Cloud OAuth (`accounts.coridawn.com` & `app.coridawn.com`)

In Google Cloud Console -> APIs & Services -> Credentials -> OAuth 2.0 Client ID:

- **Consent screen:** Keep the Google OAuth consent screen in **Testing** with the private-beta tester emails added as Test Users until formal Google verification.
- **Authorized JavaScript origins:**
  - `https://accounts.coridawn.com`
  - `https://app.coridawn.com`
- **Authorized redirect URIs:**
  - `https://accounts.coridawn.com/api/auth/callback/google`
  - `https://app.coridawn.com/api/auth/callback/google`
- Put the exact Client ID and Secret into `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on **both** `coridawn-auth` and `coridawn-desktop`.

---

## Step 5: Resend Email Domain Verification (`send.coridawn.com` Subdomain)

Verify a **dedicated subdomain** (`send.coridawn.com`) in Resend rather than apex `coridawn.com`, so Resend's SPF/MX records never collide with Google Workspace mail on `@coridawn.com`:

1. In Resend Dashboard -> Domains -> Add Domain -> `send.coridawn.com` (`ap-south-1` / Mumbai).
2. Add the exact DNS records Resend shows in Cloudflare (`DNS-only` / grey cloud):
   - `MX` on `send` (`10 feedback-smtp.<region>.amazonses.com` or Resend value)
   - `TXT` SPF on `send` (`v=spf1 include:amazonses.com ~all`)
   - `TXT` DKIM (`resend._domainkey.send` -> Resend public key)
3. Set `RESEND_FROM_DOMAIN=send.coridawn.com` and `AUTH_FROM_EMAIL=Coridawn Auth <auth@send.coridawn.com>` in Vercel (`coridawn-auth` & `coridawn-desktop`).

---

## Step 6: Cloudflare DNS, Redirects, DNSSEC & DMARC

Vercel domain configuration lookup (`get_domain_config`) already attached all three hosts and returned these exact Cloudflare DNS targets (Cloudflare nameservers detected: `syeef.ns.cloudflare.com`, `zara.ns.cloudflare.com`):

1. **Vercel Service Subdomains (set Proxy Status = `DNS only` / Grey Cloud):**
   - `www` -> `CNAME` -> `ee23613ce57bbede.vercel-dns-017.com`
   - `accounts` -> `CNAME` -> `fb5d22d168c9e918.vercel-dns-017.com`
   - `app` -> `CNAME` -> `508b6cd73d04c155.vercel-dns-017.com`
     _(Keep `TRUST_CLOUDFLARE_PROXY=0` while grey-clouded; only set `=1` if you later switch specific records to orange cloud.)_
2. **Apex `coridawn.com` Redirect (`coridawn.com/*` -> `https://www.coridawn.com/$1`):**
   - Create a **Proxied (Orange Cloud)** placeholder record at apex `@` (`A` `192.0.2.1` or `AAAA` `100::`) so Cloudflare edge receives apex HTTP requests.
   - Add a Cloudflare **Redirect Rule** (`301` / Permanent, preserve path & query string): when Hostname equals `coridawn.com` -> redirect to `https://www.coridawn.com${uri.path}`.
3. **Secondary Domain `coridawn.in` (301 Path-Preserving Redirect Zone):**
   - Ensure `coridawn.in` (`@` and `www`) has proxied placeholder DNS (`AAAA` `100::`) and a zone **Bulk/Single Redirect Rule** (`301`, preserve path + query string) from `coridawn.in/*` and `*.coridawn.in/*` to `https://www.coridawn.com` (or host-mapped if needed).
4. **Leave Google Workspace Untouched:** Do **not** modify existing root `MX`, root `TXT` SPF, or `google._domainkey` DKIM records on `coridawn.com`.
5. **DMARC (`_dmarc.coridawn.com`):** Start with `v=DMARC1; p=none; rua=mailto:support@coridawn.com; fo=1` (tighten to `quarantine` / `reject` after reviewing aggregate reports).
6. **CAA Records (Optional, do later):** Do **not** add CAA records during initial launch — wrong CAA records can block Cloudflare's own Universal SSL certificate for the proxied apex (`coridawn.com`). Add `CAA` later only after verifying all Cloudflare/Vercel certificates are active.
7. **DNSSEC:** Enable DNSSEC in Cloudflare DNS -> Settings, then copy the generated **DS record** (Key Tag, Algorithm, Digest Type, Digest) into **Hostinger** domain DNSSEC settings.

---

## Step 7: Trigger Deploy & Run Live Smoke Check

1. Once secrets + DNS are configured, trigger the GitHub Actions workflows (`Deploy Auth` -> `Deploy Desktop` -> `Deploy Website` in release order per [`docs/ECOSYSTEM.md`](../ECOSYSTEM.md)).
2. Verify all endpoints, TLS headers, robots, and auth redirects:
   ```powershell
   node scripts/smoke-live.mjs --root coridawn.com
   ```

---

## Step 8: Manual Private Beta Feature-Test Guide

1. **Public site (`https://www.coridawn.com`):** Confirm `/` renders, `robots.txt` returns `Disallow: /` (`SITE_INDEXING=off`), `/api/health` returns `200`, and `coridawn.com` / `coridawn.in` 301-redirect cleanly to `https://www.coridawn.com`.
2. **Allowlist & Sign-in (`https://accounts.coridawn.com`):** Verify non-allowlisted email is rejected (`SIGNUP_MODE=invite_only`), allowlisted Google OAuth completes sign-in, and redirects smoothly to `https://app.coridawn.com/choose`.
3. **Cross-subdomain session (`https://app.coridawn.com`):** Confirm `.coridawn.com` cookie persists session between `accounts.` and `app.`; verify `/api/health` and company creation/switching.
4. **Accounting & Universal Capture (`/capture/inbox`, `/s`):** Upload/scan a sample bill draft, confirm draft-only staging (`PROD_ENABLED=false`), create & post an internal voucher through the UI, verify Trial Balance balances to 0.00.

---

## Step 9: Reconcile Dirty WIP in `d:\coridawn`

`d:\coridawn` was left 100% untouched. Notice `apps/app/src/app/choose/choose-client.tsx` is modified in `d:\coridawn` AND also exists on `chore/release-prep` (expect a merge conflict there):

```powershell
Set-Location d:\coridawn
git checkout -b wip/pre-org-sync
git add -A
git commit -m "wip: snapshot local workspace changes before syncing coridawn-desktop"

git remote add coridawn https://github.com/coridawn/coridawn-desktop.git
git fetch coridawn main
git merge coridawn/main
# Resolve conflict in apps/app/src/app/choose/choose-client.tsx carefully, then test before PR!
```

---

## Step 10: Hobby -> Vercel Pro Upgrade Checklist

- **Commercial use:** Vercel Hobby is strictly non-commercial; **upgrade team `coridawn` to Vercel Pro before onboarding paying customers or running commercial workloads.**
- **Connect GitHub Integration:** In Vercel Team Settings -> Git, install the Vercel GitHub App on `coridawn/coridawn-desktop` and `coridawn/coridawn-website`, then **delete** the temporary CLI deploy workflows (`.github/workflows/deploy-vercel-*.yml`).
- **Restore Hourly Cron:** Update `apps/app/vercel.json` cron back from `0 5 * * *` (Hobby daily max) to `0 * * * *` if desired.
- **Raise HSTS & Security:** After verifying HTTPS across every subdomain, raise `HSTS_MAX_AGE` from `300` to `31536000`, set `HSTS_INCLUDE_SUBDOMAINS=1`, and update `apps/web/public/.well-known/security.txt` contact from placeholder to `security@coridawn.com`.

---

## Step 11: GitHub Team Plan Decision (Rulesets & Secret Protection)

- On **GitHub Free**, organization **private** repositories include Dependabot alerts/updates, while **branch rulesets** (`Require pull request`, `Require status checks`, `Block force pushes`) and **GitHub Secret Scanning / Push Protection** on private repos require **GitHub Team** (or making a repo public).
- **Click-path once on GitHub Team** (`coridawn` org -> per repo Settings):
  1. _Code security_ -> Enable **Secret scanning** + **Push protection**.
  2. _Rules -> Rulesets -> New branch ruleset_ targeting `main`: Enable **Restrict deletions**, **Block force pushes**, **Require a pull request before merging** (allowed merge method: merge commits), **Require status checks to pass** (`checks`).
