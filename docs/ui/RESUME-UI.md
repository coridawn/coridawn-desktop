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
- [ ] **Phase 5: Items, Add Sale and the Rest in Shopify Style** (Item chooser dialog, full item page P1, Items list, Add Sale two-column, restyle all routes)
  - [x] Slice 5.1: 3-Card Item Chooser Dialog (Stock item, Service, Non-stock item)
  - [ ] Slice 5.2: Full 2-Column Item Page `/items/new` & `/items/[id]` (Twin P1/P2) with alternate units table
  - [ ] Slice 5.3: Items List with Shopify Products Pattern (Stock qty & selling price columns, filter pills, search)
  - [ ] Slice 5.4: Add Sale 2-Column Page (Twin S1)
  - [ ] Slice 5.5: Restyle Remaining Screens (Vouchers list, Parties, Reports, Banking, Settings)
- [ ] **Phase 6: Assistant Engine** (Providers, privacy/masking, semantic layer, 24 tools, verification loop, SSE streaming, 120 evals) — *Held/isolated per QA rules*
- [ ] **Phase 7: Assistant UI** (Docked panel, full-page chat C1, composer, chat history, contextual explain entry points)
- [ ] **Phase 8: Plans and Subscriptions** (Cashfree notes, plan model, trial, checkout modal B1, plans page B2, entitlements, webhooks, mock provider)
- [ ] **Phase 9: Proof, Hardening and Acceptance** (Verification suite, route screenshots, report table, performance audit)

---

## Current Next Step
Execute **Phase 5: Slice 5.2 (Full 2-Column Item Page `/items/new` & `/items/[id]` - Twin P1/P2)**:
1. Build dedicated 2-column Item Page `/items/new` and `/items/[id]` matching Shopify Product redesign (Twin `P1`/`P2`):
   - Left column (white cards with 1px border):
     - Basics card: Title/Name, Item code/SKU auto-suggested, Description, Image drop placeholder
     - Pricing card: Selling price with "tax inclusive" toggle, Purchase price, MRP, Wholesale price, Margin % calculation
     - Tax card: GST % select, HSN/SAC search, cess, exempt/nil toggle
     - Units card: Base unit, Alternate units conversion table (`1 Box = 12 Pieces` with live calculation sentence e.g. `"At ₹600 per Box, rate per Piece is ₹50.00"`)
     - Inventory card (for goods): Track inventory switch, Opening stock quantity, Opening rate, Opening value (Qty × Rate, never negative!), As-at date, Godown selector, Low-stock level, Reorder quantity
   - Right rail column (property rows with `PillSelect`):
     - Status (`Active` / `Draft` / `Archived`)
     - Product organization: Category / Group, Brand, Tags multi-select
     - Publishing & Sales channels
   - Sticky bottom save bar (`Discard`, `Save item`)
   - Header with breadcrumbs and back navigation arrow
2. Verify with typecheck and static UI lint.
       - Alternate units conversion table (`1 Box = 12 Pieces`, base unit vs purchase/sale unit)
     - Right rail cards:
       - Status chip (Active / Draft / Archived)
       - Product organization: Category pill select, Vendor/Brand pill select, Tags multi-select
       - Publishing / Sales channels
2. Verify with typecheck and static UI lint.
