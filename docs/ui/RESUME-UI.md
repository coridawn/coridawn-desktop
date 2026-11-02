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
- [x] **Phase 2: Controls** (Base UI Select, Combobox with async search & add row, Pill Select, Multi-select, pickers & inputs)
  - [x] Slice 2.1: Base UI Select (Trigger 32px, 8px radius, right checkmark, 36px options)
  - [x] Slice 2.2: Base UI Combobox (Async search, clear button, action rows `(+) Add "<typed text>"`)
  - [x] Slice 2.3: Pill Select (Property rows for Type, Vendor, Category)
  - [x] Slice 2.4: Multi-select & Tags (Removable chips, square checkboxes)
  - [x] Slice 2.5: Rebuilt Form Controls (MoneyInput, QtyInput, DateField, PhoneInput, GstinField, Black capsule primary buttons)
- [x] **Phase 3: Shell and Navigation** (Dark navigation, company switcher, search pill Ctrl+K, header & docked Sidekick panel)
  - [x] Slice 3.1: Dark Navigation (240px wide, collapsible 56px rail, company switcher, search pill Ctrl+K, remove static Starred block)
  - [x] Slice 3.2: Frame Header (Breadcrumbs, back navigation arrow, Sidekick avatar button, notifications, help)
  - [x] Slice 3.3: Docked Assistant Panel (Sidekick panel docked at right, 30% width, frame resizes)
- [x] **Phase 4: Onboarding and Home** (Wizard O1, setup Home H1/H2, setup cards grid, live briefing)
  - [x] Slice 4.1: Onboarding Wizard (Twin O1: full-screen dark background, step cards, industry chips, goals, business info, import source)
  - [x] Slice 4.2: Setup Home & Live Briefing (Twin H1/H2: greeting, Sidekick composer with suggestions, setup cards grid, live briefing)
- [x] **Phase 5: Items, Add Sale and the Rest in Shopify Style** (Item chooser dialog, full item page P1, Items list, Add Sale two-column, restyle all routes)
  - [x] Slice 5.1: 3-Card Item Chooser Dialog (Stock item, Service, Non-stock item)
  - [x] Slice 5.2: Full 2-Column Item Page `/items/new` & `/items/[id]` (Twin P1/P2) with alternate units table
  - [x] Slice 5.3: Items List with Shopify Products Pattern (Stock qty & selling price columns, filter pills, search)
  - [x] Slice 5.4: Add Sale 2-Column Page (Twin S1)
  - [x] Slice 5.5: Restyle Remaining Screens (Vouchers list, Parties, Reports, Banking, Settings)
- [ ] **Phase 6: Assistant Engine** (Providers, privacy/masking, semantic layer, 24 tools, verification loop, SSE streaming, 120 evals) — *Held/isolated per QA rules*
- [ ] **Phase 7: Assistant UI** (Docked panel, full-page chat C1, composer, chat history, contextual explain entry points)
  - [ ] Slice 7.1: Full-Page Chat `/assistant` (Twin C1) & Modern Message Stream
  - [ ] Slice 7.2: Contextual "Ask Sidekick" Triggers & Inline Actions
- [ ] **Phase 8: Plans and Subscriptions** (Cashfree notes, plan model, trial, checkout modal B1, plans page B2, entitlements, webhooks, mock provider)
- [ ] **Phase 9: Proof, Hardening and Acceptance** (Verification suite, route screenshots, report table, performance audit)

---

## Current Next Step
Execute **Phase 7: Slice 7.1 (Full-Page Chat /assistant Twin C1 & Modern Message Stream)**:
1. Rebuild `/assistant` and `/assistant/[chatId]` (Twin `C1`):
   - Two-column or side-rail layout: left chat history / conversations list (with New chat button, search, recent threads), right active thread.
   - Modern message stream:
     - User bubble: right-aligned, light grey/surface pill (`rounded-2xl bg-surface-subdued px-4 py-2.5 max-w-[80%]`).
     - Assistant response: left-aligned, plain text / markdown on card surface with avatar Sparkles icon.
     - Collapsible "How I worked this out" trace accordions.
     - Inline draft review cards (Twin C1).
     - Response feedback action buttons (Thumbs up/down, Copy, Retry).
   - Bottom floating composer with attachment menu, Web Speech API mic button (`en-IN`), and Send capsule.
2. Verify with typecheck and static UI lint.
