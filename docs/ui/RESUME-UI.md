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

**STEP 6 (`F-ITEM` to `F-BULK` Core Business Flows)** — Implement Quick Item Creation modal (`F-ITEM`), Party statement drilldown & allocation (`F-PARTY`), Quick payment/receipt recording (`F-PAY`), Godown transfer & adjustment (`F-STOCK`), and bulk table actions (`F-BULK`).

## Last Completed Slice

- `F-DOC-1..3` — Implemented statutory GST tax invoice A4 layout with HSN summary and Indian words, thermal 80mm POS receipt, delivery challan, and WhatsApp/Email invoice share modal sheet with Hinglish message templates. All machine lint rules and screenshots verified.

## Open Items

- Complete STEP 6 Features (`F-ITEM`–`F-BULK`), STEP 7 Hinglish Assistant (`S7.1`–`S7.6`), and STEP 8 Final Audits.
