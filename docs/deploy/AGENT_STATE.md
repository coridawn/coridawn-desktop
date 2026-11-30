# Agent State — Go-Live Readiness

## NOW
- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Next 3 actions:**
  1. G2: Cross-subdomain auth (`Domain=.<ROOT>`, WebAuthn `rpID=ROOT_DOMAIN`, `AUTH_FROM_EMAIL`), prove with Playwright on `accounts.localtest.me` / `app.localtest.me`.
  2. G3: Build minimal static-leaning `apps/web` marketing site (`noindex` until `SITE_INDEXING=on`) + clean third-party brand strings.
  3. G4: Prod safety guards (`validateAppEnv` / `assertProductionEnv`), `SIGNUP_MODE=invite_only` + allowlist gate, `DEMO_COMPANY_ENABLED=false` default.

## DONE
- [x] Setup (`3cc39f76`): Created `feat/deploy-ready` off `855985ad`, initialized `docs/deploy/AGENT_STATE.md` and `docs/deploy/READY_REPORT.md`.
- [x] G1: Centralized `ROOT_DOMAIN`-derived URLs/hosts (`packages/config/src/urls.ts`, `urls.test.ts` 5/5 tests), updated services/AI/auth client/shell pages/bridge URL guards, added `isAllowedHost` 421 host validation in `apps/app/src/proxy.ts` and `apps/accounts/src/proxy.ts`. Scoped tests & typechecks passed. (`go test` in `apps/tally-bridge` NOT RUN — no `go` binary.)

## INTERFACES
- `@indisoftpro/config/urls`: exports `ROOT_DOMAIN`, `WWW_URL`, `ACCOUNTS_URL`, `APP_URL`, `WWW_ORIGIN`, `ACCOUNTS_ORIGIN`, `APP_ORIGIN`, `resolveUrls`, `normalizeRootDomain`, `extractHostname`, `isAllowedHost`, `getAllowedOrigins`, `wwwUrl`, `accountsUrl`, `appUrl`, `getClientWwwUrl`, `getClientAccountsUrl`, `getClientAppUrl`, `getDefaultFromEmail`, `validateReturnTo`, `safeRedirect`.

## DECISIONS
- **D-1..D-8** applied per specification (`ROOT_DOMAIN` derived; `example.test` placeholder in templates; invite-only signup & demo off by default; HSTS `300`; CSP `Report-Only`; session-based tenant; `.ROOT` domain risk documented).
- `appUrl("")` & `accountsUrl("")` omit trailing slash so template strings like `` `${accountsUrl("", process.env)}/sign-in` `` remain clean.
- `getClientAccountsUrl`/`getClientAppUrl`/`getClientWwwUrl` read static `process.env.NEXT_PUBLIC_*` and fall back in the browser to sibling subdomain derivation (`app.`/`accounts.`/`www.`) when no build-time public var is baked.

## KNOWN_ISSUES
- `go` toolchain not installed locally (`apps/tally-bridge` verified by inspection only; flagged `NOT RUN` in `READY_REPORT.md`).

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git status --short
```
