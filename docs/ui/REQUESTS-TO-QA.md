# Requests from UI Agent to QA Agent (`docs/ui/REQUESTS-TO-QA.md`)

One line per request regarding QA-owned files (`packages/kernel`, `packages/db` core schema, auth harness, existing services logic).

- [ ] **DATA-01 (S0/S1)**: Imported items in the Items list show negative opening stock values (`-₹879.09`, `-₹37,883.93`, etc.), likely due to Tally's debit-negative sign convention during import or stock valuation; opening stock value can never be negative (`U8`).
- [ ] **DATA-02**: Ensure all server/service date serializations and parsers standardize on `YYYY-MM-DD` wire format and `dd/mm/yyyy` display format (`formatDate` in `@indisoftpro/i18n`).
- [ ] **QA-PORT-01**: In `D:\wt-ui`, `scripts/qa-target.mjs` and `docker-compose.qa.yml` were updated so secondary worktree checkouts use deterministic port `54341` and compose project `hisab_qa_<checkoutId>` while keeping the primary checkout (`aaa3275cdcbf`) on `54340` / `hisab_qa`. Please preserve when merging.
