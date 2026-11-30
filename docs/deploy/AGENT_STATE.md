# Agent State — Go-Live Readiness

## NOW
- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Next 3 actions:**
  1. G6: Health/readiness (`/api/health` without DB, `/api/health/ready` with DB & `lane_migration`) + log redaction tests.
  2. G7: Vercel configs (`vercel.json` on Hobby plan), `.nvmrc`, `.env.production.example`, Postgres pooler SSL/TX check, 3-app build.
  3. G8: Prod DB preflight, `db:migrate:prod`, `create-app-role.sql`, `db:seed:reference`, `DATABASE.md`.

## DONE
- [x] Setup (`3cc39f76`): Created `feat/deploy-ready` off `855985ad`.
- [x] G1 (`bec27277`): Centralized `ROOT_DOMAIN`-derived URLs/hosts + `isAllowedHost` 421 host validation.
- [x] G2 (`56e7f9bf`): Cross-subdomain cookies (`ROOT_DOMAIN`/`localtest.me`), Resend prod OTP, parent-domain `rpID`, Playwright `localtest.me` proof (`17.0s`).
- [x] G3 (`c6e42b94`): Verified Vercel CLI `68.0.0` + plugin/MCP (`coridawn`), scaffolded `apps/web` (port 3002), cleaned Shopify copy.
- [x] G4 (`ebb6785d`): `validateAppEnv` / `assertProductionEnv` / `formatSafeBootStatus`, server-side `SIGNUP_MODE=invite_only` allowlist, `DEMO_COMPANY_ENABLED=false` default.
- [x] G5: Added `packages/config/src/http.ts` (`buildSecurityHeaders`, `buildHstsHeaderValue` defaulting to `max-age=300` without `includeSubDomains`/`preload`, CSP-Report-Only with `'wasm-unsafe-eval'`, `COOP: same-origin`, `getTrustedClientIp` gated on `TRUST_CLOUDFLARE_PROXY=1`), `robots.ts` Disallow-all on `app` & `accounts`, `Cache-Control: no-store` on `/api/*`. Passed `55/55` config tests + typechecks.

## INTERFACES
- `@indisoftpro/config/http`: exports `buildSecurityHeaders`, `buildHstsHeaderValue`, `getTrustedClientIp`.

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
