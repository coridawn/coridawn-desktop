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

**STEP 1 (`S1.1` Tokens and Layers)** — Implement `U1` 3-layer tokens (`--background`, `--surface`, `--card`, `--container`, `--tint`, `--border`), `docs/ui/LAYERS.md`, `<Code data-code>` component, remove `font-mono` from `packages/ui` and `kbd`, and verify on `/dev/ui`.

## Last Completed Slice

- `S0` — Tools, worktree QA isolation (`54341`), production `ui:build`, `ui:lint` (`M1`–`M3`), `ui:shots` (`1440x900` & `390x844`), `docs/ui/BASELINE.md`, `docs/ui/before/`, and ReUI Base UI components.

## Open Items

- Execute `S1.1` (Tokens and Layers), `S1.2` (Type and Numerals), `S1.3` (Icon System), `S1.4` (Primitives Re-skin).
