# Shared-Edit Risk Map vs `feat/gamification`

**Current Branch:** `fix/production-readiness`  
**Parallel Branch Checked:** `feat/gamification` (`D:\wt-gamify`)  
**Verification Date:** 2026-11-26

## 1. Copilot & Stock-Fixes Track Overlap (`copilot-p0~1..HEAD` + Phase 6 working tree ∩ `main...feat/gamification`)

Out of **45 files** modified or created during Phases 0–6 of the Copilot Overhaul & Stock Group Fix mission, only **5 files** intersect `git diff --name-only main...feat/gamification` (plus the Phase 6 summary file listed under `docs/copilot-overhaul/`):

| File                               | Gamification Usage                                                                                               | Copilot Overhaul Change                                                                                                                                                                          | Merge Risk                                       |
| :--------------------------------- | :--------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------- |
| `packages/ai/src/sdk/prompt.ts`    | Adds optional `personaToneBlock?: string \| null` in `CompactPromptInput`, appended strictly after `CORE RULES`. | Extended `CompactPromptInput` with `workspaceSnapshot`, `authorizedCompanies`, and `userPreferences` while keeping `personaToneBlock` signature and post-`CORE RULES` placement verbatim intact. | **Low** (same field + injection order preserved) |
| `packages/i18n/src/messages/en.ts` | Appends `gamification` namespace keys at file end.                                                               | Appended `copilot` namespace keys at its own dedicated section.                                                                                                                                  | **Low** (orthogonal additive namespace)          |
| `packages/i18n/src/messages/hi.ts` | Appends `gamification` namespace keys at file end.                                                               | Appended `copilot` namespace keys in Hindi (`hi`) in its own dedicated section.                                                                                                                  | **Low** (orthogonal additive namespace)          |
| `packages/db/src/schema/index.ts`  | Appends gamification schema export.                                                                              | Appended `export * from "./copilot-feedback";` at bottom.                                                                                                                                        | **Low** (single additive export line)            |
| `apps/app/src/app/globals.css`     | Theme/gamification utility additions.                                                                            | Appended `.indi-stream-reveal` (`@keyframes indiStreamMask`) and `@media (prefers-reduced-motion: reduce)` rule at EOF.                                                                          | **Low** (additive EOF CSS block)                 |

## 2. Earlier Branch Overlap (Pre-Phase-0 commits already on `fix/production-readiness`)

The remaining **8 files** reported by `git diff --name-only main...HEAD` ∩ `git diff --name-only main...feat/gamification` belong to pre-Phase-0 commits on `fix/production-readiness` and had **zero edits** during Copilot Phases 0–6:

- `apps/app/package.json`
- `apps/app/src/app/(shell)/home-view.tsx`
- `apps/app/src/app/(shell)/settings/[[...section]]/page.tsx`
- `apps/app/src/components/shell/app-frame.tsx`
- `apps/app/src/components/shell/frame-header.tsx`
- `apps/app/src/config/nav-manifest.ts`
- `packages/contracts/src/index.ts`
- `pnpm-lock.yaml`

## 3. Explicit Zero-Touch Verification

Verified `0` files matching `gamif` were touched in Phases 0–6 (`packages/gamification/**`, `docs/gamification/**`, `packages/db/migrations/*gamify*`, gamification routes/components remain completely untouched). Workspace Review mounts through `apps/app/src/components/shell/ai-panel-context.tsx`, keeping `app-frame.tsx` untouched.
