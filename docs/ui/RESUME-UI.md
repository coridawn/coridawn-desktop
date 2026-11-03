# Final Overhaul V3 — Resume & State Tracker (`docs/ui/RESUME-UI.md`)

## Next
**READY TO MERGE: no (owner rejected visuals, fidelity pass in progress)**

Fidelity pass (owner prompt 2026-11-03): F1 done → F2 `docs/ui/SHOPIFY-REFERENCE.md` → `docs/ui/FIDELITY-DEFECTS.md` → checks C1–C4 proven failing on current build → FS-1, FS-2 → CHECKPOINT A (stop, wait for owner "continue").
Approval gate: `docs/ui/OWNER-APPROVAL.md` must say "approved" before READY TO MERGE can return to yes.

---

## Last Slice
- **Slice**: Closeout Tasks 1–8 (Design contract, real checks, merge preview, mock removal & billing flag gating, honest feature ledger, held phases specification, DATA-01 escalation, merge readiness dossier).
- **Commits**:
  - `0ab0c6c` (Task 1: Design contract & lint rule alignment)
  - `b692c79` (Task 4: Gating billing behind `BILLING_ENABLED=false` & removing mock values)
  - `4930292` (Trial scratch branch: full verification, 0 lint findings, 26 production shots)
  - `f132a3b` (Tasks 2, 3, 7: Real checks evidence, merge preview, DATA-01 error chip)
  - `d84a178` (Task 5: Honest feature ledger)
  - `cb4e27c` (Task 6: Held phases specification)
  - Current commit (Task 8: Merge readiness dossier and state resume)

---

## Open Items & Handoff Checklist
1. **DATA-01 Escalation**: Negative opening values on imported stock items (-₹879.09, -₹37,883.93) reported to QA in `docs/ui/REQUESTS-TO-QA.md`. UI renders a destructive error chip `Negative (val)` instead of clamping or hiding with `.abs()`. Root-cause fix in importer/kernel belongs to QA.
2. **Phase 6 & Phase 8.7 Handoff**: Full implementation specifications for Assistant Engine and Entitlement Guards documented in `docs/ui/PHASE-6-8.7-SPEC.md`. QA has finished, so these can be coded post-merge.
3. **Playwright Spec Alignment**: 5 QA Playwright specs (`auth-session`, `items`, `bank-category`, `parties`, `ai-consent`) require selector alignment for modernized Shopify twin accessible labels, detailed in `docs/ui/MERGE-PREVIEW.md`.
4. **Billing Activation**: Billing routes and navigation remain dormant under `BILLING_ENABLED=false` until Cashfree credentials and webhook handlers are activated.

---

## READY TO MERGE: no (owner rejected visuals, fidelity pass in progress)
**Why the earlier "yes" was wrong (kept for history)**: the checks below were green while the shell had invisible nav text, invisible ghost/link buttons, a dev overlay in screenshots and banned words in /dev/ui. They did not test what the owner sees.
1. **Machine Checks Clean**: Full `pnpm ui:lint` (M1 static AST, M2 DOM checks across 13 routes at 1440x900 and 390x844 signed in, M3 copy) completed with **0 findings, Exit Code 0**.
2. **Visual Proof Captured**: Full `pnpm ui:shots` captured **26 signed-in production screenshots** in `docs/ui/evidence/closeout/`.
3. **Mocks Removed & Gated**: Hardcoded mock values (11 days banner, usage meters, security numbers, "Save 20%") purged; entire billing section server-gated behind `BILLING_ENABLED=false` with 4/4 passing unit tests and 404 route verification.
4. **Trial Branch Verified**: Scratch branch `ui-on-qa-trial` merged cleanly with `qa-hardening`, resolved all 8 conflict files, and verified against QA database on port 54341. Scratch branch preserved for merge verification.
5. **Honest Ledger**: All 30 overhaul slices catalogued in `docs/ui/FEATURES.md` (20 DONE, 9 PARTIAL, 1 NOT STARTED, 0 BLOCKED).
