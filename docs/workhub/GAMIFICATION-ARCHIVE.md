# Gamification Archive Reference Index

**Status:** Abandoned / Archived (never merged into `main`, never deleted)  
**Worktree Path:** `D:\wt-gamify` (branch `feat/gamification`, head `fdede8b8`)  
**Backup Bundles:** `D:\backups\coridawn-gamify-*.bundle` (including `coridawn-gamify-p10-final.bundle` and `coridawn-gamify-r2.bundle`)  
**Key Tags:**

- `gamify-p10-final` (`342f5054`) — Original Phases 1–10 completion (all engines + telemetry + DPDP + league/perks/health engines)
- `gamify-r2` (`fdede8b8`) — UI redesign iteration (`Play` shell, Daily Session, Starter Path, Vacation Mode)

---

## How to Read & Port Safely

Always inspect archived files directly from git history — **never merge `feat/gamification` and never copy its old Play UI components**:

```powershell
# List files in the archived package
git ls-tree -r --name-only gamify-p10-final -- packages/gamification

# Inspect a specific file cleanly
git show gamify-p10-final:packages/gamification/src/health-score/score.ts
git show gamify-p10-final:packages/gamification/src/__tests__/health-score-pure.test.ts
```

When porting in **M5** or **M7**:

1. Copy ONLY pure TypeScript logic + its unit test suite into the new `feat/workhub` structure.
2. Adapt table/service imports cleanly to the new `feat/workhub` schema (do not drag in unused `gamify_*` routes, perks store, hearts/lives, or Play overlay chrome).
3. Verify ported unit tests pass under `vitest`.

---

## Inventory of Reusable Pure Modules (Verified via `git ls-tree gamify-p10-final`)

| Purpose                                      | Archived Source Path                                                         | Matching Tests to Port With It                                                                   | Target Milestone |
| :------------------------------------------- | :--------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------- | :--------------- |
| **IST Date & FY Helpers**                    | `packages/gamification/src/ist-date.ts`                                      | `packages/gamification/src/__tests__/ist-date-and-rules.test.ts`                                 | M5 / M7          |
| **Business Health Score Engine (0–1000)**    | `packages/gamification/src/health-score/{config,pillars,score,index}.ts`     | `packages/gamification/src/__tests__/health-score-pure.test.ts`                                  | M7               |
| **XP Ledger Rules, Daily Cap & Level Curve** | `packages/gamification/src/economy.ts`, `packages/gamification/src/rules.ts` | `packages/gamification/src/__tests__/ist-date-and-rules.test.ts`, `gamification-hygiene.test.ts` | M7               |
| **Compliance Due-Date Calendar Logic**       | `packages/gamification/src/compliance-calendar.ts`                           | `packages/gamification/src/__tests__/boss-bar.test.ts`                                           | M5 / M7          |
| **MSME 43B(h) Helper Logic**                 | `packages/gamification/src/msme.ts`                                          | Check callers in `compliance-calendar.ts` / tests                                                | M5               |
| **DPDP Privacy Masking Helpers**             | `packages/gamification/src/wrapped/mask.ts`                                  | `packages/gamification/src/__tests__/wrapped-pure.test.ts`                                       | Reference only   |

### Explicitly Excluded (Do NOT Port)

- `apps/app/src/modules/gamification/**` & `apps/app/src/components/gamification/**` (old Play UI & Session Shell)
- `packages/gamification/src/perks/**` (perks economy, Rule 46 cosmetic invoice templates)
- `packages/gamification/src/leagues/coop.ts` (peer co-op beyond hidden within-company Team Pulse counts)
- `apps/app/src/app/(shell)/play/**` & `apps/app/src/app/dev/play-ui/**`
