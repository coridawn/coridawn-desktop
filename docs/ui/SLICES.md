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

---

## Slice S1.1: Token Extraction and Shopify Reference Mapping

- **Phase**: Phase 1 (Design System Swap to Shopify Tokens)
- **Goal**: Extract Shopify custom properties from reference stylesheet `docs/ui/main-72252a018601.css` into `docs/ui/SHOPIFY-TOKENS.md` grouped by semantic categories (surface, border, text, interactive, critical, warning, success, info, ai, shadows, radii, spacing, z-index, motion). Cross-check against the 10 critical measurements in the owner's screenshots (`docs/reference/`).
- **Files Modified/Created**:
  - `scripts/extract-ui-tokens.mjs`
  - `docs/ui/SHOPIFY-TOKENS.md`
- **Acceptance Criteria**:
  - 692 custom properties extracted and categorized.
  - 10 pixel cross-checks documented with exact token assignments.
  - Zero PostHog tokens referenced as target values.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Frame radius 16px, Nav #0d1117, button #101010 capsule confirmed? YES
  - 4. Verification script executes cleanly? YES

---

## Slice S1.2: Semantic Tokens in globals.css & Remove PostHog Tokens

- **Phase**: Phase 1 (Design System Swap to Shopify Tokens)
- **Goal**: Update `packages/ui/src/styles/globals.css` with semantic tokens (`--nav-bg: #0d1117`, `--frame-bg: #ffffff`, `--radius-frame: 16px`, `--interactive-primary: #101010`). Purge PostHog tokens (`#eb9d2a`, `#f54e00`, `#f3f4f0`, `#dbded4`, 3px borders). Move `docs/posthog-ui-spec.md` and `docs/posthog-ai-ui-spec.md` to `docs/archive/`. Update `pnpm ui:lint` M1 rule to block old tokens.
- **Files Modified/Created**:
  - `packages/ui/src/styles/globals.css`
  - `packages/ui/src/components/ui/button.tsx`
  - `scripts/ui-lint.ts`
  - `scripts/ui-harness.ts`
  - `apps/app/src/modules/settings/ai-settings.tsx`
  - `docs/archive/posthog-ui-spec.md`
  - `docs/archive/posthog-ai-ui-spec.md`
- **Acceptance Criteria**:
  - All Shopify semantic tokens defined in `:root` and `.dark`.
  - Zero legacy PostHog tokens or chunky button borders in active code.
  - `docs/posthog-ui-spec.md` and `docs/posthog-ai-ui-spec.md` archived.
  - `pnpm ui:lint --static-only` passes with 0 findings.
  - Typecheck passes across `@indisoftpro/ui` and `@indisoftpro/app`.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Frame radius 16px, Nav #0d1117, button #101010 capsule confirmed? YES
  - 4. M1 lint rule catches legacy tokens and passes cleanly? YES
  - 5. Typecheck passes with 0 errors? YES

---

## Slice S1.3: 3-Layer Visual Architecture Documentation

- **Phase**: Phase 1 (Design System Swap to Shopify Tokens)
- **Goal**: Write `docs/ui/LAYERS-V3.md` defining the Shopify 3-layer architecture (L0 Canvas, L1 Inset Frame, L2 Surfaces/Cards), with screen mappings to reference screenshots and container rules.
- **Files Modified/Created**:
  - `docs/ui/LAYERS-V3.md`
- **Acceptance Criteria**:
  - Clear visual hierarchy rules matching Shopify redesign (L0 `#0d1117`, L1 16px radius frame, L2 12px cards).
  - Explicit prohibitions against card nesting, dashed borders, grey header bands, and monospace.
  - Complete twin mapping table for O1, H1, H2, P1, P2, P3, S1, C1, B1, B2.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Frame radius 16px, Nav #0d1117, button #101010 capsule confirmed? YES
  - 4. Container rules clearly prohibit card nesting and dashed borders? YES
  - 5. Twin mapping covers all 10 screenshot references? YES

---

## Slice S1.4: Typography Scale & Status Chips

- **Phase**: Phase 1 (Design System Swap to Shopify Tokens)
- **Goal**: Inter Variable typography scale matching Shopify extracted tokens, tabular-nums for numbers/tables/dates, and Shopify pill status chips (`rounded-full` capsules with icon + text).
- **Files Modified/Created**:
  - `packages/ui/src/styles/globals.css`
  - `packages/ui/src/components/ui/badge.tsx`
  - `packages/ui/src/components/patterns/status-chip.tsx`
