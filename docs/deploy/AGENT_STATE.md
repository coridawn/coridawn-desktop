# Agent State — Go-Live Readiness

## NOW
- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Next 3 actions:**
  1. G3: Build minimal static-leaning `apps/web` marketing site (`noindex` until `SITE_INDEXING=on`) + clean third-party brand strings.
  2. G4: Prod safety guards (`validateAppEnv` / `assertProductionEnv`), `SIGNUP_MODE=invite_only` + allowlist gate, `DEMO_COMPANY_ENABLED=false` default.
  3. G5: Standardize headers (`HSTS_MAX_AGE=300`, CSP-Report-Only, COOP, `no-store`, `robots.ts`) + Cloudflare IP helper.

## DONE
- [x] Setup (`3cc39f76`): Created `feat/deploy-ready` off `855985ad`, initialized `docs/deploy/AGENT_STATE.md` and `docs/deploy/READY_REPORT.md`.
- [x] G1 (`bec27277`): Centralized `ROOT_DOMAIN`-derived URLs/hosts (`packages/config/src/urls.ts`, `urls.test.ts` 5/5 tests), updated services/AI/auth client/shell pages/bridge URL guards, added `isAllowedHost` 421 host validation in `apps/app/src/proxy.ts` and `apps/accounts/src/proxy.ts`. (`go test` in `apps/tally-bridge` NOT RUN — no `go` binary.)
- [x] G2: Updated `packages/auth/src/config.ts` (`ROOT_DOMAIN` cookie domain derivation, `localtest.me` HTTP cross-subdomain cookies, prod HTTPS requirement), `security-service.ts` (Resend production OTP/email delivery via `AUTH_FROM_EMAIL`, parent-domain WebAuthn `resolvePasskeyRpId`, dynamic `buildClearSessionCookies`), unit tests (`11/11` passed), and proved live cross-subdomain auth & `evil.localtest.me` `421` in Playwright (`apps/app/e2e-cross-subdomain/cross-subdomain-auth.spec.ts` passed in `17.0s`).

## INTERFACES
- `@indisoftpro/config/urls`: central URL/host helpers + `isAllowedHost`, `getDefaultFromEmail`, `validateReturnTo`.
- `@indisoftpro/auth`: `getAuthRuntimeConfig`, `getTrustedAuthOrigins`, `emitAuthEmail` (Resend in prod), `buildClearSessionCookies`, `resolvePasskeyRpId` (parent `ROOT_DOMAIN`).
- `apps/app/package.json`: `test:e2e:cross-subdomain` (`playwright.cross-subdomain.config.ts`).

## DECISIONS
- **D-1..D-8** applied per specification (`ROOT_DOMAIN` derived; `example.test` placeholder in templates; invite-only signup & demo off by default; HSTS `300`; CSP `Report-Only`; session-based tenant; `.ROOT` domain risk documented).
- Isolated `playwright.cross-subdomain.config.ts` (ports `3302`/`3303`, `ROOT_DOMAIN=localtest.me`, Chromium host-resolver mapping) so host-scoped `localhost` E2E specs remain unaffected.

## KNOWN_ISSUES
- `go` toolchain not installed locally (`apps/tally-bridge` verified by inspection only; flagged `NOT RUN` in `READY_REPORT.md`).

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git status --short
```
