# Copilot Overhaul & Stock Group Fixes — Phase Summary (P0–P6)

**Branch:** `fix/production-readiness`  
**Workspace:** `D:\indisoftpro`  
**Status:** Verified & Ready for Merge Review

---

## Commit, Tag & Bundle Ledger

| Phase   | Tag                | Commit          | Bundle                                          | Scope                                                                                                                                                                                                                                                                            |
| :------ | :----------------- | :-------------- | :---------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Phase 0 | `copilot-p0`       | `8a08e2d6`      | `D:\backups\coridawn-copilot-copilot-p0.bundle` | Audit & Shared-Edits risk map (`AUDIT.md`, `SHARED-EDITS.md`)                                                                                                                                                                                                                    |
| Phase 1 | `copilot-p1`       | `be2c066f`      | `D:\backups\coridawn-copilot-copilot-p1.bundle` | Stock Group unfiltered Table pagination fix (`pageSize: 50`, `DataGridPagination`, `pageIndex: 0` reset) + `revalidateInventoryPaths()` + DB integration test                                                                                                                    |
| Phase 2 | `copilot-p2`       | `4051bb7d`      | `D:\backups\coridawn-copilot-copilot-p2.bundle` | Copilot Intelligence: workspace/entity/settings vision, strict membership-scoped cross-company portfolio tools, tool-slug leak scrubber, `stepCountIs(6)`, `experimental_repairToolCall`, typed stream events (`data-indi-*`), preserved `personaToneBlock` hook                 |
| Phase 3 | `copilot-p3`       | `09ff2985`      | `D:\backups\coridawn-copilot-copilot-p3.bundle` | Sidekick UX: GPU `mask-image` `StreamingMarkdown`, pinned collapsible `TodoPlanCard`, docked `ClarificationDock` (`1–9` shortcuts), Expand/Compact `AiPanel` toggle, top-anchored user turn scroll + Jump to latest, Recents popover, `en` + `hi` i18n                           |
| Phase 4 | `copilot-p4`       | `4138a0b0`      | `D:\backups\coridawn-copilot-copilot-p4.bundle` | Staged Workspace Changes card (`Ready to review` → `Start review`), slide-over `WorkspaceReviewFrame` (`@coridawn/ui` + Hugeicons), server-action commit (`commitStagedWorkspaceChangeAction`), post-save verification turn                                                      |
| Phase 5 | `copilot-p5`       | `0106f366`      | `D:\backups\coridawn-copilot-copilot-p5.bundle` | Web Audio DSP Voice Engine (`Highpass` / `DynamicsCompressor` / RMS VAD), domain vocabulary transcription hints, `ai_message_feedback` / `ai_user_preference_memory` / `ai_eval_candidate` FORCE RLS migration, Thumbs Down reason chips, `/dev/ai-evals`, DPDP `AiMemoryDialog` |
| Phase 6 | `copilot-p6-final` | _(this commit)_ | `D:\backups\coridawn-copilot-p6-final.bundle`   | Composer flex-wrap overflow fix in `PromptInput`, full Chromium E2E spec (`launch-copilot-and-stock-fixes.spec.ts`), full gate verification, `PHASE-SUMMARY.md` & `SHARED-EDITS.md`                                                                                              |

## Pre-Migration DB Backup & Additive Migration

- **Pre-P5 Backup:** `D:\backups\indisoftpro_copilot_pre_p5.sql` (4,118,162 bytes)
- **Additive Migration:** `packages/db/migrations/202611261110_copilot_feedback-memory.sql`
  - Tables: `ai_message_feedback`, `ai_user_preference_memory`, `ai_eval_candidate`
  - Applied cleanly to both `indisoftpro_test` (`54330`) and `hisab_qa` (`54340`) via `pnpm db:migrate:lanes`.
  - Every table enforces `ENABLE + FORCE ROW LEVEL SECURITY` + `GRANT SELECT, INSERT, UPDATE, DELETE ... TO "app"`.

## Observed Verification Results (Final Code State)

- **`pnpm lint`** (run across all 15 workspace packages prior to final `prompt-input.tsx` wrap tweak, followed by `pnpm --filter @coridawn/ui lint` and `pnpm --filter @coridawn/app exec eslint e2e/launch-copilot-and-stock-fixes.spec.ts`): **0 errors** across all packages.
- **`pnpm typecheck`** (run across all packages prior to final tweak, followed by `pnpm --filter @coridawn/ui typecheck` and `pnpm build` Next TypeScript checks): **0 errors**.
- **`pnpm build` + `pnpm qa:bundle-check`**: Built `@coridawn/app` and `@coridawn/accounts` cleanly (`2 successful, 2 total`); `qa:bundle-check` returned `PASS: no QA session route or secret marker in either production bundle.`
- **Unit & Non-`BYPASSRLS` RLS Integration Tests**:
  - `@coridawn/ai`: `6 test files, 103 tests passed` (incl. `copilot-brain.test.ts`).
  - `@coridawn/i18n`: `2 test files, 51 tests passed`.
  - `@coridawn/db`: `4 test files, 18 tests passed` (`qa-target`, `smoke`, `rls-meta`, `tenancy`).
  - `@coridawn/services` (targeted Phase 1–5 suites): `4 test files, 14 tests passed` (`masters-p1-hierarchy-and-tax.test.ts`, `sdk-tools.test.ts`, `cross-company-rls.test.ts`, `feedback-memory-rls.test.ts` verified with `SET LOCAL ROLE app`).
- **Playwright Chromium E2E (`3 passed (38.2s)`)**:
  - `e2e/launch-copilot-and-stock-fixes.spec.ts` — Verified >10 Stock Groups unfiltered Table visibility + UI creation + persistence across reload; `Ctrl+/` Copilot panel; zero Send/Live-Voice composer collision; `TodoPlanCard`, `ClarificationDock`, `StagedChangesCard`, `copilot-top-anchor-spacer`; Workspace Review save persisting `"Solar Panel 450W"` into live `hisab_qa` Postgres `stock_item`; Thumbs Down feedback (`"Too wordy"`) -> `AiMemoryDialog` (`response verbosity`); Dark Mode + reduced motion + 390px mobile layout.
  - `e2e/launch-p9-prod-safety.spec.ts` — Verified `/dev/ai-evals` and other dev/QA routes are unreachable in production builds.
  - `e2e/route-crawl.spec.ts` — Verified all same-origin links respond `< 400` with zero page/console errors.
- **ReUI Static Check** across all 45 Copilot-modified files: **0 hits** in `.tsx`/`.css` for raw hex colors, `transition-all`, `asChild`, or arbitrary `w-[...px]` / `h-[...px]`.
