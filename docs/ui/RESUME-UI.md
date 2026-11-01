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

**STEP 1 (`S1.3` Icon System & `/dev/icons` Contact Sheet)** — Build `docs/ui/ICONS.md`, update `packages/ui/src/components/ui/icons.tsx` with 60+ unique concept icons and sidebar group accent colours (`Money = green`, `Business = blue`, `Insights = purple`, `Automate = amber`, `Books = neutral`), create `/dev/icons`, and verify with `ui:lint` and `ui:shots`.

## Last Completed Slice

- `S1.2` — `U2` type scale classes (`.text-title`, `.text-section`, `.text-body`, `.text-table`, `.text-meta`, `.text-kpi`, `.text-th`) and `<Money>`, `<Qty>`, `<Percent>`, `<DateText>` components.

## Open Items

- Execute `S1.3` (Icon System), `S1.4` (Primitives Re-skin).
