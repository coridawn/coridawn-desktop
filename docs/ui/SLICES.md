# Final Overhaul V3 — Slices Ledger (`docs/ui/SLICES.md`)

Each slice represents a small, numbered, verified, and committed unit of work (under ~300 changed lines), strictly following Process Rules `P1`–`P10` and the Anti-Slop Checklist.

---

## Slice S0.1: Production Audit & Defect Catalogue (`AUDIT-2.md`)
- **Phase**: Phase 0 (Audit)
- **Goal**: Perform a complete signed-in audit across every route at 1440x900 and 390x844 on a production build. Catalog pass/fail for `R-01` through `R-11`. Determine root cause of the "1 Issue" Next dev overlay (`R-09`).
- **Files Modified/Created**:
  - `docs/ui/AUDIT-2.md`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - Production servers started with isolated QA database on port 54341.
  - Signed in via QA session harness.
  - Every route evaluated against `R-01`..`R-11`.
  - Root cause of `R-09` documented with fix path.

---

## Slice S0.2: Opening Stock Valuation & Debit Convention Analysis
- **Phase**: Phase 0 (Audit)
- **Goal**: Query database for negative opening values (`R-06`). Find where sign flips (import mapper from Tally debit-negative convention or valuation logic). If in packages/kernel or importer, log in `docs/ui/REQUESTS-TO-QA.md` with failing test; otherwise fix in UI layer.
- **Files Modified/Created**:
  - `docs/ui/AUDIT-2.md`
  - `docs/ui/REQUESTS-TO-QA.md`
- **Acceptance Criteria**:
  - Exact SQL query and results documented in `AUDIT-2.md`.
  - Root cause identified.
  - Confirmed: stock opening VALUE can never display negative.
