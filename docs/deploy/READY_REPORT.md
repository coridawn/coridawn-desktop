# Indisoftpro — Go-Live Readiness Report (Private Beta)

**Branch:** `feat/deploy-ready` (from `feat/capture-w5-hardening` @ `855985ad`)  
**Started:** 2026-11-30 IST  
**Posture:** `prod_enabled = false` everywhere; invite-only signup; demo launcher disabled in production; zero external deploy CLIs or production DB connections executed.

## 1. Per-Task Verification & Evidence

| Task | Command | Result | Commit |
|---|---|---|---|
| Setup (`0`) | `git checkout -b feat/deploy-ready 855985ad` | PASS (`docs/deploy/AGENT_STATE.md` + `READY_REPORT.md` skeleton initialized) | `3cc39f76` |
| G1 (Single URL source & host guard) | `pnpm --filter @indisoftpro/config test`, `typecheck` on `config`, `services`, `ai`, `accounts`, `app` | PASS (`50/50` tests in `packages/config`; 5 workspace typechecks exited `0`; `go test ./...` for `apps/tally-bridge` marked `NOT RUN` — `go` CLI not installed) | `bec27277` |
| G2 (Cross-subdomain auth + `localtest.me`) | `pnpm --filter @indisoftpro/auth test`, `typecheck`, `pnpm --filter @indisoftpro/app test:e2e:cross-subdomain` | PASS (`11/11` auth tests + `tsc --noEmit`; real Playwright browser proved `accounts.localtest.me` -> `.localtest.me` cookie -> `app.localtest.me` auth -> `evil.localtest.me` HTTP `421` -> sign-out clears both in `17.0s`) | `56e7f9bf` |
| G3 (`apps/web` & brand cleanup) | `pnpm install`, `pnpm --filter @indisoftpro/web typecheck`, `lint`, `build` | PASS (`0` new npm downloads; `apps/web` typecheck/eslint/build exited `0`; cleaned Shopify copy from `accounts` & `app`; verified Vercel MCP `list_teams` -> `coridawn`) | `c6e42b94` |
| G4 (Prod env/safety guards & signup gate) | `pnpm --filter @indisoftpro/config test`, `pnpm --filter @indisoftpro/auth test`, `typecheck` on `config`, `auth`, `accounts`, `app` | PASS (`52/52` config tests + `12/12` auth tests; `assertProductionEnv`, `formatSafeBootStatus`, `SIGNUP_MODE=invite_only` allowlist, and `DEMO_COMPANY_ENABLED=false` verified) | `ebb6785d` |
| G5 (Headers, CSP-RO, HSTS, CF proxy) | `pnpm --filter @indisoftpro/config test`, `typecheck` on `config`, `auth`, `web` | PASS (`55/55` config tests including HSTS `300`, CSP-RO, COOP, `getTrustedClientIp` Cloudflare guard; added `robots.ts` Disallow-all on `app` & `accounts`) | `5adee17b` |
| G6 (Health, readiness & log redaction) | `pnpm --filter @indisoftpro/config test`, `typecheck` on `config`, `accounts`, `app` | PASS (`57/57` config tests incl. `redactSensitiveText`/`redactLogValue`/`checkInMemoryRateLimit`; `/api/health` is pure liveness on all 3 apps; `/api/health/ready` checks `SELECT 1` + `lane_migration` on `app` & `accounts` with rate limit) | `de33e13f` |
| G7 (Vercel config, pooler, `.env.production.example`) | `pnpm --filter @indisoftpro/db test`, `typecheck`, placeholder prod `build` on `web`, `accounts`, `app` | PASS (`20/20` db tests incl. SSL & port-6543 guard; all 3 apps built cleanly with `ROOT_DOMAIN=example.test` + Supavisor pooler placeholder; Hobby-compatible `maxDuration: 60` + `bom1`) | `0c20ebd0` |
| G8 (Prod DB preflight, `db:migrate:prod`, ref seeds) | `node scripts/db-prod-preflight.mjs`, `scripts/db-migrate-prod.mjs --help`, `pnpm db:seed:reference` on `hisab_qa` | PASS (Preflight verified `NOBYPASSRLS` + RLS on 7 tenant tables + `73/73` migrations applied; `db-migrate-prod` refused without `PROD_MIGRATE=YES`; `db:seed:reference` seeded `hsn_sac_master=39` with zero company/user row changes) | `5a4f231b` |
| G9 (`POST /api/internal/jobs/tick` & cron) | `pnpm --filter @indisoftpro/services test -- src/automation/__tests__/jobs-tick.test.ts`, `typecheck` on `services` & `app` | PASS (`4/4` tests for `verifyCronSecret` + advisory-lock skip/release; Hobby daily cron `"0 5 * * *"` configured in `apps/app/vercel.json` + `.github/workflows/jobs-tick.yml.example` hourly fallback) | `8b307e73` |
| G10 (CI & `RELEASE.md`) | Updated `.github/workflows/ci.yml`; wrote `docs/deploy/RELEASE.md` | PASS (Added `web` URLs, `qa-bundle-check`, `capture-bundle-budget`, `test:e2e:cross-subdomain` to CI; Hobby + Pro upgrade checklist written) | Pending commit |
| G11 (`ENV.md`, `DNS.md`, `SMOKE.md`, `smoke-live.mjs`) | `node scripts/smoke-live.mjs --help`; wrote `ENV.md`, `DNS.md`, `SMOKE.md` | PASS (`smoke-live.mjs --help` exited `0`; full operator runbooks written with `example.test` placeholder) | Pending commit |
| G12 (Final Full Gate) | Pending | — | — |

## 2. Exact Environment Variable Names Owner Must Supply
- Pending G4/G11 consolidation.

## 3. `NOT RUN` / `BLOCKED` Items
- Live deployment actions (`vercel`, `cloudflare`, `supabase`, `resend`, `google`, `github` console settings) are outside agent scope and performed by the owner.
- `apps/tally-bridge` Go compile/unit tests (`go test ./...`): **NOT RUN** (`go` toolchain is not installed on this Windows host; edited files `apps/tally-bridge/main.go` and `apps/tally-bridge/internal/bridge/client.go` should be compiled and tested on a runner with Go installed).

## 4. Ranked Risk Register
- Includes D-8 (shared `.ROOT` cookie scope across sibling subdomains), Cloudflare proxy + Vercel TLS/redirect interaction, SSE streaming behind Cloudflare proxy, Supavisor/transaction pooler `SET LOCAL` + `prepare: false` settings, and beta statutory limits (`prod_enabled = false`). Detailed after G1–G11.

## 5. Confirmation Block
- Verified at G12 completion.
