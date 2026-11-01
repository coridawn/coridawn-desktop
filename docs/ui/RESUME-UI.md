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

**STEP 2 (`S2.2` Data Table & Toolbar Patterns)** — Build `DataTable`, `DataToolbar`, `SavedViewTabs` in `packages/ui/src/components/patterns/`, verify with density toggles, virtualisation, and zero horizontal scroll at 1440px.

## Last Completed Slice

- `S2.1` — Built core layout patterns in `packages/ui/src/components/patterns/` (`PageHeader`, `Section`, `StatStrip`, `DetailSheet`, `QuickDialog`, `EntryLayout`) and verified on `/dev/ui` (M1–M3 pass, 0 horizontal overflow).

## Open Items

- Execute `S2.2` (DataTable & Toolbar), `S2.3` (Pickers & Form Inputs), `S2.4` (State & Feedback Patterns), then STEP 3 (`S3.1`–`S3.3` Shell & Nav).
