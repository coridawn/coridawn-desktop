# Agent State — Go-Live Readiness

## NOW
- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Next 2 actions:**
  1. G10 & G11: Update `.github/workflows/ci.yml`, write `docs/deploy/{RELEASE,ENV,DNS,SMOKE}.md` and `scripts/smoke-live.mjs`, verify `--help` & syntax.
  2. G12: Final full gate (`typecheck`, `lint`, `test`, 3 builds, `capture-bundle-budget.mjs`, `qa:bundle-check`, Chromium Playwright `capture-e2e.spec.ts` + `route-crawl.spec.ts` + `test:e2e:cross-subdomain`), `qa:down`, banned-phrase/clean-file check, finalize `READY_REPORT.md` & `AGENT_STATE.md`.

## DONE
- [x] Setup (`3cc39f76`) through G8 (`5a4f231b`): See `READY_REPORT.md`.
- [x] G9: Created `packages/services/src/automation/tick.ts` (`verifyCronSecret` via `timingSafeEqual`, `executeJobsTick` with Postgres advisory lock overlap guard), `apps/app/src/app/api/internal/jobs/tick/route.ts` (`POST`/`GET`), Hobby daily cron `"0 5 * * *"` in `apps/app/vercel.json`, optional `.github/workflows/jobs-tick.yml.example`, and `jobs-tick.test.ts` (`4/4` passed + `services`/`app` typechecks).

## INTERFACES
- `POST|GET /api/internal/jobs/tick`: protected by `CRON_SECRET` (`Authorization: Bearer <CRON_SECRET>` or `x-cron-secret`) and advisory lock `84291041`.

## DECISIONS
- **D-1..D-8** applied per specification; **Vercel Hobby plan** targeted (`0 5 * * *` daily cron, Pro upgrade to `0 * * * *` hourly documented).

## KNOWN_ISSUES
- `go` toolchain not installed locally (`apps/tally-bridge` verified by inspection only; flagged `NOT RUN` in `READY_REPORT.md`).

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git status --short
```
