# Release State (`chore/release-prep`)

## NOW
- **Branch:** `chore/release-prep` (from `feat/deploy-ready` @ `411e668b`)
- **Current Phase:** Phase C — Repo cleanup & organization, doc/DB review fixes, README/CHANGELOG, `docs/STATE.md`.

## DONE
- [x] Setup + Phase A Recon: Remote is `isp`; `isp/main` @ `c660b4f6`; `feat/workhub` in `isp/main`; `gh` not installed; Vercel CLI logged out; Vercel MCP authenticated on team `coridawn` (`0` projects, GitHub App not installed).
- [x] Phase B Pre-Push Safety Audit:
  - Audited tracked files + full git history for high-signal secret patterns (zero values printed).
  - Audited manifests/configs for local-only refs (`0` hits) and relative import casing (`0` mismatches).
  - Verified Linux x64 binaries (`@next/swc-linux-x64-gnu`, `@tailwindcss/oxide-linux-x64-gnu`, `lightningcss-linux-x64-gnu`, `sharp`) in `pnpm-lock.yaml`.
  - Normalized line endings via `.gitattributes` + `.editorconfig`.

## DECISIONS
- **STOP BEFORE PHASE E PUSH:** Because a real hosted Supabase DB credential exists in git history (`packages/db/src/alter-audit-direct.mjs`, already on `isp/main`), Phase B strictly requires stopping before `git push` and instructing the owner to rotate it. Phases C & D (local cleanup, documentation, clean-clone proof, `OWNER_NEXT_STEPS.md`) will still be completed cleanly on `chore/release-prep`.

## BLOCKERS
- **B-1 (SECRET IN HISTORY):** Hosted Supabase pooler password hardcoded in `packages/db/src/alter-audit-direct.mjs` (`postgres.ujonrnbwkpcfnqdshnty` @ `aws-0-ap-southeast-2.pooler.supabase.com:6543`, already on `isp/main`). Owner must rotate before pushing/publishing.
- **B-2 (TOOLING AUTH FOR PHASES E/F):** `gh` CLI not installed; `vercel` CLI logged out; Vercel GitHub App not installed on `tanishq-xin/isp`.

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git log --oneline -5
```
