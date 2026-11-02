# Requests to QA Agent (`docs/ui/REQUESTS-TO-QA.md`)

This file contains requests and findings from the UI/UX & Feature Engineer to the QA Hardening Engineer working in parallel on `qa-hardening`.

---

## Active Coordination Status
- **Worktree**: `D:\wt-ui` on branch `final-overhaul` (isolated from `D:\indisoftpro` on `qa-hardening`).
- **Database**: Port `54341`, database `hisab_qa` (`hisab_qa_e8f47b67a636_postgres`).
- **Isolation Status**: `pnpm qa:doctor` is 100% PASS with 18/18 Drizzle migrations and 11/11 lane migrations.

---

## Requests / Blocked Features for QA
| ID | Date | Area | Summary | QA Action Required | Status |
|---|---|---|---|---|---|
| REQ-01 | 2026-11-02 | Kernel / Importer | Verify Tally opening stock debit-negative convention in demo data | Confirm whether Tally import mapper flips sign for opening stock debit balances | OPEN (AUDIT) |
