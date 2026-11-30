# Agent State — Go-Live Readiness

## NOW
- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Next 3 actions:**
  1. G5: Standardize security headers (`HSTS_MAX_AGE=300`, CSP-Report-Only, COOP, `no-store`, `robots.ts`) + Cloudflare IP helper.
  2. G6: Health/readiness (`/api/health` without DB, `/api/health/ready` with DB & `lane_migration`) + log redaction verification.
  3. G7: Vercel configs (`vercel.json` on Hobby plan), `.nvmrc`, `.env.production.example`, Postgres pooler SSL/TX check, 3-app build.

## DONE
- [x] Setup (`3cc39f76`): Created `feat/deploy-ready` off `855985ad`, initialized `docs/deploy/AGENT_STATE.md` and `docs/deploy/READY_REPORT.md`.
- [x] G1 (`bec27277`): Centralized `ROOT_DOMAIN`-derived URLs/hosts (`packages/config/src/urls.ts`), added `isAllowedHost` 421 host validation in `app` and `accounts` proxies.
- [x] G2 (`56e7f9bf`): Cross-subdomain cookies (`ROOT_DOMAIN`/`localtest.me`), Resend prod OTP delivery, parent-domain WebAuthn `rpID`, dynamic logout clear, Playwright `localtest.me` proof (`17.0s`).
- [x] G3 (`c6e42b94`): Verified Vercel CLI `68.0.0` + plugin/MCP (`coridawn`), scaffolded `apps/web` (port 3002), cleaned Shopify strings, passed `@indisoftpro/web` typecheck/lint/build.
- [x] G4: Added `validateAppEnv`, `assertProductionEnv`, `formatSafeBootStatus`, `getSignupMode`, `isSignupEmailAllowed`, `isDemoCompanyEnabled` in `packages/config/src/env.ts`; wired `instrumentation.ts` in `app`/`accounts`, `user.create.before` hook + OTP/signup allowlist checks in `packages/auth`, and `DEMO_COMPANY_ENABLED` default `false` in `demo/enter`. Passed unit suites (`52/52` config, `12/12` auth) + 4 workspace typechecks.

## INTERFACES
- `@indisoftpro/config/env`: exports `validateAppEnv`, `assertProductionEnv`, `formatSafeBootStatus`, `getSignupMode`, `isSignupEmailAllowed`, `isDemoCompanyEnabled`, `FORBIDDEN_PRODUCTION_FLAGS`.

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
