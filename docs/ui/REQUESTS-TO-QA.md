# Requests to QA Agent (`docs/ui/REQUESTS-TO-QA.md`)

This file contains requests and findings from the UI/UX & Feature Engineer to the QA Hardening Engineer working in parallel on `qa-hardening`.

---

## Active Coordination Status

- **Worktree**: `D:\wt-ui` on branch `final-overhaul` (isolated from `D:\indisoftpro` on `qa-hardening`).
- **Database**: Port `54341`, database `hisab_qa` (`hisab_qa_e8f47b67a636_postgres`).
- **Doctor Status**: `pnpm qa:doctor` is 100% PASS with 20/20 Drizzle migrations, 12/12 lane migrations, 55/55 RLS enforced tables.

---

## Requests / Blocked Features for QA

| ID      | Date       | Area                       | Summary                                                           | QA Action Required                                                                                                                                                                                                                                                        | Status                                 |
| ------- | ---------- | -------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| REQ-01  | 2026-11-02 | Kernel / Importer          | Verify Tally opening stock debit-negative convention in demo data | Confirm whether Tally import mapper flips sign for opening stock debit balances                                                                                                                                                                                           | OPEN (AUDIT)                           |
| DATA-01 | 2026-11-02 | Stock Valuation / Importer | Negative opening value for imported items (-₹879.09, -₹37,883.93) | Tally debit-negative convention or valuation bug causes imported item stock values to be negative. UI now renders a `Negative (val)` destructive error chip rather than clamping or hiding with `.abs()`. Underlying calculation needs root-cause fix in kernel/importer. | REPORTED TO QA / UI RENDERS ERROR CHIP |
