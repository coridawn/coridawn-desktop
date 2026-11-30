# Agent State — Go-Live Readiness

## NOW
- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Next 3 actions:**
  1. G1: Extend `@indisoftpro/config/urls` with `ROOT_DOMAIN` + `WWW_URL` + `isAllowedHost`, route hardcoded hostnames/localhost/vercel.app, harden `apps/tally-bridge` HTTPS check + host validation in proxies.
  2. G2: Cross-subdomain auth (`Domain=.<ROOT>`, WebAuthn `rpID=ROOT_DOMAIN`, `AUTH_FROM_EMAIL`), prove with Playwright on `accounts.localtest.me` / `app.localtest.me`.
  3. G3: Build minimal static-leaning `apps/web` marketing site (`noindex` until `SITE_INDEXING=on`) + clean third-party brand strings.

## DONE
- [x] Setup `feat/deploy-ready` off `855985ad`, read `docs/capture/AGENT_STATE.md` + `MASTER_DIGEST.md`, initialized `docs/deploy/AGENT_STATE.md` and `docs/deploy/READY_REPORT.md`.

## INTERFACES
- Pending G1–G11.

## DECISIONS
- **D-1..D-8** applied per specification (`ROOT_DOMAIN` derived; `example.test` placeholder in templates; invite-only signup & demo off by default; HSTS `300`; CSP `Report-Only`; session-based tenant; `.ROOT` domain risk documented).
- Never hardcode `coridawn.com` or `cordawn.in` (all runtime URLs derive from `ROOT_DOMAIN` + optional overrides).

## KNOWN_ISSUES
- None yet.

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git status --short
```
