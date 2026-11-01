# RESUME-UI (`docs/ui/RESUME-UI.md`)

## Environment & Worktree Isolation (Verified STEP 0.1)

- **Worktree path**: `D:\wt-ui` (branch `ui-feature-overhaul`)
- **Checkout ID**: `e8f47b67a636` (isolated from main QA checkout `aaa3275cdcbf`)
- **QA Docker Compose Project**: `hisab_qa_e8f47b67a636`
- **QA Postgres Container**: `hisab_qa_e8f47b67a636_postgres`
- **Database Host & Port**: `127.0.0.1:54341` (main QA checkout uses `54340`)
- **Database Name**: `hisab_qa` (isolated volume `hisab_qa_e8f47b67a636_postgres_data`)
- **Demo Company**: `Demo Traders Pvt Ltd` (`5cdb6e1c-4cb4-4cf5-8879-084b38245687`, 152 posted entries, balanced trial balance)
- **Production App Ports**: `3400` (`@indisoftpro/app`) and `3401` (`@indisoftpro/accounts`)

## Next

**STEP 8 (Final Audits & Hand-Off)** — Verify final routes crawl, compile final `docs/ui/REPORT.md` and `docs/ui/FEATURES.md`, and complete hand-off audit.

## Last Completed Slice

- `S7.1` — Built deterministic Hinglish understanding with 200+ word lexicon, Hindi numbers, Devanagari detection, 15 statutory golden cases (17/17 tests passing), eliminated all remaining `Card` imports, native date inputs, and raw HTML elements across the codebase (`pnpm ui:lint` reporting 0 findings across all rules). Production build and mobile/desktop screenshots verified.

## Open Items

- Final hand-off report compilation in `docs/ui/REPORT.md` and `docs/ui/FEATURES.md`.
