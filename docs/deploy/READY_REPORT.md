# Indisoftpro — Go-Live Readiness Report (Private Beta)

**Branch:** `feat/deploy-ready` (from `feat/capture-w5-hardening` @ `855985ad`)  
**Completed:** 2026-11-30 IST  
**Posture:** `prod_enabled = false` everywhere (`EINVOICE_LIVE=OFF`, `EWAYBILL_LIVE=OFF`, `GST_FILING_LIVE=OFF`); `SIGNUP_MODE=invite_only`; `DEMO_COMPANY_ENABLED=false`; `SITE_INDEXING=off`; zero external deploys or production DB mutations executed by the agent.

## 1. Per-Task Verification & Evidence

| Task | Command | Result | Commit |
|---|---|---|---|
| Setup (`0`) | `git checkout -b feat/deploy-ready 855985ad` | PASS (`docs/deploy/AGENT_STATE.md` + `READY_REPORT.md` initialized) | `3cc39f76` |
| G1 (Single URL source & host guard) | `pnpm --filter @indisoftpro/config test`, `typecheck` on `config`, `services`, `ai`, `accounts`, `app` | PASS (`50/50` tests; 5 typechecks exited `0`; `go test ./...` for `apps/tally-bridge` marked `NOT RUN`) | `bec27277` |
| G2 (Cross-subdomain auth + `localtest.me`) | `pnpm --filter @indisoftpro/auth test`, `typecheck`, `pnpm --filter @indisoftpro/app test:e2e:cross-subdomain` | PASS (`11/11` auth tests; real Chromium proved `accounts.localtest.me` -> `.localtest.me` cookie -> `app.localtest.me` auth -> `evil.localtest.me` HTTP `421` -> sign-out clears both) | `56e7f9bf` |
| Vercel Setup & G3 (`apps/web` & brand cleanup) | `npm i -g vercel@latest`, `pnpm install`, `pnpm --filter @indisoftpro/web typecheck/lint/build` | PASS (Vercel CLI `68.0.0`, Vercel MCP `list_teams` -> `coridawn`; `0` new npm downloads; `@indisoftpro/web` typecheck/lint/build exited `0`; Shopify copy cleaned) | `c6e42b94` |
| G4 (Prod env/safety guards & signup gate) | `pnpm --filter @indisoftpro/config test`, `pnpm --filter @indisoftpro/auth test`, 4 typechecks | PASS (`52/52` config tests + `12/12` auth tests; `assertProductionEnv`, `formatSafeBootStatus`, `SIGNUP_MODE=invite_only`, `DEMO_COMPANY_ENABLED=false`) | `ebb6785d` |
| G5 (Headers, CSP-RO, HSTS, CF proxy) | `pnpm --filter @indisoftpro/config test`, typechecks | PASS (`55/55` config tests incl. HSTS `300`, CSP-RO, COOP, `getTrustedClientIp`; `robots.ts` Disallow-all on `app` & `accounts`) | `5adee17b` |
| G6 (Health, readiness & log redaction) | `pnpm --filter @indisoftpro/config test`, typechecks | PASS (`57/57` config tests incl. log redaction & rate limit; pure `/api/health` on all 3 apps; DB-checked `/api/health/ready` on `app` & `accounts`) | `de33e13f` |
| G7 (Vercel Hobby configs, pooler, `.env.production.example`) | `pnpm --filter @indisoftpro/db test`, `typecheck`, 3-app placeholder prod builds (`example.test`) | PASS (`20/20` db tests incl. SSL & port-6543 guard; `web`/`accounts`/`app` built cleanly; Hobby `maxDuration: 60` + `bom1`) | `0c20ebd0` |
| G8 (Prod DB preflight, `db:migrate:prod`, ref seeds) | `node scripts/db-prod-preflight.mjs`, `db:migrate:prod --help`, `pnpm db:seed:reference` on `hisab_qa` | PASS (`NOBYPASSRLS` + RLS on 7 tenant tables + `73/73` migrations; `db:migrate:prod` refused without `PROD_MIGRATE=YES`; `hsn_sac_master=39`, `0` company/user rows changed) | `5a4f231b` |
| G9 (`POST /api/internal/jobs/tick` & Hobby cron) | `pnpm --filter @indisoftpro/services test -- src/automation/__tests__/jobs-tick.test.ts`, typechecks | PASS (`4/4` tests for `verifyCronSecret` + advisory lock; Hobby daily cron `"0 5 * * *"` in `apps/app/vercel.json` + `.github/workflows/jobs-tick.yml.example`) | `8b307e73` |
| G10 & G11 (CI, runbooks, `smoke-live.mjs`) | `node scripts/smoke-live.mjs --help` | PASS (`ci.yml` updated; `RELEASE.md`, `ENV.md`, `DNS.md`, `SMOKE.md` written; `smoke-live.mjs --help` exited `0`) | `d99ea337` |
| G12 (Final Full Gate) | `pnpm typecheck`, `pnpm lint`, `pnpm test`, 3 builds, `qa-bundle-check.mjs`, `capture-bundle-budget.mjs`, Playwright Chromium (`capture-e2e`, `route-crawl`, `cross-subdomain-auth`), `pnpm qa:down` | PASS (`16/16` typecheck, `15/15` lint, all package tests pass incl. `57/57` config & `12/12` auth, `qa-bundle-check` PASS, `/s` route JS `266.58 KB gz <= 291.48 KB`, Playwright `5/5` + `1/1` (`14.6s`), `SUSPECT_TRACKED=0`) | Final commit |

