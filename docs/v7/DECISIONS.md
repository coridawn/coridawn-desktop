# IndiSoftPro v7 Autonomous Decisions Log

1. **Workspace & Base Branch (`Step 0`)**:
   - **Context**: Prompt referenced `D:\wt-ui` (`final-overhaul`), while the active workspace is `D:\indisoftpro` on `feat/core-foundation-overhaul` (`b3afda1c`), which already contains `main` (`24908017`) + `final-overhaul` (`ec1dd90e`) + latest core foundation overhaul (`ac13ae86`) and voucher selection fixes (`e6d5a53e`, `b3afda1c`). `D:\wt-ui` sits on an older archived branch `archive/entry-form-v1.2` (`0190ae21`).
   - **Decision**: Checkpoint and branch `feat/v7-launch-readiness` from `D:\indisoftpro` (`feat/core-foundation-overhaul`) so no recent core/studio work is lost.
2. **Database Backup Scope (`Step 0`)**:
   - **Decision**: Backed up both local dev (`indisoftpro_test` on port `54330`) and isolated QA (`hisab_qa` on port `54340`) into `.backups/` (gitignored) before touching schema or data.
3. **Default Sales Numbering Series (`S-01`)**:
   - **Decision**: Standardize default sales invoice prefix to `INV/` (`INV/26-27/0001`, 15 chars, GST Rule 46 max 16 chars `A-Z 0-9 / -`), keeping backward compatibility if an existing company customized its prefix, and allocating numbers strictly at post time inside a locked transaction while drafts store `"DRAFT"`.
4. **Stock Valuation Method (`S-06`)**:
   - **Decision**: Moving weighted-average cost per `(company, stockItem, godown)` with fallback to company-wide moving weighted average only if no godown is specified, and default negative-stock policy set to warn + require confirmation unless `allowNegativeStock` is explicitly disabled/strict-blocked in company settings.
5. **Tally Export Wording (`WS6`)**:
   - **Decision**: Use standard TallyPrime/Tally.ERP 9 export shortcut steps (`Alt+E` → `Masters` → `XML`, then `Transactions` / `Day Book` → `XML`) for Path B zero-install file upload; flagged for morning owner confirmation.
