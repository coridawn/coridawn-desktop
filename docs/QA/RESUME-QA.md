# RESUME-QA — where the QA hardening run picks up

Read this first. The **Next** block is the single source of truth for what to do now; the log
under it is append-only, newest last. Updated after every phase and at least every 60 minutes.

Authority for what exists: `docs/REALITY.md`. Authority for the target UI:
`docs/QA/posthog-reference.md` (31 screenshots, read from the files). Bug ledger:
`docs/QA/BUGS.md`. Cannot-do list: `docs/QA/BLOCKED.md`. Coverage matrix:
`docs/QA/COVERAGE.md`.

## Next

**PHASE 0 COMPLETE.** The user explicitly authorized dropping/recreating only this checkout's
`hisab_qa` database inside its own compose project on port 54340. All other destructive operations
remain prohibited.

1. [x] Dedicated compose project `hisab_qa`, own network, own volume, Postgres 17 on host port
       54340 (confirmed free at triage; the dev DB is on 54330 and an unrelated supabase stack owns
       54321–54329 — neither may be touched or stopped).
2. [x] Scripts `qa:up`, `qa:reset`, `qa:down`, `qa:doctor`. Guards refuse any `DATABASE_URL`
       whose database is not `hisab_qa` while `QA_MODE=1`.
3. [x] Build both production apps and start them on 3300 (app) / 3301 (accounts); both root
       endpoints returned HTTP 200.
4. [x] `qa:doctor` checks Node, pnpm, Docker, ports 3000/3001/3200/3231/54340, DB connectivity,
       Chromium, migrations applied, FORCE RLS on every company table.
5. [x] `pnpm qa:reset && pnpm qa:doctor` green twice consecutively. Reset output:
       [run 1](./evidence/phase-0/qa-reset-run-1.txt), [run 2](./evidence/phase-0/qa-reset-run-2.txt).
       Doctor output: [run 1](./evidence/phase-0/qa-doctor-run-1.txt), [run 2](./evidence/phase-0/qa-doctor-run-2.txt).

**PHASE 1 COMPLETE — test-only sign-in harness.**

**Next: PHASE 2 — baseline sweep.** Do not begin it until Phase 1 is committed.

### Open S0/S1

- BUG-005 S1 — hosted-model daily cap stored but not enforced.
- BUG-007 S1 — `tenancy.test.ts` stress flake, once returned 0 rows; unexplained.
- BUG-003 S1 — shell AI panel is a static placeholder.
- BUG-008 S1→S2 — `docs/ui/PATTERNS.md` / `COPY.md` missing, so the overhaul has not happened.
- S0 count: 0.

### Evidence paths so far

- `docs/QA/evidence/phase-0/` — reset and doctor outputs for both successful gate runs; production
  app build/start and endpoint verification.
- `docs/QA/evidence/phase-1/` — owner dashboard screenshot and Phase 1 verification summary.

## Log

### START — 2026-10-31

- Step 1: `docs/QA/RESUME-QA.md` did not exist → started at PHASE 0.
- Step 2: read `REALITY.md`, `HANDOVER.md`, `RESUME.md`, `STATE.md` (skim), `ui-requests.md`,
  `posthog-ui-spec.md`, `posthog-ai-ui-spec.md`, `ca-signoff.md` (headings). Inherited state:
  `pnpm gate` 11/11 green with 2 KNOWN-RED (`lint`, `skipped`); **no browser evidence for any
  signed-in screen**; S1–S20 stories all NOT RUN.
- Step 3: opened all 31 files in `docs/reference/posthog/` and wrote
  `docs/QA/posthog-reference.md` — per-screenshot layout notes, capture artefacts to exclude,
  14 rules the screenshots establish, and the specific deltas they force on our build. Verified
  one screenshot (121) line-by-line against the notes.
- Step 4: branch `qa-hardening` already existed at `integration` (0 commits ahead) — reused, not
  recreated. Created `docs/QA/{RESUME-QA,BUGS,BLOCKED,COVERAGE}.md` and `docs/QA/evidence/`.
  Seeded BUGS.md with 15 inherited defects (0 S0, 4 S1, 8 S2, 3 S3).
- Triage finding: `D:\tally-dump\v3` **does exist** on this machine, so the kernel
  `describe.skipIf(!dumpDir)` skip is removable and the `.gate/known-red.json` "skipped" reason
  is partly stale. Also `.gate/known-red.json` still describes 69 `apps/app` errors when the
  current red is 87 in `packages/ui` — the recorded reason is wrong as well as the count
  (BUG-001, BUG-002).

### PHASE 0 — safe setup progress

- Added the checkout-owned `hisab_qa` Postgres 17 stack on `127.0.0.1:54340`, lifecycle/doctor
  scripts, QA-mode target guards, and idempotent GST state reference seeding.
- Applied 15 Drizzle migrations and 9 lane migrations without dropping/recreating the database.
  The latest `qa:doctor` output is [qa-doctor.txt](./evidence/phase-0/qa-doctor.txt) and records
  Chromium, database connectivity, and FORCE RLS on all 55 company tables.
- Targeted ESLint and `@indisoftpro/db` typecheck passed; QA target tests passed 5/5. Importing
  Drizzle config with a non-QA URL in QA mode refused before connecting. Vitest configs now
  prefer this checkout's QA DB when provisioned, while explicit URLs retain precedence.
  `qa:reset` without explicit authorization refused before mutation.
- Production builds for `@indisoftpro/app` and `@indisoftpro/accounts` passed; both were started
  under QA mode on ports 3300/3301 and returned HTTP 200. See
  [qa-production-apps.txt](./evidence/phase-0/qa-production-apps.txt).
- After explicit authorization, `qa:reset` followed by `qa:doctor` passed twice consecutively.
  Both reset outputs and doctor reports are linked above. BLK-031 is cleared; Phase 1 can proceed.

### PHASE 1 — complete

- Reviewed the preserved `qwen-wip` stash with `git stash show -p`; the stash remains intact.
- Ported only the Phase 1 e2e base-URL/port changes. Other stashed edits remain unapplied.
- Added the guarded Better Auth QA session helper and QA-only routes to both apps; verified the
  route markers are absent from production bundles and both endpoints return 404 in production.
- Added Playwright session/company helpers and browser coverage for owner dashboard access,
  viewer write denial, sign-in redirects, onboarding entry, company limit, sign-out, and unsafe
  callback rejection. The dashboard screenshot is
  [owner-dashboard.png](./evidence/phase-1/owner-dashboard.png).
- Replaced the accounts redirect-matrix skips and made the real Tally replay an explicit test.
  Accounts browser tests passed 9/9; app browser tests passed 8/8; real Tally replay passed 1/1.
- The selected gate passed workspace tests, app smoke/crawl, and the zero-skip detector. Service
  tests now run without file-level parallelism because concurrent DB-backed `beforeAll` hooks
  exceeded their timeout; all 12 service test files / 61 tests passed.
- Repeatable Better Auth `Cookie cache payload failed schema validation` warnings remain visible
  in passing authenticated browser runs. The invalid field is not confirmed; see BUG-016.
- Evidence and commands are recorded in [verification.txt](./evidence/phase-1/verification.txt).
- `qwen-wip` remains preserved at `stash@{0}`. Phase 1 changes are committed on `qa-hardening`.