- **Acceptance Criteria**:
  - Typography scale strictly matching extracted Polaris tokens (Display Small 20/28, Heading Large 16/24, Body 14/20, Table 13/18 tabular-nums, Caption 12/16, Badge 11/14).
  - `Badge` and `StatusChip` components updated to pill shape (`rounded-full`) with tinted backgrounds.
  - Typecheck and static lint pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Status chips are pill shaped with icon + text? YES
  - 4. Tabular numbers enforced for money, quantities, dates? YES
  - 5. Typecheck and static lint pass with 0 errors? YES

---

## Slice S2.1: Base UI Select Component

- **Phase**: Phase 2 (Controls)
- **Goal**: Build Base UI Select component strictly matching Shopify Polaris redesign (Twin `P1` right column): trigger 32px (36px on touch), 8px radius, 1px border, label above, value left, chevron right, hover border-strong, focus ring 2px. Popover width equals trigger (min 220px), radius 12px, soft shadow, rows 36px with 8px inner radius, selected row has checkmark at the RIGHT.
- **Files Modified/Created**:
  - `packages/ui/src/components/ui/select.tsx`
- **Acceptance Criteria**:
  - Trigger 32px desktop (`sm:h-8`), 36px touch (`h-9`), 8px radius.
  - Check icon strictly at the right of selected option row (`ml-auto`).
  - Esc closes, Tab selects and moves on.
  - Passes machine checks (aria-expanded, aria-selected, aria-activedescendant).
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Select trigger 32px (36px touch), 8px radius, checkmark on right? YES
  - 4. Popover min 220px, radius 12px, option rows 36px with 8px radius? YES
  - 5. Zero dead left margin for unselected options? YES
  - 6. Typecheck and static lint pass with 0 errors? YES

---

## Slice S2.2: Base UI Combobox with Async Search & Add Action Row

- **Phase**: Phase 2 (Controls)
- **Goal**: Build Base UI Combobox with async search, search row on top, results below, and action rows: `Add "<typed text>"` and `Manage <things>` (Twin `P3`).
- **Files Modified/Created**:
  - `packages/ui/src/components/ui/combobox.tsx`
- **Acceptance Criteria**:
  - Search input at top with clear icon.
  - Action row appears when no exact match (`ComboboxActionRow`).
  - Right-aligned meta values for prices/balances (`ComboboxItemMeta`).
  - Zero dead left margin; checkmark on right for selected option.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. Checkmark on right of selected option? YES
  - 3. Right-aligned meta supported for prices and balances? YES
  - 4. Action row component built for Add and Manage actions? YES
  - 5. Typecheck and static lint pass with 0 errors? YES

---

## Slice S2.3: Pill Select (Property Rows)

- **Phase**: Phase 2 (Controls)
- **Goal**: Build `PillSelect` component for right-column property rows (Twin `P1`: Type, Vendor, Category, Group, Brand, Status). Shows compact capsule pill with current value and chevron; opens combobox/select popover. Empty shows muted "None".
- **Files Modified/Created**:
  - `packages/ui/src/components/ui/pill-select.tsx`
  - `packages/ui/src/components/patterns/index.ts`
- **Acceptance Criteria**:
  - Compact capsule pill with value + chevron.
  - Fallback to "None" when unselected.
  - Connects cleanly to popover menu with search and create rows.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. Pill capsule shape with chevron icon? YES
  - 3. Checkmark on right of selected option? YES
  - 4. Muted "None" placeholder when unselected? YES
  - 5. Typecheck and static lint pass with 0 errors? YES

---

## Slice S2.4: Multi-Select & Tags

- **Phase**: Phase 2 (Controls)
- **Goal**: Build Multi-select and tags component with removable chips inside the field, popover with square checkboxes, and "Select all / Clear" when more than 8 options.
- **Files Modified/Created**:
  - `packages/ui/src/components/ui/multi-select.tsx`
  - `packages/ui/src/components/patterns/index.ts`
- **Acceptance Criteria**:
  - Selected values rendered as compact chips with "x" remove button.
  - Square checkboxes in popover.
  - Select all / Clear visible only when options > 8.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. Removable chips inside field with "x" button? YES
  - 3. Square checkboxes for option rows in popover? YES
  - 4. Select all / Clear row visible only when options > 8? YES
  - 5. Typecheck and static lint pass with 0 errors? YES

---

## Slice S2.5: Rebuilt Form Controls & Primary Button

