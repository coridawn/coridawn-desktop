# Shared-Edit Risk Map vs `feat/gamification`

**Current Branch:** `fix/production-readiness`  
**Parallel Branch Checked:** `feat/gamification` (`D:\wt-gamify`)

## Files Overlapping `feat/gamification` (`git diff --name-only main...feat/gamification`)
| File | Gamification Usage | Copilot Overhaul Plan | Merge Risk |
| :--- | :--- | :--- | :--- |
| `packages/ai/src/sdk/prompt.ts` | Adds optional `personaToneBlock?: string \| null` in `CompactPromptInput` appended after `CORE RULES`. | Preserve `personaToneBlock` signature and post-`CORE RULES` injection point intact while extending `CompactPromptInput` with `workspaceSnapshot`, `authorizedCompanies`, and `userPreferences`. | **Low** (keep identical field name + placement) |
| `packages/i18n/src/messages/en.ts` | Appends `gamification` namespace keys at file end. | Append `copilot` keys cleanly in its own dedicated namespace. | **Low** (additive sections) |
| `packages/i18n/src/messages/hi.ts` | Appends `gamification` namespace keys at file end. | Append `copilot` keys cleanly in its own dedicated namespace. | **Low** (additive sections) |
| `packages/db/src/schema/index.ts` | Exports `./gamification`. | Append `export * from "./copilot-feedback";` at bottom. | **Low** (additive single line) |

## Explicit Zero-Touch Boundaries
The Copilot & Stock Fixes track will **NOT** modify:
- `packages/gamification/**`, `docs/gamification/**`, `packages/db/migrations/*gamify*`
- `apps/app/src/components/shell/app-frame.tsx`, `apps/app/src/components/shell/frame-header.tsx`, `apps/app/src/app/(shell)/layout.tsx`
- `apps/app/src/app/(shell)/home-view.tsx`, `apps/app/src/app/(shell)/settings/[[...section]]/page.tsx`
- `apps/app/src/app/api/notifications/stream/route.ts`, `apps/app/src/app/api/jobs/run/route.ts`
