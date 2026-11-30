# Agent State — Go-Live Readiness

## NOW
- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Next 1 action:**
  1. G12: Run full gate (`pnpm typecheck`, `pnpm lint`, `pnpm test`, 3 builds, `qa:bundle-check`, `capture-bundle-budget.mjs`, Chromium Playwright `capture-e2e.spec.ts` + `route-crawl.spec.ts` + `test:e2e:cross-subdomain`), `pnpm qa:down`, clean-file + banned-phrase scan, verify `d:\indisoftpro` WIP untouched, finalize & commit `READY_REPORT.md` & `AGENT_STATE.md`.

## DONE
- [x] Setup (`3cc39f76`) through G9 (`8b307e73`): See `READY_REPORT.md`.
- [x] G10 & G11: Updated `.github/workflows/ci.yml` (`web` env, bundle checks, cross-subdomain E2E), wrote `docs/deploy/{RELEASE,ENV,DNS,SMOKE}.md` and zero-dependency `scripts/smoke-live.mjs` (`--help` verified).

## INTERFACES
- Operator CLI scripts: `node scripts/db-prod-preflight.mjs`, `pnpm db:migrate:prod -- --confirm-host <host>`, `pnpm db:seed:reference`, `node scripts/smoke-live.mjs --root <domain>`.

## DECISIONS
- **D-1..D-8** applied per specification; **Vercel Hobby plan** targeted.

## KNOWN_ISSUES
- `go` toolchain not installed locally (`apps/tally-bridge` verified by inspection only; flagged `NOT RUN` in `READY_REPORT.md`).

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git status --short
```
