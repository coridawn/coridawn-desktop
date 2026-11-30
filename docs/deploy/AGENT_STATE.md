# Agent State — Go-Live Readiness

## NOW
- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Next 3 actions:**
  1. G9: Create `apps/app/src/app/api/internal/jobs/tick/route.ts` (`timingSafeEqual` `CRON_SECRET`, Postgres advisory lock overlap guard, `runDueJobs`), Hobby daily cron (`0 5 * * *`) in `apps/app/vercel.json`, disabled GH cron template + Pro upgrade note, and unit tests.
  2. G10 & G11: CI workflow updates, `RELEASE.md`, `ENV.md`, `DNS.md`, `SMOKE.md`, `smoke-live.mjs`.
  3. G12: Final full gate + QA cleanup + clean-file/banned-phrase check + finalize `READY_REPORT.md` & `AGENT_STATE.md`.

## DONE
- [x] Setup (`3cc39f76`) through G7 (`0c20ebd0`): See `READY_REPORT.md`.
- [x] G8: Created `scripts/db-prod-preflight.mjs`, `scripts/db-migrate-prod.mjs` (`db:migrate:prod` gated by `--confirm-host` + `PROD_MIGRATE=YES`), `docs/deploy/sql/create-app-role.sql`, `scripts/db-seed-reference.ts` (`db:seed:reference`), and `docs/deploy/DATABASE.md`. Verified all against `hisab_qa`.

## INTERFACES
- Root scripts: `pnpm db:migrate:prod`, `pnpm db:seed:reference`.
- SQL: `docs/deploy/sql/create-app-role.sql`.

## DECISIONS
- **D-1..D-8** applied per specification; **Vercel Hobby plan** targeted (`maxDuration: 60`, daily cron `0 5 * * *` with Pro hourly upgrade documented).

## KNOWN_ISSUES
- `go` toolchain not installed locally (`apps/tally-bridge` verified by inspection only; flagged `NOT RUN` in `READY_REPORT.md`).

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git status --short
```
