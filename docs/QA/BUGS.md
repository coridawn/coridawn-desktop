# BUGS — the single bug ledger

Seeded 31 Oct 2026 (QA hardening, START step 4). Every defect found by any phase gets a row
here and only here. `docs/QA/BASELINE.md`, `docs/QA/FINAL-REPORT.md` and commit messages
reference these ids; nothing is tracked in a second list.

Severity: **S0** data loss or wrong money · **S1** blocked flow · **S2** wrong or ugly ·
**S3** polish.

Rules of this ledger: a row is `OPEN` until the fix commit exists; `FIXED` requires both the
failing run before and the passing run after (T2); a row is only `CLOSED` when its regression
test is in the same commit as the fix and is green in the gate. KNOWN-RED entries in
`.gate/known-red.json` may only be deleted by pointing at a row here that is `CLOSED`.

| id | sev | route / area | repro | root cause | fix commit | regression test | status |
|----|-----|--------------|-------|-----------|-----------|-----------------|--------|
| BUG-001 | S2 | repo-wide lint | `pnpm lint` | 87 eslint errors, all inside `packages/ui`; `.gate/known-red.json` still describes the stale 69-error `apps/app` vouchers set, so the recorded reason is wrong as well as the count | — | — | OPEN (PHASE 2) |
| BUG-002 | S2 | `.gate` skipped-test detector | `pnpm gate` → skipped stage | 5 unconditional `test.skip()` in `apps/accounts/src/__tests__/e2e/redirect-matrix.spec.ts` (pending a sign-in harness) + 1 conditional `describe.skipIf(!dumpDir)` in kernel `migration-dump-replay.test.ts`. `D:\tally-dump\v3` **does exist** on this machine, so the second skip is removable | — | — | OPEN (PHASE 1 / 7) |
| BUG-003 | S1 | every page, shell AI panel | sign in, open the right-hand panel | `components/shell/ai-panel.tsx` is a static placeholder; the live assistant exists at `/assistant` but no compact component is exported, so the product's main AI entry point does nothing | — | — | OPEN (PHASE 3.9 / 5) |
| BUG-004 | S2 | every list on `DataGrid` | open `/vouchers`, read the console | `data-grid.tsx` forwards a ref its render function never accepts, so `DataGridRef` (`refresh`, `getTable`, `getSelectedRows`) is always null and React logs a dev warning | — | — | OPEN (PHASE 2) |
| BUG-005 | S1 | AI hosted model | set `GEMINI_API_KEY`, consent, exceed the daily cap | the per-company hosted-model cap is stored but never read, so nothing blocks or counts; unbounded provider spend and no clear message | — | — | OPEN (PHASE 3.9) |
| BUG-006 | S2 | invoice print / PDF | open a posted sale, print | "browser print only" — no server or headless PDF, so no IRN QR in a PDF and no amount-in-words | — | — | OPEN (PHASE 3.14) |
| BUG-007 | S1 | `packages/db` tenancy stress | `pnpm --filter @indisoftpro/db test` repeatedly | "50 parallel transactions × 20 runs" once returned 0 rows from `SELECT id FROM company`, then passed 3× on the same tree. Suspected connection-pool contention at 1000 concurrent transactions; never reproduced or explained | — | — | OPEN (PHASE 4.2) |
| BUG-008 | S2 | `docs/ui/` design contract | `ls docs/ui/` | `PATTERNS.md` and `COPY.md` do not exist, so every lane hand-rolled `Field`/`Stat`/`Detail`/banners and the banned-word list is unenforced — the UI overhaul has not happened | — | — | OPEN (PHASE 5) |
| BUG-009 | S3 | `/items`, `/stock`, `/parties` | compare markup with `packages/ui` | local `Field`/`Stat`/`Detail` helpers duplicated per screen instead of exported design-system components | — | — | OPEN (PHASE 5) |
| BUG-010 | S3 | `/stock` | reconcile a stock difference | hand-built `div` with `text-success`/`text-warning-foreground` instead of `CalloutBanner` | — | — | OPEN (PHASE 5) |
| BUG-011 | S2 | every list with filters | filter a list to nothing | `EmptyScene` (whole-scene empty) is used where a filtered-empty state is wanted, so "no results, clear filters" reads as "no data, start over" | — | — | OPEN (PHASE 5) |
| BUG-012 | S3 | `/reports/*` | open period + as-of pickers | `MoneyFilterRow` not adopted; period pickers are `Button` link groups | — | — | OPEN (PHASE 5) |
| BUG-013 | S2 | `/api/jobs/run` | POST without/with a wrong bearer secret | asserted only by unit tests; never exercised in a browser against a real runner, so replay-safety and 401 behaviour are unverified claims | — | — | OPEN (PHASE 3.10) |
| BUG-014 | S2 | e-invoice screens | generate then cancel an IRN | cancel window not enforced; MOCK badge presence on every IRN/QR surface is unverified in a browser | — | — | OPEN (PHASE 3.8) |
| BUG-015 | S1 | all signed-in screens | `pnpm test:e2e` | no spec can sign in (Google-OAuth-only, no session harness), so **every** signed-in screen is unverified in a browser and the S1–S20 story table is NOT RUN | — | — | OPEN (PHASE 1) |

## Counts

Found 15 · fixed 0 · open 15 · S0 0 · S1 5 · S2 8 · S3 3.
These are the defects inherited from the V1 sprint, not the ones the sweep will find.
