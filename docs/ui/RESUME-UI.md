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
- [ ] **Phase 4: Onboarding and Home** (Wizard O1, setup Home H1/H2, setup cards grid, live briefing)
  - [x] Slice 4.1: Onboarding Wizard (Twin O1: full-screen dark background, step cards, industry chips, goals, business info, import source)
  - [ ] Slice 4.2: Setup Home & Live Briefing (Twin H1/H2: greeting, Sidekick composer with suggestions, setup cards grid, live briefing)
- [ ] **Phase 5: Items, Add Sale and the Rest in Shopify Style** (Item chooser dialog, full item page P1, Items list, Add Sale two-column, restyle all routes)
- [ ] **Phase 6: Assistant Engine** (Providers, privacy/masking, semantic layer, 24 tools, verification loop, SSE streaming, 120 evals) — *Held/isolated per QA rules*
- [ ] **Phase 7: Assistant UI** (Docked panel, full-page chat C1, composer, chat history, contextual explain entry points)
- [ ] **Phase 8: Plans and Subscriptions** (Cashfree notes, plan model, trial, checkout modal B1, plans page B2, entitlements, webhooks, mock provider)
- [ ] **Phase 9: Proof, Hardening and Acceptance** (Verification suite, route screenshots, report table, performance audit)

---

## Current Next Step
Execute **Phase 4: Slice 4.2 (Setup Home & Live Briefing — Twins H1, H2)**:
1. Rebuild setup Home page `apps/app/src/app/(shell)/page.tsx` & home components:
   - Centered greeting: `"Welcome to <PRODUCT_NAME>. Let's set up <Company>"`.
   - Sidekick composer on top: avatar initial/icon, placeholder `"Ask Sidekick anything about your business"`, recents/history dropdown, attach button, suggestion chips (`"What are my sales today?"`, `"Who owes me money?"`, `"Create a sale invoice"`).
   - Focused suggestion rows with arrow triggers (Twin `H2`).
   - 3-column grid of Setup Cards driven by onboarding answers (Add first item, Add customer, Make first sale, Set up GST, Import data, Invite accountant) with progress chip `"N of M tasks done"`.
   - After setup completion, render live Briefing: today strip (sales today, money in, overdue), "Needs your attention" list, sales chart with period pill.
2. Verify with typecheck and static UI lint.
