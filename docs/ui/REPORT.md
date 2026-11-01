# UI Feature Overhaul Report (`docs/ui/REPORT.md`)

Updated continuously as slices complete.

## Environment

- **Worktree**: `D:\wt-ui` (`ui-feature-overhaul`)
- **Database**: `127.0.0.1:54341/hisab_qa` (`hisab_qa_e8f47b67a636_postgres`)
- **Production Ports**: `3400` (`apps/app`), `3401` (`apps/accounts`)

## Defect Status (`UX-01`..`UX-15`, `DATA-01`..`DATA-02`)

| ID | Area | Status | Fixed In Slice |
|---|---|---|---|
| `UX-01` | Grey filled header bands & grey cards | Pending | `S1.1` / `S4.3` / `S4.6` / `S4.10` |
| `UX-02` | Boxes inside boxes & dashed fieldsets | Pending | `S1.1` / `S4.3` / `S4.6` |
| `UX-03` | Monospace font on money, quantities, dates, placeholders | Pending | `S1.1` / `S1.2` |
| `UX-04` | Uppercase panel titles everywhere | Pending | `S1.2` / `S2.1` |
| `UX-05` | Near-identical thin outline icons & repeated sparkles | Pending | `S1.3` |
| `UX-06` | 12 flat developer-named sidebar items & static Starred block | Pending | `S3.1` / `S3.3` |
| `UX-07` | Add sale ledger jargon, editable no., 500-row picker, mm/dd, no rail | Pending | `S4.3` |
| `UX-08` | Items list horizontal overflow, per-row icon clutter, missing columns | Pending | `S4.5` |
| `UX-09` | New item flat 10-field modal, cryptic unit codes, missing item depth | Pending | `S4.6` / `F-ITEM` |
| `UX-10` | Stock wall of 58 orange chips, 0.00 banner, negative policy at bottom | Pending | `S4.7` / `S4.12` |
| `UX-11` | Automation 5 empty grey-band panels in developer vocabulary | Pending | `S4.10` |
| `UX-12` | Entries raw grid, Totals dashes, stray footer, orange Payment badge | Pending | `S4.4` |
| `UX-13` | Item detail tiny title, grey stat panel, empty uppercase tables | Pending | `S4.6` |
| `UX-14` | Shell AI panel permanently open, "Preview" badge, unwired composer | Pending | `S3.2` / `S7.1` |
| `UX-15` | Next.js dev overlay in screenshots (must use production build) | Fixed | `S0` (`pnpm ui:build` + `pnpm ui:shots`) |
| `DATA-01` | Negative opening value for imported items | Escalated to QA | Logged in `docs/ui/REQUESTS-TO-QA.md`; UI clamps display per `U8` |
| `DATA-02` | Date format inconsistent (`mm/dd` vs `dd/mm`) | In Progress | `S1.2` / `S2.3` (`DateText` & `DateField` `dd/mm/yyyy`) |
