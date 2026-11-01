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

**STEP 2 (`S2.1` Page Patterns)** — Build `PageHeader`, `Section`, `StatStrip`, `DataTable`, `DataToolbar`, `SavedViewTabs`, `DetailSheet`, `QuickDialog`, `EntryLayout` in `packages/ui/src/components/patterns/`, document in `docs/ui/PATTERNS.md`, and render in `/dev/ui`.

## Last Completed Slice

- `S1.4` — Re-skinned Base UI / ReUI primitives (`Button`, `Input`, `Select`, `Textarea`, `Badge`, `Dialog`, `AlertDialog`, `Sheet`) to `U3`/`U4`/`U5` rules (`32/28/40` heights, `6px`/`8px` radii, amber-edge `primaryCta`, `disabledReason` tooltip, semantic status dots, white dialog/sheet footers).

## Open Items

- Execute STEP 2 (`S2.1`–`S2.4` Pattern Library), STEP 3 (`S3.1`–`S3.3` Shell & Nav), STEP 4 (`S4.1`–`S4.13` Screens).
