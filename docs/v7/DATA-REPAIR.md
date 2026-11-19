# IndiSoftPro v7 Data Repair Log

Additive, idempotent repairs run against local DEV (`indisoftpro_test`) and QA (`hisab_qa`) databases via `scripts/repair-v7-data.ts`.

## QA (hisab_qa) — 2026-11-15T19:09:48.958Z

- **s04_is_party_flag_backfill** | company `a9b11faa-deaf-4593-9573-e2a37ecf0fc7` — Backfilled is_party = true on 113 historical voucher_line row(s)

## DEV (indisoftpro_test) — 2026-11-15T19:09:49.331Z

- **s02_sales_wrong_ledger** | company `d7e25a65-881a-440b-9751-9d2c2380017b` | voucher `4225728e-0848-43d3-9619-db34465ce946` — Reassigned INV/26-27/0001 credit line (490.00) from 'Discount Received' to 'Sales Account'
- **s02_sales_wrong_ledger** | company `d7e25a65-881a-440b-9751-9d2c2380017b` | voucher `f1977a06-1cf0-4d67-ba36-74b6622b2525` — Reassigned INV/0002 credit line (49.00) from 'Discount Received' to 'Sales Account'
- **s02_sales_wrong_ledger** | company `d7e25a65-881a-440b-9751-9d2c2380017b` | voucher `004cb595-f2b1-4fdf-899b-36c33d7a6c7d` — Reassigned INV/0003 credit line (49.00) from 'Discount Received' to 'Sales Account'
- **s02_sales_wrong_ledger** | company `d7e25a65-881a-440b-9751-9d2c2380017b` | voucher `e6e51658-829a-45be-af2d-0b6d655d2467` — Reassigned INV/0004 credit line (49.00) from 'Discount Received' to 'Sales Account'
- **s04_is_party_flag_backfill** | company `d7e25a65-881a-440b-9751-9d2c2380017b` — Backfilled is_party = true on 4 historical voucher_line row(s)
- **account_balance_rebuild** | company `d7e25a65-881a-440b-9751-9d2c2380017b` — Rebuilt account_balance projections for 38 account(s)
