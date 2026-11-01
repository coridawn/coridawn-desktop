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

**STEP 3 (`S3.1` PostHog App Shell & Nav)** — Build the PostHog sidebar per `U12` (max 9 items in simple mode, company switcher menu with identicon/role chip, Ctrl+K command palette, quick-start progress popover that never covers header buttons).

## Last Completed Slice

- `S2.4` — Built `EmptyState`, `ErrorState`, `ForbiddenState`, `SkeletonBlocks`, `StatusChip` (all 12 statuses), `ChartPanel`, `TooltipHelp`, `QuickAddMenu`, and `RightPanel` in `packages/ui/src/components/patterns/`, verified on `/dev/ui`, passing `ui:lint` and `ui:shots` at 1440x900 and 390x844.

## Open Items

- Complete STEP 3 (`S3.1` Shell & Nav, `S3.2` Header Cluster & AI Panel, `S3.3` Simple vs Advanced mode), then begin STEP 4 Screens (`S4.1`–`S4.13`).
