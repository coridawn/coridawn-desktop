# Agent State — Go-Live Readiness

## NOW
- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Next 3 actions:**
  1. G4: Prod safety guards (`validateAppEnv` / `assertProductionEnv`), `SIGNUP_MODE=invite_only` + allowlist gate, `DEMO_COMPANY_ENABLED=false` default.
  2. G5: Standardize headers (`HSTS_MAX_AGE=300`, CSP-Report-Only, COOP, `no-store`, `robots.ts`) + Cloudflare IP helper.
  3. G6: Health/readiness (`/api/health` without DB, `/api/health/ready` with DB & `lane_migration`) + log redaction verification.

## DONE
- [x] Setup (`3cc39f76`): Created `feat/deploy-ready` off `855985ad`, initialized `docs/deploy/AGENT_STATE.md` and `docs/deploy/READY_REPORT.md`.
- [x] G1 (`bec27277`): Centralized `ROOT_DOMAIN`-derived URLs/hosts (`packages/config/src/urls.ts`, `urls.test.ts` 5/5 tests), updated services/AI/auth client/shell pages/bridge URL guards, added `isAllowedHost` 421 host validation in `apps/app/src/proxy.ts` and `apps/accounts/src/proxy.ts`. (`go test` NOT RUN — no `go` binary.)
- [x] G2 (`56e7f9bf`): Cross-subdomain cookies (`ROOT_DOMAIN`/`localtest.me`), Resend prod OTP delivery, parent-domain WebAuthn `rpID`, dynamic logout cookie clear, unit tests (`11/11`) & Playwright `localtest.me` proof (`17.0s`).
- [x] Vercel Setup & G3: Installed `vercel-plugin` + verified Vercel MCP (`list_teams` -> `coridawn`); scaffolded `apps/web` (port 3002, `/`, `/security`, `/privacy`, `/terms`, `/contact`, `/api/health`, `/robots.txt` gated by `SITE_INDEXING=on`, `public/.well-known/security.txt`, `src/proxy.ts` host validation + `X-Robots-Tag`), cleaned Shopify copy from `accounts/page.tsx`, `app/analytics/page.tsx`, `TemplateEditorSheet.tsx`, updated `turbo.json`, linked workspace via `pnpm install` (`0` downloads), passed `@indisoftpro/web` typecheck/lint/build.

## INTERFACES
- `apps/web` (`@indisoftpro/web`): static-leaning marketing site on port `3002` with `/`, `/security`, `/privacy`, `/terms`, `/contact`, `/api/health`, `/robots.txt`.
- `@indisoftpro/config/urls` & `@indisoftpro/auth`: central URL/host/cookie helpers.

## DECISIONS
- **D-1..D-8** applied per specification (`ROOT_DOMAIN` derived; `example.test` placeholder in templates; invite-only signup & demo off by default; HSTS `300`; CSP `Report-Only`; session-based tenant; `.ROOT` domain risk documented).
- **Vercel Hobby plan** targeted for G7/G9 (daily cron `0 5 * * *`, `maxDuration: 60` max).

## KNOWN_ISSUES
- `go` toolchain not installed locally (`apps/tally-bridge` verified by inspection only; flagged `NOT RUN` in `READY_REPORT.md`).

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git status --short
```
