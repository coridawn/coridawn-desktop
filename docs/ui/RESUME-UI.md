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

**STEP 3 (`S3.2` Header Cluster & AI Panel Behaviour)** — Ensure header sparkle button cleanly toggles the AI panel; first load is closed; state remembered per user in localStorage; delete any remaining static AI side panel.

## Last Completed Slice

- `S3.1` — Implemented PostHog sidebar per `U12` (9 visible items in simple mode, company switcher menu with identicon/role chip, Ctrl+K command palette, collapsed Books group for advanced mode, footer nav with collapse, notifications, settings, and help), passing `ui:lint` and `ui:shots`.

## Open Items

- Complete `S3.2` (Header Cluster & AI Panel) and `S3.3` (Simple vs Advanced mode), then start STEP 4 Screens (`S4.1` Home, `S4.2` Overview, `S4.3` Add sale...).
