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

**STEP 2 (`S2.4` State & Feedback Patterns)** — Build `EmptyState`, `ErrorState`, `ForbiddenState`, `SkeletonBlocks`, `StatusChip`, `ChartPanel`, and `RightPanel` in `packages/ui/src/components/patterns/`.

## Last Completed Slice

- `S2.3` — Built `DateField`, `GstinField`, `PhoneInput`, `PartyPicker`, `ItemPicker`, and `FileDrop` inputs in `packages/ui/src/components/patterns/`, verified on `/dev/ui`, passing `ui:lint` and `ui:shots` at 1440x900 and 390x844.

## Open Items

- Execute `S2.4` (State & Feedback Patterns), then move directly to STEP 3 (`S3.1`–`S3.3` Shell & Nav).
