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

**STEP 4 (`S4.12` Settings `/settings`)** — Redesign settings per PostHog twin 133 with 220px sticky left index and flat L1 section forms.

## Last Completed Slice

- `S4.11` — Redesigned banking hub (`/banking`) with account cards on L1 frame, SavedViewTabs (All lines, Open / Unmatched, Matched), DataTable of statement lines with match actions, and single primary CTA "Import statement", passing `ui:lint` and `ui:shots` at 1440x900 and 390x844.

## Open Items

- Complete `S4.6`–`S4.13` (all screens), then proceed to STEP 5 Documents (`F-DOC-1`–`F-DOC-3`), STEP 6 Features (`F-ITEM`–`F-BULK`), STEP 7 Hinglish Assistant (`S7.1`–`S7.6`), and STEP 8 Final Audits.
