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

**STEP 4 (`S4.1` Home Screen & Onboarding Checklist)** — Redesign the Home dashboard route (`/`) using `PageHeader`, `Section`, `StatStrip`, working quick action cards, and non-overlapping setup progress.

## Last Completed Slice

- `S3.2` & `S3.3` — Built persistent AI panel behaviour (closed by default, remembered per user, 35% width, zero "Preview"/"Soon" text), header cluster with single sparkle icon, and Simple vs Advanced mode toggle, passing `ui:lint` and `ui:shots`.

## Open Items

- Execute STEP 4 Screens (`S4.1` Home, `S4.2` Overview, `S4.3` Add sale, `S4.4` Entries list, `S4.5` Items list, `S4.6` Item sheet, `S4.7` Stock, `S4.8` Parties, `S4.9` Reports hub, `S4.10` Automations, `S4.11` Banking, `S4.12` Settings, `S4.13` Notifications/Imports).
