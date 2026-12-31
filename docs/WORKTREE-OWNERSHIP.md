# Coridawn Parallel Worktree Ownership & Port Map

> **Goal:** Execute Waves 1–10 in parallel across isolated git worktrees with **zero merge conflicts**, **zero port collisions**, and **single-writer governance** on shared core files.

## Coordinator-Only Single-Writer Rules

ONLY the **Coordinator** (`D:\coridawn\coridawn-desktop`, branch `main`) may:

1. Assign final sequential DB migration timestamps/numbers in `packages/db/migrations/` when merging a lane branch into `main`. (Workers draft migrations with a lane-scoped placeholder name such as `DRAFT_<lane>_<slug>.sql` and never edit applied historical migrations.)
2. Merge lane branches into `packages/kernel/**` and resolve any accounting-invariant conflicts.
3. Update `docs/BACKLOG.md` checkboxes (`- [x]`), `docs/STATE.md`, and `docs/WORKTREE-OWNERSHIP.md`.
4. Run full-repo verification gates (`pnpm typecheck`, `pnpm lint`, `pnpm verify:schema-drift`, `pnpm verify:invariants`, `pnpm test:audit`, `pnpm exec turbo run test --concurrency=2`, `pnpm build`, `node scripts/gen-modules.mjs --check`, `pnpm qa:bundle-check`).

## The 7 Collision-Free Parallel Lanes

| Lane            | Worktree Path                                     | Branch                                                                   | Exclusive Ownership                                                                                                                                                                                                                                      | App Port | Accounts Port | Postgres Port |
| --------------- | ------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ------------- | ------------- |
| **Coordinator** | `D:\coridawn\coridawn-desktop`                    | `main` (Wave 0: `fix/p0-00-green-baseline`)                              | `packages/kernel/**`, `packages/db/migrations/` (numbering/merges), `docs/BACKLOG.md`, `docs/STATE.md`, `docs/WORKTREE-OWNERSHIP.md`, root configs                                                                                                       | `3300`   | `3301`        | `54340`       |
| **Lane A**      | `D:\coridawn\coridawn-desktop-auth-onboarding`    | `feat/lane-a-auth-billing` (current: `fix/datagrid-provider-context`)    | `apps/accounts/**`, `packages/auth/**`, `apps/app/src/app/(auth)/**`, `apps/app/src/app/api/webhooks/cashfree/**`, `apps/app/src/modules/onboarding/**`, `apps/app/src/modules/billing/**`                                                               | `3310`   | `3311`        | `54341`       |
| **Lane B**      | `D:\coridawn\coridawn-desktop-ai`                 | `feat/lane-b-capture-ai` (current: `coridawn/ai-copilot-overhaul`)       | `packages/ai/**`, `apps/app/src/app/(shell)/capture/**`, `apps/app/src/modules/capture/**`, `apps/app/src/modules/copilot/**`, `apps/app/src/app/api/ai/**`, `apps/app/src/app/api/capture/**`                                                           | `3320`   | `3321`        | `54342`       |
| **Lane C**      | `D:\coridawn\coridawn-desktop-ui`                 | `feat/lane-c-ui-hybrid` (current: `ui/manual-edits`)                     | `packages/ui/**`, `apps/app/src/components/shell/**`, `apps/app/src/components/data-grid/**`, `apps/app/src/components/dashboard/**`, `apps/app/src/app/globals.css`, `apps/desktop/**` (Tauri v2), `apps/mobile/**` (PWA/Capacitor)                     | `3330`   | `3331`        | `54343`       |
| **Lane D**      | `D:\coridawn\coridawn-desktop-cpc`                | `feat/lane-d-cpc-controlling` (current: `feat/cpc-and-voucher-overhaul`) | `packages/services/src/cpc/**`, `packages/services/src/bank/**`, `packages/services/src/controlling/**`, `apps/app/src/modules/cpc/**`, `apps/app/src/modules/banking/**`, `apps/app/src/modules/close/**`, `apps/app/src/app/(shell)/reports/**`        | `3340`   | `3341`        | `54344`       |
| **Lane E**      | `D:\coridawn\coridawn-desktop-connectors` _(new)_ | `feat/connectors-foundation`                                             | `apps/tally-bridge/**`, `packages/importers/**`, `packages/services/src/connectors/**`, `apps/app/src/modules/connectors/**`, `apps/app/src/app/api/connectors/**`, `apps/app/src/app/api/webhooks/whatsapp/**`, `apps/app/src/app/api/webhooks/meta/**` | `3350`   | `3351`        | `54345`       |
| **Lane F**      | `D:\coridawn\coridawn-desktop-demo`               | `feat/lane-f-demo-e2e` (current: `feat/po-warning-valuation-and-demo`)   | `scripts/demo/**`, `scripts/seed-demo.ts`, `apps/app/src/app/demo/**`, `apps/app/src/modules/demo/**`, `apps/app/e2e/**`, `packages/testing/**`                                                                                                          | `3360`   | `3361`        | `54346`       |

## Additional Existing Worktrees (Archive / Reference)

These sibling worktrees exist locally and are clean (no uncommitted edits). Check their ahead/behind status before pruning or rebasing:

- `D:\coridawn\coridawn-desktop-datagrid` (`fix/globals-css-brace`) — 1 commit ahead, 17 behind `main`
- `D:\coridawn\coridawn-desktop-docs` (`feat/component-docs`) — 24 commits ahead, 90 behind `main`
- `D:\coridawn\coridawn-desktop-pr` (`feat/polaris-date-calendar-ui`) — 1 commit ahead, 87 behind `main`
- `D:\coridawn\coridawn-desktop-workspace-hub` (`feat/workspace-hub-onboarding-v2`) — 3 commits ahead, 13 behind `main`

## Shared Rules Across Every Lane

1. Never edit files outside your lane's exclusive ownership column. If a cross-lane contract change is required, log a short note in the PR description / `docs/audit/OPEN-QUESTIONS.md` and let the Coordinator apply it during merge.
2. Never edit `packages/kernel/**`, `docs/BACKLOG.md`, or applied historical SQL migrations in `packages/db/migrations/`.
3. Never disable or weaken ESLint rules, RLS guards, money-law checks, or tests.
4. Keep `.env.local` unique per worktree using the assigned port block above (`APP_PORT`, `ACCOUNTS_PORT`, `DATABASE_URL` port). Never commit `.env.local`.