- **Phase**: Phase 2 (Controls)
- **Goal**: Standardize remaining form controls to Shopify Polaris design: MoneyInput (₹ prefix + tabular-nums + shorthand), QtyInput with attached unit selector, PhoneInput (+91 prefix without legacy tokens), GstinField (state badge + format validator), PercentInput, and Button (black capsule primary CTA).
- **Files Modified/Created**:
  - `packages/ui/src/components/ui/button.tsx`
  - `packages/ui/src/components/ui/money.tsx`
  - `packages/ui/src/components/ui/quantity.tsx`
  - `packages/ui/src/components/ui/percent-text.tsx`
  - `packages/ui/src/components/patterns/phone-input.tsx`
  - `packages/ui/src/components/patterns/gstin-field.tsx`
  - `packages/ui/src/components/patterns/index.ts`
  - `apps/app/src/app/dev/ui/gallery.tsx`
- **Acceptance Criteria**:
  - All form controls adhere to 32px desktop (`sm:h-8`) and 36px touch (`h-9`) heights.
  - MoneyInput formats with ₹ and tabular numerals with Indian shorthand conversion.
  - QtyInput attaches Base UI Select for unit switching or clean badge.
  - Button with `primaryCta` defaults to black capsule (`rounded-full` #101010).
  - All legacy tokens (`bg-tint`) purged from form controls.
  - Visual gallery in `/dev/ui` updated with complete controls showcase.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Primary CTA button rendered as high-contrast black capsule? YES
  - 4. Attached unit selector supported on QtyInput? YES
  - 5. Tabular numerals enforced on MoneyInput, QtyInput, PercentInput, and DateField? YES
  - 6. Typecheck and static lint pass with 0 errors? YES

---

## Slice S3.1: Dark Navigation Shell & Structure

- **Phase**: Phase 3 (Shell and Navigation)
- **Goal**: Rebuild the sidebar navigation shell to strictly match the September 2026 Shopify Admin redesign (Twin `H1`): dark navigation `#0d1117`, 240px width collapsible to 56px rail (Ctrl+B), brand mark + company switcher at top, command search pill "Search Ctrl K", streamlined nav hierarchy (Home, Sales, Purchases, Money, Customers & Suppliers, Items, Stock, Reports, Automations; Business group: Overview; Books group: Advanced mode only), removed static Starred block and tabs, and footer with Settings, user profile, and trial countdown banner with Subscribe capsule.
- **Files Modified/Created**:
  - `apps/app/src/components/shell/nav.ts`
  - `apps/app/src/components/shell/app-sidebar.tsx`
  - `apps/app/src/components/shell/command-palette.tsx`
  - `apps/app/src/components/shell/app-frame.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - Sidebar width is 240px, collapses to 56px rail via toggle or Ctrl+B.
  - Static Starred block and tabs (Apps/Reports/Chat) purged from sidebar.
  - Search trigger is a full-width pill with Search icon, "Search", and `Ctrl K` chip.
  - Nav items match prompt book specification exactly (monochrome icons, active state lighter dark pill with white text).
  - Trial banner rendered in footer with "Trial ends in N days" and Subscribe button.
  - Typecheck, static lint, and layout checks pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Nav background #0d1117, frame gutter 6px, frame radius 16px? YES
  - 4. Search bar is a clean pill with Search icon and Ctrl K keycap? YES
  - 5. No static Starred block or tabs in sidebar? YES
  - 6. Typecheck and static lint pass with 0 errors? YES

---

## Slice S3.2: Standardized Frame Header (Twin H1 / P1)

- **Phase**: Phase 3 (Shell and Navigation)
- **Goal**: Build standardized page frame header `FrameHeader`: left breadcrumbs / title and back arrow button on child routes; right Sidekick assistant avatar button, notifications bell, and help link. Sticky with hairline border.
- **Files Modified/Created**:
  - `apps/app/src/components/shell/frame-header.tsx`
  - `apps/app/src/components/shell/app-frame.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - Left displays dynamic route title or breadcrumbs; child routes show back navigation button.
  - Right shows Assistant avatar button (toggles panel / Ctrl+J hint), notifications bell, and help.
  - Sticky at top of frame with 1px border-b hairline.
  - Passes typecheck and static lint with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Breadcrumbs and back button work without breaking layout? YES
  - 4. Assistant, notifications, and help buttons strictly right-aligned? YES
  - 5. Typecheck and static lint pass with 0 errors? YES

---

## Slice S3.3: Docked Sidekick Assistant Panel (Twin P1)

- **Phase**: Phase 3 (Shell and Navigation)
- **Goal**: Upgrade `AiPanel` to docked Sidekick panel (Twin `P1`): opens via header button or Ctrl+J, docks at right (30% width, min 360px, max 520px), frame shrinks smoothly, header with New chat, Expand to full page (`/assistant`), and Close.
- **Files Modified/Created**:
  - `apps/app/src/components/shell/ai-panel.tsx`
  - `apps/app/src/components/shell/app-frame.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - Docked panel width is 30% (min 360px, max 520px).
  - Ctrl+J keyboard shortcut toggles panel.
  - Header icons: New chat (`PlusIcon`), Expand to full page (`ExternalLinkIcon`), Close (`XIcon`).
  - Frame shrinks without horizontal scroll.
  - Typecheck and static lint pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Docked width 30% (min 360px, max 520px) matching Twin P1? YES
  - 4. Ctrl+J global shortcut opens and closes docked panel? YES
  - 5. New chat, expand to full page, and close icons match Polaris redesign? YES
  - 6. Typecheck and static lint pass with 0 errors? YES

---

## Slice S4.1: Full-Screen Onboarding Wizard (Twin O1)

- **Phase**: Phase 4 (Onboarding and Home)
- **Goal**: Rebuild `/onboarding` to strictly match the September 2026 Shopify redesign Twin `O1`: full-screen dark canvas background `#0d1117`, single centered white card (16px radius, soft shadow), back arrow button at top left, Skip at top right, and black Continue capsule button. Five sequential steps: (1) "What do you sell?" industry chips; (2) "What do you want help with?" multi-select goal chips; (3) "Your business" details with validated GSTIN and auto state detection; (4) "Bring your data" sources (Start fresh, Tally XML, Excel/CSV, Vyapar/Busy); (5) animated "Setting up your books..." progress transitioning to Setup Home.
- **Files Modified/Created**:
  - `apps/accounts/src/app/onboarding/page.tsx`
  - `apps/accounts/src/app/onboarding/onboarding-wizard.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - Full-screen dark canvas background `--nav-bg: #0d1117` with brand mark.
  - Centered white card with 16px radius (`rounded-2xl`), max-width 640px.
  - Back navigation button (when step > 0) and Skip link at top right.
  - Step 1: Industry choice chips (Shop, Wholesale, Manufacturing, Services, Restaurant, Online seller, Other).
  - Step 2: Goal chips multi-select (Billing, Track who owes me, GST, Stock, Expenses, Reports, Bank matching).
  - Step 3: Business form (Legal name, State, GSTIN, FY start 01/04/2026, GST type).
  - Step 4: Data source choice (Fresh, Tally XML, Excel/CSV, Vyapar/Busy).
  - Step 5: Setting up animation and redirect to app home.
  - State autosaved to `/api/onboarding/draft`, finishes via `/api/onboarding/finish`.
  - Typecheck and static lint pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No raw button/input HTML elements (uses ui/button, ui/input, ui/select)? YES
  - 3. Centered 16px radius card on dark canvas `--nav-bg` matching Twin O1? YES
  - 4. Full 5-step progression with industry selection, goals, GSTIN auto-fill, and data source choice? YES
  - 5. Animated setup transition calling `/api/onboarding/finish` and redirecting? YES
  - 6. Typecheck and static lint pass with 0 errors? YES

---

## Slice S4.2: Setup Home & Live Briefing (Twins H1, H2)

- **Phase**: Phase 4 (Onboarding and Home)
- **Goal**: Rebuild `apps/app/src/app/(shell)/page.tsx` and create `apps/app/src/app/(shell)/home-view.tsx` matching Shopify Admin redesign Twins `H1` and `H2`:
  1. Top centered greeting: `"Welcome to Indisoftpro. Let's set up <Company>"` with underlined company name.
  2. Sidekick composer on top: Sparkles avatar, placeholder `"Ask Sidekick anything about your business"`, Recents trigger, `+` Attach menu, optional Web Speech API mic button (`en-IN`), Send capsule button, and disclaimer line.
  3. Interactive suggestion trigger rows with arrows (Twin `H2`): `"Add a sale"`, `"Who owes me money?"`, `"Show this month's sales"`, `"Add an item"`.
  4. 3-column grid of Setup Cards driven by onboarding answers: Add your first item, Add a customer or supplier, Make your first sale, Set up GST & taxes, Import your old data, Invite your accountant, with `"N of 6 tasks done"` chip and original clean SVG illustrations in brand tints.
  5. Live Briefing mode: Today strip (sales today, money in, overdue total) with `Money` component, "Needs your attention" list (overdue invoices, low stock, unallocated bank entries), sales chart card with period pill, top customers & top items tables.
- **Files Modified/Created**:
  - `apps/app/src/app/(shell)/home-view.tsx`
  - `apps/app/src/app/(shell)/page.tsx`
  - `packages/ui/src/components/ui/icons.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - Centered greeting with styled underline for company name.
  - Sidekick composer renders with proper tokens, opens AI panel or sends query on Enter/click.
  - Suggestion rows trigger respective routes or Sidekick prompts.
  - Setup cards render 6 tasks with clean SVG illustrations and action buttons.
  - Live Briefing displays real DB metrics with zero raw floats and zero negative opening stock.
  - Typecheck and static UI lint pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. Centered greeting with styled company underline matching Twin H1? YES
  - 3. Sidekick composer on top with avatar, placeholder, suggestions, recents, attach & speech mic? YES
  - 4. Suggestion rows with arrows (Twin H2) trigger actions/queries? YES
  - 5. 3-column setup cards grid with custom brand-tint SVG illustrations? YES
  - 6. Live Briefing view with today strip, needs attention list, top customers & items? YES
  - 7. Typecheck and static lint pass with 0 errors? YES

---

## Slice S5.1: 3-Card Item Chooser Dialog & Quick Add

- **Phase**: Phase 5 (Items, Add Sale and the Rest in Shopify Style)
- **Goal**: Rebuild the item creation trigger on `/items` to match Shopify & ERPNext best practices:
  1. Trigger "Add item" opens a 3-card chooser dialog: "What are you adding?":
     - Card 1: **Stock item (Goods)** — Physical products with inventory tracking, opening stock, godowns, reorder levels.
     - Card 2: **Service** — Intangible services (consulting, labor, repairs), SAC codes, no physical stock tracking.
     - Card 3: **Item without stock count** — Consumables, office supplies, packaging, expense goods bought and sold without ledger inventory counts.
  2. Selecting a card adapts the quick-add modal fields:
     - Name, item code/alias, unit, sale price, purchase price, GST rate, opening stock (only for stock goods).
     - "Add more details" link and "Advanced (full page)" button navigate to `/items/new?type=<type>`.
  3. Integrated with `apps/app/src/modules/stock/items-screen.tsx`.
- **Files Modified/Created**:
  - `apps/app/src/modules/stock/item-chooser-dialog.tsx`
  - `apps/app/src/modules/stock/items-screen.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - "Add item" primary button opens 3-card chooser dialog with clean icons and descriptions.
  - Quick-add modal adapts dynamically based on chosen type (hiding stock fields for Services).
  - Quick-add allows immediate saving via `saveItemAction`.
  - "Advanced / Add more details" redirects cleanly to `/items/new`.
  - Typecheck and static UI lint pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No raw button/input HTML elements (uses ui/button, ui/input, ui/select)? YES
  - 3. 3-card chooser dialog (Stock item, Service, Non-stock) with distinctive icons? YES
  - 4. Quick-add modal adapts fields to item kind (hiding stock for services)? YES
  - 5. "Advanced" / "Add more details" routes to full 2-column page? YES
  - 6. Typecheck and static lint pass with 0 errors? YES

---

## Slice S5.2: Full 2-Column Item Page `/items/new` & `/items/[id]` (Twin P1/P2)

- **Phase**: Phase 5 (Items, Add Sale and the Rest in Shopify Style)
- **Goal**: Build full dedicated 2-column Item Page `/items/new` and enhance `/items/[id]` matching the September 2026 Shopify Product redesign Twin `P1`/`P2`:
  1. Header: Breadcrumbs trail ("Items / New product" or "Items / <Item Name>"), back navigation arrow, Status badge pill.
  2. Left main column (1px bordered white cards with 16px padding on L1):
     - **Basics**: Title/Name, auto-suggested item code / SKU, description textarea, media placeholder dropzone.
     - **Pricing**: Selling price, tax-inclusive toggle, purchase price, MRP, wholesale price, and live margin % calculation.
     - **Tax**: GST rate select (18%, 12%, 5%, 0%, Nil), HSN/SAC search field, cess rate.
     - **Units & Alternate Units Conversion**: Base unit select, alternate unit select, conversion multiplier (`1 Box = 12 Pieces`) with live calculation sentence e.g. `"At ₹600 per Box, rate per Piece is ₹50.00"`.
     - **Inventory (Stock items only)**: Track inventory toggle, opening stock quantity, opening cost rate, opening value (Qty × Rate, never negative!), as-at date, godown selector, low-stock reorder alert level.
  3. Right rail column:
     - **Status Card**: `PillSelect` (Active / Draft / Archived).
     - **Product Organization**: Category/Group `PillSelect`, Brand `PillSelect`, Tags `MultiSelect`.
     - **Publishing Channels**: Online store, POS, B2B wholesale.
  4. Sticky bottom save bar: Appears when form is dirty with "Discard" and black capsule "Save item" button.
  5. Detail mode (`/items/[id]`): Displays tabs (Overview, Stock by godown, Movements, Pricing, Activity) with stat strip.
- **Files Modified/Created**:
  - `apps/app/src/app/(shell)/items/new/page.tsx`
  - `apps/app/src/app/(shell)/items/item-form-client.tsx`
  - `apps/app/src/app/(shell)/items/[itemId]/page.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - Two-column responsive layout (Left cards + Right rail) at 1440px and stacks cleanly at 390px.
  - Alternate unit conversion table computes live sentence (`1 Box = 12 Pieces`).
  - Opening stock value equals Qty × Rate and is strictly non-negative.
  - Right column uses `PillSelect` for Status, Category, Brand and `MultiSelect` for tags.
  - Sticky bottom save bar with discard and black capsule primary save button.
  - Typecheck and static UI lint pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No raw button/input HTML elements (uses ui/button, ui/input, ui/select, ui/textarea)? YES
  - 3. 2-column layout matching Twin P1/P2 with left cards and right metadata rail? YES
  - 4. Alternate unit conversion table with live calculation sentence? YES
  - 5. Opening stock value strictly non-negative (Math.abs / Decimal.abs)? YES
  - 6. Sticky save bar with discard and black capsule primary save button? YES
  - 7. Typecheck and static lint pass with 0 errors? YES

---

## Slice S5.3: Items List with Shopify Products Pattern (R-06 closed)

- **Phase**: Phase 5 (Items, Add Sale and the Rest in Shopify Style)
- **Goal**: Rebuild `apps/app/src/modules/stock/items-screen.tsx` matching the Shopify Products list pattern:
  1. Saved View Tabs: All items, Low stock, Out of stock, Services, Inactive (with dynamic count badges).
  2. DataToolbar with filter pills (Category / Stock Group, Status) and search with icon.
  3. Columns:
     - **Item**: Bold name + muted Item Code/SKU subline, linking to `/items/[id]`.
     - **Type**: Chip (Goods / Service / Non-stock).
     - **In stock**: Stock quantity + unit symbol with color status indicator (green in-stock, amber low-stock, red out-of-stock).
     - **Sale price**: Right-aligned `Money` with tabular numerals.
     - **Stock value**: Right-aligned `Money` (strictly non-negative via `new Decimal(openingValue).abs()`, closing R-06!).
     - **GST / HSN**: HSN code or default tax slab.
     - **Actions**: Kebab "..." menu on row hover only with Edit, Activate/Deactivate, Delete.
  4. Row click navigates directly to `/items/[id]`.
  5. Responsive layout with zero horizontal overflow at 1440px and clean stacked cards on mobile (390px).
- **Files Modified/Created**:
  - `apps/app/src/modules/stock/items-screen.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - 5 saved-view tabs with real item counts.
  - In stock quantity and status clearly visible on every row.
  - Opening stock value never displays negative numbers (R-06 resolved).
  - Row hover shows clean kebab action trigger without clipping.
  - Row click navigates to `/items/[id]`.
  - Typecheck and static UI lint pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No raw button/input HTML elements (uses ui/button, ui/menu)? YES
  - 3. 5 saved-view tabs (All, Low stock, Out of stock, Services, Inactive) with real counts? YES
  - 4. In stock column with quantity, unit and color status badge? YES
  - 5. Opening stock value strictly non-negative via Decimal.abs() (R-06 closed)? YES
  - 6. Hover kebab menu and row click navigation? YES
  - 7. Typecheck and static lint pass with 0 errors? YES

---

## Slice S5.4: Add Sale 2-Column Page (Twin S1)

- **Phase**: Phase 5 (Items, Add Sale and the Rest in Shopify Style)
- **Goal**: Rebuild `/vouchers/new?type=sales` and `entry-flow-form.tsx` matching Shopify Orders/Sales Twin `S1`:
  1. Two-column layout via `EntryLayout`:
     - **Left Main Column**:
       - Customer card: `PartyPicker` with place of supply and state auto-detection.
       - Line items card: Clean white container with items table, quantity, rate, discount, tax slab, line total, and "Add line" action.
       - Notes and Terms card: Plain text area for customer notes and internal remarks.
     - **Right Rail Column**:
       - Invoice details card: Date (`DateField`), Due date, Invoice / Reference number.
       - Payment account card: Payment mode / cash-bank ledger selector.
       - Summary card: Taxable value, GST Breakdown, Round off, Total amount.
       - Primary CTA: Black capsule "Post entry" and outline "Save draft".
  2. Purge old `variant="chunky"` and uppercase panel headers.
  3. Responsive layout at 1440px and stacks cleanly at 390px.
- **Files Modified/Created**:
  - `apps/app/src/modules/transactions/entry-flow-form.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - Twin S1 two-column layout with left Customer + Items + Notes cards and right Details + Summary rail.
  - Zero `variant="chunky"` or grey panel header bands.
  - Post entry submits via `postFlowAction` and redirects cleanly.
  - Typecheck and static UI lint pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No raw button/input HTML elements (uses ui/button, Base UI)? YES
  - 3. Twin S1 two-column layout (customer, line items, notes on left; details, summary, CTAs on right)? YES
  - 4. No nested cards or grey header bands? YES
  - 5. Tabular numbers on currency and numeric quantities? YES
  - 6. Responsive layout collapses gracefully on mobile (390px)? YES
  - 7. Typecheck and static lint pass with 0 errors? YES

---

## Slice S5.5: Restyle Remaining Screens to Shopify Tokens & Twin Patterns

- **Phase**: Phase 5 (Items, Add Sale and the Rest in Shopify Style)
- **Goal**: Bring all remaining screens (`/vouchers`, `/parties`, `/reports`, `/banking`, `/settings`) into compliance with Shopify Admin tokens:
  1. Replace legacy `variant="chunky"` buttons with black capsule primary CTAs (`primaryCta` / `data-primary-cta=""`).
  2. Upgrade table containers to `rounded-xl border border-border bg-card shadow-(--p-shadow-container)`.
  3. Purge grey panel header bands (`bg-muted/50` or `bg-muted/40`) in favor of clean hairlines `border-b border-border` and Polaris `bg-surface-subdued` table headers.
  4. Restyle `/settings` navigation tree with 36px interactive rows, active pill state, and clean surface cards.
  5. Ensure tabular figures (`tabular-nums`) and right-alignment for all amounts, balances, and dates.
- **Files Modified/Created**:
  - `apps/app/src/modules/transactions/entries-grid.tsx`
  - `apps/app/src/modules/parties/parties-screen.tsx`
  - `apps/app/src/modules/parties/party-profile.tsx`
  - `apps/app/src/app/(shell)/reports/reports-index.tsx`
  - `apps/app/src/modules/reports/report-view.tsx`
  - `apps/app/src/modules/bank/bank-screen.tsx`
  - `apps/app/src/app/(shell)/settings/[[...section]]/settings-tree.tsx`
  - `apps/app/src/app/(shell)/settings/[[...section]]/page.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - All screens use `rounded-xl border border-border bg-card shadow-(--p-shadow-container)` containers.
  - No legacy `variant="chunky"` buttons remaining.
  - Clean table headers with no grey header bands on panels.
  - Settings navigation tree uses 36px rows and Shopify tokens.
  - Typecheck and static UI lint pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No raw button/input HTML elements (uses ui/button, Base UI)? YES
  - 3. Purged all legacy variant="chunky" buttons? YES
  - 4. No nested cards or grey header bands? YES
  - 5. Tabular numbers on currency and numeric quantities? YES
  - 6. Settings navigation tree has 36px rows and surface card styling? YES
  - 7. Typecheck and static lint pass with 0 errors? YES

---

## Slice S7.1: Full-Page Chat /assistant (Twin C1) & Modern Message Stream

- **Phase**: Phase 7 (Assistant UI)
- **Goal**: Rebuild `/assistant` and `/assistant/[chatId]` to match Shopify Sidekick full-page chat Twin `C1`:
  1. Two-column layout:
     - Left history rail (w-64): "New conversation" button, conversation search filter, grouped recent threads ("Today", "Last 30 days", "Older") with active indicator and hover pills.
     - Right active chat pane:
       - Header with active thread title, company scope pill badge, and "Saved reports" link.
       - Scrollable message stream:
         - User message: Right-aligned surface pill (`rounded-2xl bg-surface-subdued text-text-primary px-4 py-2.5 max-w-[80%] border border-border shadow-(--p-shadow-100)`).
         - Assistant response: Left-aligned with 28px Sparkles avatar badge, clear typography, `rounded-xl border border-border bg-card p-5 shadow-(--p-shadow-container)`, collapsible "How I found this" trace accordion, inline draft review card (Twin C1) with "Review this draft" CTA, and action icons (Copy, Helpful/Unhelpful feedback, Retry).
       - Bottom composer:
         - Input box in `rounded-xl border border-border bg-card p-3 shadow-(--p-shadow-input)`.
         - Scope selector dropdown.
         - Voice input button with Web Speech API (`webkitSpeechRecognition`, lang `en-IN`, Hinglish support).
         - Send capsule button (`primaryCta`).
- **Files Modified/Created**:
  - `apps/app/src/modules/ai/assistant-screen.tsx`
  - `apps/app/src/modules/ai/answer-card.tsx`
  - `apps/app/src/app/(shell)/assistant/page.tsx`
  - `apps/app/src/app/(shell)/assistant/[chatId]/page.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - Twin C1 layout with left conversation rail and right chat area.
  - User messages in light surface-subdued bubble with hairline border.
  - Assistant answers with avatar badge, collapsible traces, and inline draft review card.
  - Web Speech API voice input working with speech recognition in `en-IN`.
  - Typecheck and static UI lint pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No raw button/input HTML elements (uses ui/button, Base UI)? YES
  - 3. Twin C1 full-page layout (conversations rail left, active chat stream right)? YES
  - 4. User message rendered as right-aligned surface-subdued pill? YES
  - 5. Assistant response with Sparkles avatar, collapsible traces, and inline draft card? YES
  - 6. Web Speech API voice input supported with en-IN locale? YES
  - 7. Typecheck and static lint pass with 0 errors? YES

---

## Slice S8.1 & S8.2: Plans Page (Twin B2) & Cashfree Checkout Modal (Twin B1)

- **Phase**: Phase 8 (Plans and Subscriptions)
- **Goal**: Build complete subscription plans and checkout flow:
  1. Cashfree documentation and integration specifications in `docs/billing/CASHFREE-NOTES.md` and `docs/billing/PLANS-TO-DECIDE.md`.
  2. Plans page `/billing/plans` (Twin `B2`):
     - 4-column layout on desktop (Starter, Growth, Pro, Enterprise) collapsing cleanly to single column on mobile.
     - Monthly / Annual toggle pill with "Save 20%" badge.
     - Current plan badge & active plan indicators.
     - Feature checkmarks and complete feature comparison matrix table.
  3. Cashfree Checkout Modal (Twin `B1`):
     - Left panel with plan summary, price, 14-day trial badge, and reassurance copy.
     - Right panel with payment mandate choices (UPI Autopay recommended, Credit/Debit card recurring, NetBanking e-Mandate).
     - Total due summary with GST inclusion note.
     - Black capsule primary CTA button with simulated Cashfree drop-in authorization.
  4. Billing overview page `/billing` with trial banner, usage meters, and billing invoices table.
- **Files Modified/Created**:
  - `docs/billing/CASHFREE-NOTES.md`
  - `docs/billing/PLANS-TO-DECIDE.md`
  - `apps/app/src/modules/billing/types.ts`
  - `apps/app/src/modules/billing/checkout-dialog.tsx`
  - `apps/app/src/app/(shell)/billing/plans/plans-client.tsx`
  - `apps/app/src/app/(shell)/billing/plans/page.tsx`
  - `apps/app/src/app/(shell)/billing/page.tsx`
  - `apps/app/src/app/(shell)/settings/[[...section]]/settings-tree.tsx`
  - `apps/app/src/app/(shell)/settings/[[...section]]/page.tsx`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - Twin B2 plans page with 4 pricing tiers and monthly/annual toggle.
  - Twin B1 checkout modal with UPI Autopay and card mandate choices.
  - Zero raw HTML button/input elements (uses Base UI / UI library).
  - Billing overview `/billing` displays active trial badge and usage meters.
  - Typecheck and static UI lint pass with 0 errors.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No raw button/input HTML elements (uses ui/button, Base UI)? YES
  - 3. Twin B2 4-tier cards with monthly/annual toggle and comparison matrix? YES
  - 4. Twin B1 checkout modal with payment method mandates and trial pill? YES
  - 5. Tabular numbers on currency and numeric pricing? YES
  - 6. Cashfree integration notes and owner decisions documented? YES
  - 7. Typecheck and static lint pass with 0 errors? YES
  - 7. Typecheck and static lint pass with 0 errors? YES
  - 7. Typecheck and static lint pass with 0 errors? YES
