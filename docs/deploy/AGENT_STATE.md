# Agent State — Go-Live Readiness

## NOW
- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Next 3 actions:**
  1. G7: Add `.nvmrc`, per-app `vercel.json` (Hobby plan, `bom1`, `--frozen-lockfile`, `maxDuration: 60`), `.env.production.example`, `packages/db` SSL & `DATABASE_URL_DIRECT` pooler guards, prove 3-app builds with placeholder prod env.
  2. G8: Prod DB preflight, `db:migrate:prod`, `create-app-role.sql`, `db:seed:reference`, `DATABASE.md`.
  3. G9: `POST /api/internal/jobs/tick` (`CRON_SECRET` + advisory lock) + Hobby daily cron in `apps/app/vercel.json`.

## DONE
- [x] Setup (`3cc39f76`): Created `feat/deploy-ready` off `855985ad`.
- [x] G1 (`bec27277`): Centralized `ROOT_DOMAIN`-derived URLs/hosts + `isAllowedHost` 421 host validation.
- [x] G2 (`56e7f9bf`): Cross-subdomain cookies (`ROOT_DOMAIN`/`localtest.me`), Resend prod OTP, parent-domain `rpID`, Playwright `localtest.me` proof (`17.0s`).
- [x] G3 (`c6e42b94`): Verified Vercel CLI `68.0.0` + plugin/MCP (`coridawn`), scaffolded `apps/web` (port 3002), cleaned Shopify copy.
- [x] G4 (`ebb6785d`): `validateAppEnv` / `assertProductionEnv` / `formatSafeBootStatus`, server-side `SIGNUP_MODE=invite_only` allowlist, `DEMO_COMPANY_ENABLED=false` default.
- [x] G5 (`5adee17b`): `packages/config/src/http.ts` (`buildSecurityHeaders`, HSTS `max-age=300`, CSP-RO, COOP, `getTrustedClientIp`), `robots.ts` Disallow-all on `app` & `accounts`.
- [x] G6: Pure liveness `GET /api/health` (no DB) across `web`, `accounts`, `app`; rate-limited `GET /api/health/ready` (`SELECT 1`, `lane_migration` count + latest, SHA) on `app` & `accounts`; log redaction helpers + tests (`57/57` config tests + 3 typechecks).

## INTERFACES
- `@indisoftpro/config/http`: exports `buildSecurityHeaders`, `buildHstsHeaderValue`, `getTrustedClientIp`, `checkInMemoryRateLimit`, `redactSensitiveText`, `redactLogValue`.
- Health endpoints: `/api/health` (`web`, `accounts`, `app`) and `/api/health/ready` (`accounts`, `app`).

## DECISIONS
- **D-1..D-8** applied per specification; **Vercel Hobby plan** targeted for G7/G9.

## KNOWN_ISSUES
- `go` toolchain not installed locally (`apps/tally-bridge` verified by inspection only; flagged `NOT RUN` in `READY_REPORT.md`).

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git status --short
```
