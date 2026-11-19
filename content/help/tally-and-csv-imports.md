---
id: tally-and-csv-imports
title: Tally XML Migration & Spreadsheet Imports
route: /import
actionLabel: Open Imports
relatedRoutes:
  - /import
  - /imports
keywords:
  - import
  - tally
  - xml
  - migration
  - csv
  - excel
  - opening balance
  - export tally
---

# Tally Migration & Spreadsheet Imports

Migrate from Tally Prime or Busy or onboard opening masters quickly in **Imports** (`/import`).

## Importing Tally XML / JSON Backups

1. Open **Imports** in the left sidebar under **Books** (`/import`).
2. Upload your Tally master or day book XML/JSON export file.
3. Review mapped ledgers, stock items, units, and vouchers in the validation preview before confirming import so double-entry integrity is preserved.

## Spreadsheet CSV / Excel Templates & Reversible Rollback

- Download ready-made templates directly on **Imports** (`/import`) for **Parties**, **Items**, and **Opening Balances**.
- Preview normalized rows in the table before committing changes to your books.
- If any rows quarantine with validation errors, click **Export errors CSV** to download them or **Fix with Indi** to repair records interactively.
- Need to undo a batch? Open the completed job in **Imports** (`/import/[jobId]`) and click **Rollback batch** — Indisoftpro cleanly reverses posted imported vouchers via the accounting kernel (preserving double-entry integrity), deletes draft vouchers, and removes unused imported masters.
- You can also export your full Indisoftpro **Tally Day Book XML** from the same hub or from **Exports & Reports** when sharing data with an external auditor's Tally installation.
