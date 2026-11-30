# Agent State — Go-Live Readiness

## NOW
- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Next 3 actions:**
  1. G8: Create `scripts/db-prod-preflight.mjs`, `scripts/db-migrate-prod.mjs` (`db:migrate:prod`), `docs/deploy/sql/create-app-role.sql`, `scripts/db-seed-reference.mjs` (`db:seed:reference`), `docs/deploy/DATABASE.md`; test against `hisab_qa`.
  2. G9: `POST /api/internal/jobs/tick` (`CRON_SECRET` + advisory lock) + Hobby daily cron `0 5 * * *` in `apps/app/vercel.json`.
  3. G10 & G11: CI workflow updates, `RELEASE.md`, `ENV.md`, `DNS.md`, `SMOKE.md`, `smoke-live.mjs`.

## DONE
- [x] Setup (`3cc39f76`): Created `feat/deploy-ready` off `855985ad`.
- [x] G1 (`bec27277`): Centralized `ROOT_DOMAIN`-derived URLs/hosts + `isAllowedHost` 421 host validation.
- [x] G2 (`56e7f9bf`): Cross-subdomain cookies (`ROOT_DOMAIN`/`localtest.me`), Resend prod OTP, parent-domain `rpID`, Playwright `localtest.me` proof (`17.0s`).
- [x] G3 (`c6e42b94`): Verified Vercel CLI `68.0.0` + plugin/MCP (`coridawn`), scaffolded `apps/web` (port 3002), cleaned Shopify copy.
- [x] G4 (`ebb6785d`): `validateAppEnv` / `assertProductionEnv` / `formatSafeBootStatus`, server-side `SIGNUP_MODE=invite_only` allowlist, `DEMO_COMPANY_ENABLED=false` default.
- [x] G5 (`5adee17b`): `packages/config/src/http.ts` (`buildSecurityHeaders`, HSTS `max-age=300`, CSP-RO, COOP, `getTrustedClientIp`), `robots.ts` Disallow-all on `app` & `accounts`.
- [x] G6 (`de33e13f`): Pure liveness `/api/health` across all 3 apps, rate-limited `/api/health/ready`, log redaction helpers & tests.
- [x] G7: Added `.nvmrc` (`22`), `apps/{app,accounts,web}/vercel.json` (Hobby `bom1`, `--frozen-lockfile`, `ignoreCommand`, `maxDuration: 60`), `.env.production.example` (`ROOT_DOMAIN=example.test`), `packages/db` SSL enforcement + `DATABASE_URL_DIRECT` migration guard (`20/20` db tests), and verified all 3 production builds with placeholder production env.

## INTERFACES
- `packages/db/src/index.ts`: exports `resolvePostgresSslOption`, `resolveMigrationDatabaseUrl`.
- Per-app `vercel.json`: `apps/app/vercel.json`, `apps/accounts/vercel.json`, `apps/web/vercel.json`.

## DECISIONS
- **D-1..D-8** applied per specification; **Vercel Hobby plan** targeted (`maxDuration: 60`, daily cron in G9 with documented Pro upgrade path).

## KNOWN_ISSUES
- `go` toolchain not installed locally (`apps/tally-bridge` verified by inspection only; flagged `NOT RUN` in `READY_REPORT.md`).

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git status --short
```