## 2. Exact Environment Variable Names Owner Must Supply
- **Shared (`accounts` & `app`):** `ROOT_DOMAIN`, `NEXT_PUBLIC_ROOT_DOMAIN`, `COOKIE_DOMAIN`, `BETTER_AUTH_SECRET` (identical 32+ chars on both), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `AUTH_FROM_EMAIL`, `DATABASE_URL` (Supavisor `:6543` as `indisoftpro_app` `NOBYPASSRLS`), `SIGNUP_MODE=invite_only`, `SIGNUP_ALLOWLIST`, `DEMO_COMPANY_ENABLED=false`, `HSTS_MAX_AGE=300`, `TRUST_CLOUDFLARE_PROXY=0`.
- **Marketing (`web`):** `ROOT_DOMAIN`, `NEXT_PUBLIC_ROOT_DOMAIN`, `SITE_INDEXING=off`, `HSTS_MAX_AGE=300`.
- **App-only (`app`):** `CRON_SECRET` (32+ chars), `JOB_RUNNER_SECRET`, `RESEND_FROM_DOMAIN`, `PROD_ENABLED=false`, `EINVOICE_LIVE=OFF`, `EWAYBILL_LIVE=OFF`, `GST_FILING_LIVE=OFF`, optional `GEMINI_API_KEY` / `OPENROUTER_API_KEY` / `NVIDIA_API_KEY`.
- **Migrations CLI only (`db:migrate:prod` / `db:seed:reference`):** `DATABASE_URL_DIRECT` (`:5432`, owner connection).
- Full matrix & defaults in [`docs/deploy/ENV.md`](./ENV.md) and [`.env.production.example`](../../.env.production.example).

## 3. `NOT RUN` / `BLOCKED` Items
- **Live external console/account mutations (Owner action required):** Creating the 3 Vercel projects (`indisoftpro-web`, `indisoftpro-accounts`, `indisoftpro-app`) on team `coridawn`, setting Vercel env vars, provisioning Supabase Postgres + running [`sql/create-app-role.sql`](./sql/create-app-role.sql), Cloudflare DNS/redirect rules (`.in` -> `.com` 301), Google OAuth redirect URI, Resend SPF/DKIM, and `git push` / `main` merge (`AGENTS.md` forbids pushing or touching production).
- **`apps/tally-bridge` Go compile/unit tests (`go test ./...`):** **NOT RUN** (`go` toolchain is not installed on this Windows machine; `main.go` and `internal/bridge/client.go` must be tested on a runner with Go installed).

## 4. Ranked Risk Register
1. **High — Shared `.ROOT_DOMAIN` Cookie Scope (D-8):** Setting `COOKIE_DOMAIN=.<ROOT_DOMAIN>` exposes `indisoftpro.session_token` to sibling subdomains. *Mitigation:* Never point third-party SaaS CNAMEs under `ROOT_DOMAIN`; `/s` stays on `app` with `no-store` and `Referrer-Policy: no-referrer`; all hosts enforce `421` (`isAllowedHost`).
2. **Medium — Cloudflare Proxy + Vercel TLS / SSE Buffering:** Enabling Orange-cloud proxy with Flexible SSL causes infinite redirect loops and can buffer AI/capture SSE streams. *Mitigation:* Deploy DNS-only (Grey cloud, `TRUST_CLOUDFLARE_PROXY=0`) first; if enabling Orange cloud later, enforce `Full (strict)` and `TRUST_CLOUDFLARE_PROXY=1`.
3. **Medium — Supavisor Transaction Pooler (`:6543`):** Prepared statements and session-level `SET` leak or fail under transaction multiplexing. *Mitigation:* `packages/db` sets `prepare: false`, `withTenantTx` uses transaction-local `set_config(..., true)`, and `resolveMigrationDatabaseUrl` refuses `:6543` for migrations.
4. **Low — Vercel Hobby Cron Frequency (`0 5 * * *`):** Vercel Hobby caps crons at daily cadence, delaying recurring jobs/draft cleanup to 1x/day until Pro upgrade (`0 * * * *`). *Mitigation:* Optional `.github/workflows/jobs-tick.yml.example` template provided.
5. **Low — Statutory & Legal Placeholders:** `prod_enabled = false` everywhere; `/privacy`, `/terms`, `/contact`, and `security.txt` contain `TODO(legal)` placeholders until legal/CA wet-ink sign-off.

## 5. Vercel Agent Setup Status (`vercel.com/get-started.md`)
- `CLI`: `68.0.0` installed globally (`vercel login` deferred to owner interactive sign-in)
- `Guidance`: Vercel plugin (`antigravity-plugins-partners/plugin/vercel-plugin`), user/workspace scope
- `MCP`: connected, global shared endpoint, `https://mcp.vercel.com`
- `Authenticated MCP check`: `list_teams` succeeded (`coridawn`, `team_5HKg4eqbLw0QIlKftpiNVXzm`)

## 6. Confirmation Block
- `d:\indisoftpro` dirty WIP (`feat/workhub`) untouched (`git -C d:\indisoftpro status` unchanged).
- `hisab_qa` stopped cleanly (`pnpm qa:down`).
- `git ls-files` clean-file audit passed (`SUSPECT_TRACKED=0`).
- Highest statutory sign-off status remains `AI-CA-INTERIM-APPROVED`; `PROD_ENABLED=false`.
