# Final Overhaul V3 — Resume & State Tracker

## Active Sprint: Final Overhaul V3 (Shopify Admin Redesign Target)
- **Worktree**: `D:\wt-ui`
- **Branch**: `final-overhaul` (rebased & merged with `qa-hardening`)
- **QA Database**: `localhost:54341` (container `hisab_qa_e8f47b67a636_postgres`)
- **Doctor Status**: 100% PASS (18/18 Drizzle, 11/11 Lanes, 55 RLS tables)

---

## Phase Execution Checklist
- [x] **Phase 0: Audit** (Production build verification, R-01..R-11 inspection, opening stock analysis, `AUDIT-2.md`)
- [x] **Phase 1: Design System Swap to Shopify Tokens** (Token extraction script, globals.css semantic tokens, L0/L1/L2 layers, typography & motion)
  - [x] Slice 1.1: Token Extraction & Reference Mapping (`SHOPIFY-TOKENS.md`)
  - [x] Slice 1.2: Semantic Tokens in `globals.css` & Purge PostHog Tokens
  - [x] Slice 1.3: 3-Layer Visual Architecture (`LAYERS-V3.md`)
  - [x] Slice 1.4: Typography Scale & Status Chips
- [ ] **Phase 2: Controls** (Base UI Select, Combobox with async search & add row, Pill Select, Multi-select, pickers & inputs)
  - [x] Slice 2.1: Base UI Select (Trigger 32px, 8px radius, right checkmark, 36px options)
  - [ ] Slice 2.2: Base UI Combobox (Async search, clear button, action rows `(+) Add "<typed text>"`)
  - [ ] Slice 2.3: Pill Select (Property rows for Type, Vendor, Category)
  - [ ] Slice 2.4: Multi-select & Tags (Removable chips, square checkboxes)
  - [ ] Slice 2.5: Rebuilt Form Controls (MoneyInput, QtyInput, DateField, PhoneInput, GstinField, Black capsule primary buttons)
- [ ] **Phase 3: Shell and Navigation** (Dark navigation, company switcher, search pill Ctrl+K, header & docked Sidekick panel)
- [ ] **Phase 4: Onboarding and Home** (Wizard O1, setup Home H1/H2, setup cards grid, live briefing)
- [ ] **Phase 5: Items, Add Sale and the Rest in Shopify Style** (Item chooser dialog, full item page P1, Items list, Add Sale two-column, restyle all routes)
- [ ] **Phase 6: Assistant Engine** (Providers, privacy/masking, semantic layer, 24 tools, verification loop, SSE streaming, 120 evals) — *Held/isolated per QA rules*
- [ ] **Phase 7: Assistant UI** (Docked panel, full-page chat C1, composer, chat history, contextual explain entry points)
- [ ] **Phase 8: Plans and Subscriptions** (Cashfree notes, plan model, trial, checkout modal B1, plans page B2, entitlements, webhooks, mock provider)
- [ ] **Phase 9: Proof, Hardening and Acceptance** (Verification suite, route screenshots, report table, performance audit)

---

## Current Next Step
Execute **Phase 2: Slice 2.2 (Base UI Combobox with Async Search & Add Action Row)**:
1. Rebuild or verify Base UI Combobox in `packages/ui/src/components/ui/combobox.tsx` (Twin `P3`):
   - Trigger: 32px (`h-8`, mobile 36px `h-9`), 8px radius, 1px border.
   - Popover top: search input row with search icon at left, clear "x" at right, autofocus.
   - Popover middle: scrollable results list, 36px option rows (or 44px with 2 lines for code/stock/price and right-aligned meta).
   - Popover bottom: hairline separator with action rows:
     - `(+) Add "<typed text>"` when query doesn't match an exact item.
     - `Manage <things>` link row.
   - Checkmark on the right of selected row.
   - Server-side / client-side search with 200ms debounce.
2. Show all states in `/dev/ui` (3 options, 30 options with search, async with create row, empty state, disabled).
