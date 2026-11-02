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
  - [x] Slice 1.2: Semantic Tokens in `globals.css` & Purge PostHog Tokens
  - [x] Slice 1.3: 3-Layer Visual Architecture (`LAYERS-V3.md`)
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
Execute **Phase 1: Slice 1.4 (Typography Scale, Tabular Numerals, Status Chips & Dev Primitives in `/dev/ui`)**:
1. Verify Inter Variable typography scale matching Shopify extracted tokens:
   - Page title: 20/28 semibold (`text-title`)
   - Section heading: 16/24 semibold (`text-section`)
   - Body text: 14/20 regular (`text-body`)
   - Table / Compact: 13/18 tabular-nums (`text-table`)
   - Caption / Meta: 12/16 (`text-caption`)
   - Badge / Keycap: 11/14 (`text-badge`)
2. Status badges/chips: Shopify pill capsule shape, tinted background, distinct icon + label (Success, Warning, Critical, Info, Neutral, AI soft purple).
3. Verify `/dev/ui` renders cleanly with new Shopify styling.
