# Release State (`chore/release-prep`)

## DECISIONS
- **[2026-11-30 15:41 IST — MID-RUN COURSE CORRECTION: GITHUB ORG REPOS (`LAYOUT = B`)]**
  - **LAYOUT = B** (active):
    - `coridawn-desktop` (`https://github.com/coridawn/coridawn-desktop.git`): full product monorepo (`apps/app`, `apps/accounts`, `apps/tally-bridge`, all `packages/*`, `scripts`, `docs`, `content`, CI).
    - `coridawn-website` (`https://github.com/coridawn/coridawn-website.git`): `apps/web` standalone (self-contained root layout, own lockfile & CI).
    - `coridawn-auth` (`https://github.com/coridawn/coridawn-auth.git`): left untouched and empty (reserved / can be archived; document in `OWNER_NEXT_STEPS.md`).
  - Supersedes pushing to `tanishq-xin/isp` or `indisoftpro-*` Vercel project names; `tanishq-xin/isp` & `tanishq-coridawn/*` stay untouched (note: Phase B secret rotation of `postgres.ujonrnbwkpcfnqdshnty` already in `tanishq-xin/isp` history remains recorded as urgent owner security action, AND verify clean history on new repos via filter-repo before pushing!).
- **[2026-11-30 15:08 IST]** Keep `PROD_ENABLED=false`, `d:\indisoftpro` WIP untouched, no production DB access, no secret values printed/committed.

## NOW
- **Branch:** `chore/release-prep` in `D:\wt-capture` (base archive; split happens ONLY in temp clones).
- **Current Phase:** Phase S1 (Read-only dependency graph & `SPLIT_PLAN.md`) + Org repo `git ls-remote` check.

## DONE
- [x] Setup + Phase A + Phase B (`4024c5f2`): Recon + secrets/history scan (`alter-audit-direct.mjs` found in history) + `.gitattributes`/`.editorconfig`.
- [x] Phase C.1 (`dfd160f1`): Hardened `.gitignore`, deleted stray `{`, `.tenancy-old.txt`, and 7 obsolete db scripts (`alter-audit-direct.mjs`, etc.).
- [x] Phase C.2 (`e55715a1`): `private: true` + `license: UNLICENSED` in all 17 manifests; added/updated `README.md`, `docs/README.md`, `CHANGELOG.md`, `scripts/README.md`, `docs/STATE.md`.
- [x] Phase C.3 (`77141603`): Fixed `?pgbouncer=true` defect, documented IPv4 session pooler `:5432`, added `seedGstStates` to `db:seed:reference`, fixed POSIX `ignoreCommand` across `vercel.json`s.
- [x] Phase D Clean-Clone Partial (`task-2949`, `D:\temp-release-check` cleaned up):
  - PASS: `git clone` (6.7s), `pnpm install --frozen-lockfile` (101s), `pnpm typecheck` 16/16 (381.6s), `pnpm lint` 15/15 0 errors / 110 pre-existing warnings (108s), `pnpm qa:up` (18.7s), `pnpm db:migrate` Drizzle + 73 lane migrations + HSN seed (25.2s), `scripts/qa-seed.ts` (7.6s).
  - TIMEOUT (`pnpm test` exit 1): `@indisoftpro/db` `src/__tests__/tenancy.test.ts:117` (`cross-tenant denial under concurrency: 50 parallel transactions across 3 companies, repeated 20 times`) hit `20000ms` testTimeout under 13-way parallel `turbo run test` CPU contention (`19/20` db tests passed, `auth` 12/12, `contracts` 16/16, `accounts` 16/16, `config` 57/57, etc. before Turbo halted). Placeholder builds & Playwright NOT RUN in `task-2949` due to that halt; full per-repo clean-clone proofs run in Phase S2.

## BLOCKERS / WATCH ITEMS
- **B-1:** Owner must rotate `postgres.ujonrnbwkpcfnqdshnty` password (`aws-0-ap-southeast-2.pooler.supabase.com`) — exposed in `tanishq-xin/isp` git history (`alter-audit-direct.mjs`). Must NOT enter `coridawn/*` history cleanly filtered for S2 (re-scan full history of every split repo before push!).
- **B-2:** `gh` CLI missing / check `git-filter-repo` availability.

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git log --oneline -6
```
