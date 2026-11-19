# Final Overhaul V3 — Resume & State Tracker (`docs/ui/RESUME-UI.md`)

## Next

**READY TO MERGE: no (fidelity pass complete, awaiting owner review in docs/ui/OWNER-APPROVAL.md)**

Fidelity pass (owner prompt 2026-11-03):

- F1 done (`e3bf776`): Set `READY TO MERGE: no (owner rejected visuals, fidelity pass in progress)` in `docs/ui/RESUME-UI.md` and `docs/ui/MERGE-READINESS.md`; created `docs/ui/OWNER-APPROVAL.md` with `Pending owner review`.
- F2 done (`6ef3c3a`): Measured all 14 reference images (`01`–`12` + `before-01` & `before-02`) and wrote `docs/ui/SHOPIFY-REFERENCE.md`.
- DIAGNOSE done (`3482beb`): Wrote `docs/ui/FIDELITY-DEFECTS.md` (`FD-01`–`FD-20`).
- Checks C1–C4 done (`578060e`): Added automated contrast, geometry, copy, and interactive visibility checks (`scripts/ui-lint.ts` + `apps/app/e2e/ui-fidelity.spec.ts`) and saved failing pre-fix output (`161` findings + `2` failed Playwright specs) to `docs/ui/evidence/fidelity/before-checks.txt`.
- All 9 Slices Completed:
  - `FS-1` (`3767cc0`): Tokens, Shell, 275px/75px Sidebar, Right Assistant Frame, `/dev/ui` (Twins 01, 05, 12, before-01).
  - `FS-2` (`3767cc0`): `/sign-in` & `/onboarding` Twin 01 pill choices, dark gradient canvas, left circular back button.
  - `FS-3` (`4a66ca4`): Home `/` centered greeting, 660px composer, arrow-prefixed suggestions, 3-column setup grid (Twins 05, 06).
  - `FS-4` (`234d469`): Assistant right frame pushing main frame & full-page working/chart state (Twins 02, 03, 10).
  - `FS-5` (`b1b7f68`): Add item `/items/new` & `/vouchers/new?type=sales` 2-column cards, `+` chips, dark toggles, popover with `+ Add` (Twins 03, 04, 08).
  - `FS-6` (`1193bb9`): Detail pages (`/vouchers/[id]`, `/parties/[accountId]`, `/items/[itemId]`) Order layout twin (Twins 10, 11).
  - `FS-7` (`d643754`): Unified lists (`/vouchers`, `/items`, `/stock`, `/parties`) with single h1, tabbed saved views, hairline borders.
  - `FS-8` (`9e2d581`): Plans 4-card grid and 2-pane subscribe modal fixtures in `/dev/ui` (Twins 07, 09), billing gated behind `BILLING_ENABLED=false`.
  - `FS-9` (`79abd39`): Mobile 390×844 responsive navigation, fluid cards, sticky bottom controls, and live evidence gallery at `docs/ui/fidelity/INDEX.html`.
- Verification Gate Results:
  - `pnpm ui:lint` (M1 static + M2 DOM at 1440 & 390 + M3 copy + C1 contrast + C2 geometry + C3 brand + C4 overlays): **0 findings** (`docs/ui/evidence/fidelity/latest-lint.txt`).
  - `pnpm --filter @indisoftpro/app test:e2e e2e/ui-fidelity.spec.ts`: **2/2 passed** (0 contrast violations, exact shell and button geometry).
  - Screenshots: 19 side-by-side comparison images generated in `docs/ui/fidelity/` linking to full size.
  - Live Servers: Serving on `http://localhost:3400` (app), `http://localhost:3401` (accounts), `http://localhost:3402/qa-login` (QA one-click login helper).
- Approval gate: `docs/ui/OWNER-APPROVAL.md` status is `Pending owner review`. `READY TO MERGE` remains `no` until owner signs off.

---

## Last Slice

- **Slice**: Fidelity Pass `FS-1` (Tokens, Shell, 275px/75px Sidebar, Right Assistant Panel, `/dev/ui`) & `FS-2` (`/sign-in` & `/onboarding` Twin 01) — Checkpoint A.

---

## Open Items & Handoff Checklist

1. **Checkpoint A Review**: Awaiting owner `"continue"` to proceed with `FS-3` (Home `/` & Assistant `/assistant`), `FS-4` (Add item `/items/new`), `FS-5` (Order/Invoice detail `/vouchers/[id]`), `FS-6` (Add sale `/vouchers/new?type=sales`), `FS-7` (List pages), `FS-8` (Dashboard & Settings), and `FS-9` (Billing gated verify).
2. **DATA-01 Escalation**: Negative opening values on imported stock items (-₹879.09, -₹37,883.93) reported to QA in `docs/ui/REQUESTS-TO-QA.md`. UI renders a destructive error chip `Negative (val)` instead of clamping or hiding with `.abs()`.
3. **Phase 6 & Phase 8.7 Handoff**: Full implementation specifications for Assistant Engine and Entitlement Guards documented in `docs/ui/PHASE-6-8.7-SPEC.md`.

---

## READY TO MERGE: no (owner rejected visuals, fidelity pass in progress)

**Why the earlier "yes" was wrong**: Earlier static/DOM checks passed while `:root` tokens were trapped inside `@media (color-gamut: p3)`, leaving sRGB displays with broken dark-on-dark / white-on-white surfaces, invisible ghost/link buttons, a fake inner sidebar in `/dev/ui`, and banned words in `/dev/ui`. C1–C4 now enforce real WCAG contrast, pixel geometry, copy hygiene, and interactive element visibility across all routes.
