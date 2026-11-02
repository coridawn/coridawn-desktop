# Final Overhaul V3 — Resume & State Tracker

## Active Sprint: Final Overhaul V3 (Shopify Admin Redesign Target)
- **Worktree**: `D:\wt-ui`
- **Branch**: `final-overhaul` (rebased & merged with `qa-hardening`)
- **QA Database**: `localhost:54341` (container `hisab_qa_e8f47b67a636_postgres`)
- **Doctor Status**: 100% PASS (18/18 Drizzle, 11/11 Lanes, 55 RLS tables)

---

## Phase Execution Checklist
- [x] **Phase 0: Audit** (Production build verification, R-01..R-11 inspection, opening stock analysis, `AUDIT-2.md`)
- [ ] **Phase 1: Design System Swap to Shopify Tokens** (Token extraction script, globals.css semantic tokens, L0/L1/L2 layers, typography & motion)
  - [x] Slice 1.1: Token Extraction & Reference Mapping (`SHOPIFY-TOKENS.md`)
  - [ ] Slice 1.2: Semantic Tokens in `globals.css` & Purge PostHog Tokens
  - [ ] Slice 1.3: 3-Layer Visual Architecture (`LAYERS-V3.md`)
  - [ ] Slice 1.4: Typography Scale & Status Chips
- [ ] **Phase 2: Controls** (Base UI Select, Combobox with async search & add row, Pill Select, Multi-select, pickers & inputs)
- [ ] **Phase 3: Shell and Navigation** (Dark navigation, company switcher, search pill Ctrl+K, header & docked Sidekick panel)
- [ ] **Phase 4: Onboarding and Home** (Wizard O1, setup Home H1/H2, setup cards grid, live briefing)
- [ ] **Phase 5: Items, Add Sale and the Rest in Shopify Style** (Item chooser dialog, full item page P1, Items list, Add Sale two-column, restyle all routes)
- [ ] **Phase 6: Assistant Engine** (Providers, privacy/masking, semantic layer, 24 tools, verification loop, SSE streaming, 120 evals) — *Held/isolated per QA rules*
- [ ] **Phase 7: Assistant UI** (Docked panel, full-page chat C1, composer, chat history, contextual explain entry points)
- [ ] **Phase 8: Plans and Subscriptions** (Cashfree notes, plan model, trial, checkout modal B1, plans page B2, entitlements, webhooks, mock provider)
- [ ] **Phase 9: Proof, Hardening and Acceptance** (Verification suite, route screenshots, report table, performance audit)

---

## Current Next Step
Execute **Phase 1: Slice 1.2 (Semantic Tokens in `globals.css` & Purge PostHog Tokens)**:
1. Update `packages/ui/src/styles/globals.css` with semantic tokens (`--nav-bg: #0d1117`, `--nav-fg: #f1f1f1`, `--frame-bg: #ffffff`, `--radius-frame: 16px`, `--interactive-primary: #101010`, etc.).
2. Purge PostHog tokens (`#eb9d2a`, `#f54e00`, `#f3f4f0`, `#dbded4`, 3px borders).
3. Move `docs/posthog-ui-spec.md` to `docs/archive/`.
4. Update `scripts/ui-lint.mjs` M1 rule to block old tokens.
