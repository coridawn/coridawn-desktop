# Agent State — Go-Live Readiness

## NOW

- **Branch:** `feat/deploy-ready` (off `feat/capture-w5-hardening` @ `855985ad`)
- **Status:** **G1–G12 COMPLETE.** Ready for owner review, `git push`, `main` merge, and live console setup per `docs/deploy/RELEASE.md`.

## DONE

- [x] Setup (`3cc39f76`) through G11 (`d99ea337`): All 11 go-live readiness tasks implemented and committed cleanly.
- [x] G12: Fixed `packages/auth/src/__tests__/config.test.ts` env isolation, removed `zod` from `packages/config/src/urls.ts` (shrunk `/s` route JS to `266.58 KB gz <= 291.48 KB`), removed literal `QA_SESSION_SECRET` from `packages/config/src/env.ts` (`qa-bundle-check.mjs` PASS), passed `pnpm typecheck`, `pnpm lint`, `pnpm test`, 3 production builds, Chromium Playwright (`capture-e2e.spec.ts`, `route-crawl.spec.ts`, `test:e2e:cross-subdomain`), `pnpm qa:down`, clean-file audit (`SUSPECT_TRACKED=0`), and finalized `docs/deploy/READY_REPORT.md`.

## INTERFACES

- See `docs/deploy/READY_REPORT.md`, `ENV.md`, `DNS.md`, `DATABASE.md`, `RELEASE.md`, `SMOKE.md`.

## DECISIONS

- **D-1..D-8** applied per specification; **Vercel Hobby plan** targeted (`maxDuration: 60`, daily cron `"0 5 * * *"` with Pro upgrade documented).

## KNOWN_ISSUES

- `go` toolchain not installed locally (`apps/tally-bridge` flagged `NOT RUN` in `READY_REPORT.md`).

## RESUME

```powershell
Set-Location D:\wt-capture
git log --oneline -12
```
