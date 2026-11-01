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

**STEP 1 (`S1.2` Type Scale & Numeral Components)** — Implement `U2` / `U8` type classes (`.text-title`, `.text-section`, `.text-body`, `.text-table`, `.text-meta`, `.text-kpi`, `.text-th`) and `<Money>`, `<Qty>`, `<Percent>`, `<DateText>` with `data-money`/`data-qty`/`data-date`, `tabular-nums`, Indian grouping, unit full names (`Pieces (pcs)`), and non-negative opening value guard.

## Last Completed Slice

- `S1.1` — 3-layer tokens (`--background`, `--surface`, `--card`, `--container`, `--tint`), `docs/ui/LAYERS.md`, `<Code data-code>`, zero `font-mono` / `border-dashed`.

## Open Items

- Execute `S1.2` (Type and Numerals), `S1.3` (Icon System), `S1.4` (Primitives Re-skin).
