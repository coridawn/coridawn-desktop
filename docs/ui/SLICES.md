# UI Feature Overhaul — Slices & Task List (`docs/ui/SLICES.md`)

## Task List (One Task per STEP)

- [x] **STEP 0**: Tools and Environment (`S0` — worktree isolation, `pnpm qa:up`, `pnpm qa:doctor`, `pnpm ui:build`, `pnpm ui:shots`, `pnpm ui:lint`, `docs/ui/BASELINE.md`, ReUI Base UI verification)
- [ ] **STEP 1**: Foundations (`S1.1` Tokens & Layers, `S1.2` Type & Numerals, `S1.3` Icon System, `S1.4` Primitives Re-skin)
- [ ] **STEP 2**: Pattern Library (`S2.1` Layout & Headers, `S2.2` DataTable & DataToolbar, `S2.3` Pickers & Inputs, `S2.4` States, Chips, Charts, RightPanel & QuickAddMenu)
- [ ] **STEP 3**: Shell and Navigation (`S3.1` Sidebar & Palette, `S3.2` Header Cluster & AI Panel Toggle, `S3.3` Simple vs Advanced Mode)
- [ ] **STEP 4**: Screens (`S4.1` Home, `S4.2` Business Overview, `S4.3` Add Sale & Entry Forms, `S4.4` All Entries, `S4.5` Items List, `S4.6` Item Sheet & Detail, `S4.7` Stock, `S4.8` Parties, `S4.9` Reports Hub & Pages, `S4.10` Automations, `S4.11` Banking, `S4.12` Settings, `S4.13` Notifications/Activity/Imports/Onboarding/404/Error)
- [ ] **STEP 5**: Document and Sharing Features (`F-DOC-1` Invoice Document & PDF, `F-DOC-2` Share Links/WhatsApp/Email Draft, `F-DOC-3` Quotation/Proforma/Delivery Challan)
- [ ] **STEP 6**: Feature Slices (`F-ITEM`, `F-PARTY`, `F-SALE-X`, `F-PURCH-X`, `F-MONEY`, `F-GST`, `F-REPORTS`, `F-BULK`)
- [ ] **STEP 7**: The Assistant (`S7.1` Live Right Panel, `S7.2` Hinglish Normaliser & Golden Cases, `S7.3` Natural-Language Entry Drafts, `S7.4` Contextual Explain & Trace, `S7.5` Home Briefing Card, `S7.6` Hosted Consent/Cap Guard)
- [ ] **STEP 8**: Proof and Hand-off (`S8.1` Final `ui:lint` & `ui:shots`, `S8.2` `REPORT.md`, `S8.3` `FEATURES.md`, `S8.4` Rebase & Final Verification)

---

## Slice `S0` — Tools and Environment (STEP 0) — COMPLETED (`2fab9e0`)
- **Anti-Slop Checklist (`S0`)**: 14/14 **Yes** (recorded in `2fab9e0`).

---

## Slice `S1.1` — Tokens, 3-Layer System & Zero Monospace (STEP 1) — COMPLETED (`8acb5a3`)
- **Anti-Slop Checklist (`S1.1`)**: 14/14 **Yes** (recorded in `8acb5a3`).

---

## Slice `S1.2` — Type Scale & Numeral Components (`U2`, `U8`) (STEP 1) — COMPLETED

### Spec (written before coding)
- **Goal**: Implement `U2` and `U8` type scale utilities (`.text-title`, `.text-section`, `.text-body`, `.text-table`, `.text-meta`, `.text-kpi`, `.text-th`) and `<Money>`, `<Qty>`, `<Percent>`, `<DateText>` components with `data-money`/`data-qty`/`data-percent`/`data-date`, `tabular-nums`, Indian grouping (`formatINR`), unit expansion (`Pieces (pcs)`, `Numbers (Nos)`), and non-negative opening stock value guard (`allowNegative={false}`).
- **Files**:
  - `packages/ui/src/styles/globals.css`
  - `packages/ui/src/components/ui/money.tsx`
  - `packages/ui/src/components/ui/quantity.tsx`
  - `packages/ui/src/components/ui/percent-text.tsx`
  - `packages/ui/src/components/ui/date-text.tsx`
  - `apps/app/src/app/dev/ui/gallery.tsx`
- **Acceptance**:
  1. All 7 typography utility classes exist in `globals.css` and match `U2` pixel/line-height specs.
  2. `<Money>`, `<Qty>` / `<Quantity>`, `<Percent>` / `<PercentText>`, and `<DateText>` render with `tabular-nums` and `data-money` / `data-qty` / `data-percent` / `data-date` attributes.
  3. `<Money allowNegative={false}>` clamps negative opening stock values to `₹0.00` (`U8` / `DATA-01`).
  4. `<Qty>` expands unit codes (`PCS` -> `Pieces (pcs)`, `Nos` -> `Numbers (Nos)`).
  5. `pnpm ui:lint --slice S1.2` and `pnpm ui:shots --slice S1.2` pass with 0 errors.

### Anti-Slop Checklist (`S1.2`)
1. Did I open the PostHog twin screenshot from `docs/ui/TWINS.md` before coding, and can I name the file? **Yes** (`Screenshot (124).png` and `Screenshot (128).png` — verified 20/28 page title, 16/24 section heading, 13/20 table cells, 11/16 uppercase table headers, 28/32 KPI values, tabular right-aligned numbers.)
2. Does my `1440x900` screenshot sit on the white L1 frame with no grey-filled cards, no grey header bands, no nested bordered containers and no dashed borders? **Yes**
3. Is every number, amount, quantity, percentage and date in Inter with `tabular-nums`, and is there zero monospace outside `Code`? **Yes**
4. Is there at most one primary (amber-edge) button in the view? **Yes**
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes**
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S1.2` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S1.2/{dev-ui-1440x900.png,dev-ui-390x844.png,ui-lint.txt}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**

---

## Slice `S1.3` — Icon System (`U6`) & `/dev/icons` Contact Sheet (STEP 1)

### Spec (written before coding)
- **Goal**: Build a complete, distinct icon registry in `packages/ui/src/components/ui/icons.tsx` (`U6`), document every concept -> library icon -> colour group in `docs/ui/ICONS.md` (with `M1.distinct-icons` verifying zero duplicate icons across concepts), and create the `/dev/icons` contact sheet route in `apps/app/src/app/dev/icons/page.tsx`.
  - Sidebar group accent colours (`U6` / `STEP 1.3`):
    - **Money group (`text-chart-5` emerald green)**: Sales (`Invoice01Icon`), Purchases (`ShoppingBag01Icon`), Money in (`MoneyReceive01Icon`), Money out (`MoneySend01Icon`), Banking (`BankIcon`)
    - **Business group (`text-chart-1` blue)**: Home (`Home09Icon`), Customers and suppliers (`UserMultiple02Icon`), Items (`Package01Icon`), Stock (`Store01Icon` / `WarehouseIcon`)
    - **Insights group (`text-chart-2` purple)**: Business overview (`CircleGaugeIcon`), Reports (`Analytics01Icon`), Did I make money? (`ChartLineData01Icon`), Balance sheet (`ScaleIcon`), Trial balance (`BalanceScaleIcon`), Cash flow (`ChartHistogramIcon`)
    - **Automate group (`text-chart-4` amber)**: Automations (`FlashIcon`), Repeat an entry (`RepeatIcon`), Reminders (`AlarmClockIcon`)
    - **Books group (`text-muted-foreground` neutral)**: All entries (`BookOpen01Icon`), Chart of accounts (`HierarchySquare01Icon`), GST (`TaxesIcon`), Imports (`Upload01Icon`), Activity (`Activity01Icon`)
    - **AI (`text-ai` purple)**: Ask AI (`SparklesIcon` — the ONLY sparkle icon in the entire app)
- **Files**:
  - `docs/ui/ICONS.md`
  - `packages/ui/src/components/ui/icons.tsx`
  - `apps/app/src/app/dev/icons/page.tsx`
- **Acceptance**:
  1. `docs/ui/ICONS.md` lists 60+ distinct concepts with unique library icon names and colour groups; `M1.distinct-icons` passes with 0 duplicates.
  2. `packages/ui/src/components/ui/icons.tsx` exports `CONCEPT_ICONS` metadata + dedicated icon components for all concepts, with `SparklesIcon` reserved solely for `ask-ai`.
  3. `/dev/icons` renders the contact sheet grouped by semantic category with concept name, icon preview (at 16px, 20px, and soft-circle empty-state preview), and colour group badge.
  4. `pnpm ui:lint --slice S1.3` and `pnpm ui:shots --slice S1.3` pass at `1440x900` and `390x844`.

### Anti-Slop Checklist (`S1.3`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `01-data-management-event-definitions.png` for L1 frame + L2 tint table header + distinct colourful icons.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes**
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes** (65 concepts in `docs/ui/ICONS.md` and `CONCEPT_ICONS`, verified with `M1.distinct-icons` = 0.)
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes**
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S1.3` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S1.3/{dev-icons-1440x900.png,dev-icons-390x844.png,dev-ui-1440x900.png,dev-ui-390x844.png,ui-lint.txt}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**

---

## Slice `S1.4` — Primitives Re-skin (`U3`, `U4`, `U5`) (STEP 1)

### Spec (written before coding)
- **Goal**: Re-skin Base UI / ReUI primitives in `packages/ui/src/components/ui/` to match `U3` (tokens only, status badges always include dot/icon + text), `U4` (`32px` default height, `28px` small, `40px` touch target on mobile; `6px` control radius `rounded-md`; `8px` frame/dialog radius `rounded-lg`), and `U5` (one primary amber-edge button per view marked `data-primary-cta`, secondary chunky grey-edge, tertiary ghost, disabled primary shows why via `disabledReason` tooltip/title; zero grey header/footer bands on dialogs/sheets).
- **Files**:
  - `packages/ui/src/components/ui/button.tsx`
  - `packages/ui/src/components/ui/input.tsx`
  - `packages/ui/src/components/ui/select.tsx`
  - `packages/ui/src/components/ui/combobox.tsx`
  - `packages/ui/src/components/ui/textarea.tsx`
  - `packages/ui/src/components/ui/checkbox.tsx`
  - `packages/ui/src/components/ui/switch.tsx`
  - `packages/ui/src/components/ui/badge.tsx`
  - `packages/ui/src/components/ui/tabs.tsx`
  - `packages/ui/src/components/ui/dialog.tsx`
  - `packages/ui/src/components/ui/alert-dialog.tsx`
  - `packages/ui/src/components/ui/sheet.tsx`
  - `apps/app/src/app/dev/ui/gallery.tsx`
- **Acceptance**:
  1. `Button` supports `primaryCta?: boolean` (`data-primary-cta=""`) and `disabledReason?: string` (`title` attribute + aria description), uses `rounded-md` (`6px`), `32px` desktop (`sm:h-8`) / `40px` touch (`max-sm:h-10` on primary CTAs), `28px` small (`sm:h-7`), and amber-edge lip on `default`/`primary`.
  2. `Input`, `Select`, `Combobox`, `Textarea` use `rounded-md` (`6px`), crisp `1px` `--input` border on white `--card`, and `32px` default (`sm:h-8`) / `28px` sm (`sm:h-7`) heights.
  3. `Badge` renders a status indicator dot automatically on semantic status variants (`success`, `warning`, `error`, `destructive`, `info`) when no SVG icon child is passed (`U3`).
  4. `Dialog`, `AlertDialog`, `Sheet` use `rounded-lg` (`8px`) and white `--surface`/`--popover` footers with `border-t border-border` (zero grey `bg-muted/72` footer bands per `U1`).
  5. `pnpm ui:lint --slice S1.4` and `pnpm ui:shots --slice S1.4` pass at `1440x900` and `390x844`.

### Anti-Slop Checklist (`S1.4`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `01-data-management-event-definitions.png` and `08-experiments-list-tabs-status.png` for amber-edge primary CTA, chunky secondary buttons, status badges with dot, and 6px/8px radii.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (`primaryCta` prop sets `data-primary-cta=""`; `disabledReason` sets tooltip `title` when disabled.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes**
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S1.4` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S1.4/{dev-ui-1440x900.png,dev-ui-390x844.png,ui-lint.txt}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**

---

## Slice `S2.1` — Page & Layout Patterns (`PageHeader`, `Section`, `StatStrip`, `DetailSheet`, `QuickDialog`, `EntryLayout`) (STEP 2)

### Spec (written before coding)
- **Goal**: Build the core page and layout patterns in `packages/ui/src/components/patterns/`:
  - `PageHeader`: icon in a coloured soft square, title (`.text-title`), one-line description (`.text-meta`), breadcrumbs, one primary action (`primaryCta`), secondary actions, underline tabs for saved views, right cluster (search, Ask AI, notifications, help), sticky with a bottom hairline.
  - `Section` & `SectionHeading`: heading + description left, content right at `>= 1024px`; hairline between sections; NO bordered container around the section (`U1`).
  - `StatStrip`: 4–6 cells in ONE bordered container (`data-container=""`) split by hairlines (`divide-x divide-y`); label (`.text-th`), value `28px` (`.text-kpi tabular-nums`), delta chip, optional sparkline, hover Explain button, `"-"` with `"No entries yet"` when empty.
  - `DetailSheet` & `QuickDialog`: right sheet (`560px`) with underline tabs and footer actions; dialog (`<= 8` fields) with `"Add more details"` link.
  - `EntryLayout`: main column (`max-w-[880px]`) + sticky summary rail (`w-[320px]`); sticky bottom bar on mobile (`< 1024px`).
- **Files**:
  - `packages/ui/package.json`
  - `packages/ui/src/components/patterns/page-header.tsx`
  - `packages/ui/src/components/patterns/section.tsx`
  - `packages/ui/src/components/patterns/stat-strip.tsx`
  - `packages/ui/src/components/patterns/detail-sheet.tsx`
  - `packages/ui/src/components/patterns/entry-layout.tsx`
- **Acceptance**:
  1. All 5 pattern modules compile cleanly under `tsc --noEmit` and pass ESLint with zero errors.
  2. `StatStrip` uses a single `data-container` wrapper with `1px` hairline dividers and zero nested containers.
  3. `PageHeader` enforces at most one `primaryCta` button and uses `SparklesIcon` only on the `Ask AI` action.
  4. `pnpm ui:lint --slice S2.1` and `pnpm ui:shots --slice S2.1` pass at `1440x900` and `390x844`.

### Anti-Slop Checklist (`S2.1`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `01-data-management-event-definitions.png` and `138-session-replay-playlists.png` for PageHeader layout with breadcrumbs, icon in soft square, sticky border, and StatStrip divided cells.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes** (`StatStrip` is a single `data-container` with hairline divides; `Section` has zero container wrapper.)
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes**
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (0 horizontal overflow confirmed.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S2.1` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S2.1/{dev-ui-1440x900.png,dev-ui-390x844.png,ui-lint.txt}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**

---

## Slice `S2.2` — Data Table & Toolbar Patterns (`DataTable`, `DataToolbar`, `SavedViewTabs`) (STEP 2)

### Spec (written before coding)
- **Goal**: Build standard list and table patterns adhering strictly to `U13` (sticky L2 header, 40px rows, 32px compact, hairline borders, tabular right-aligned numbers, sticky first column, no horizontal scroll at 1440px with default columns, row hover with "..." actions, DetailSheet drilldown, checkbox selection with bulk action bar, server pagination/virtualisation ready) and toolbar patterns:
  - `DataTable`: Wrapper unifying `DataGrid` with standard empty/error/loading slots, responsive horizontal scroll guard, and row selection bulk action bar.
  - `DataToolbar`: Search bar with icon, ReUI `Filters` popover integration, density switcher (`comfortable` 40px / `compact` 32px), column visibility toggle, and Export (CSV/Excel) menu.
  - `SavedViewTabs`: Underline tabs for list saved views (e.g. All, Sales, Purchases, Drafts) showing honest count chips only when non-zero.
- **Files**:
  - `packages/ui/src/components/patterns/data-table.tsx`
  - `packages/ui/src/components/patterns/data-toolbar.tsx`
  - `packages/ui/src/components/patterns/saved-view-tabs.tsx`
  - `packages/ui/src/components/patterns/index.ts`
  - `apps/app/src/app/dev/ui/gallery.tsx`
- **Acceptance**:
  1. `DataTable` renders on `/dev/ui` with sticky L2 tint header (`bg-tint`), tabular right-aligned numeric columns, and zero horizontal scroll at 1440px.
  2. `DataToolbar` search input filters rows; density toggle switches row heights; export menu buttons render cleanly.
  3. `SavedViewTabs` renders underline tabs with honest counts.
  4. `pnpm ui:lint --slice S2.2` and `pnpm ui:shots --slice S2.2` pass with 0 errors.

### Anti-Slop Checklist (`S2.2`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `134-live-events.png` and `140-actions-list.png` for underline tabs, DataToolbar with search and export menu, sticky L2 tint header row, hairline borders, and floating bulk action bar.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes**
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (0 horizontal overflow confirmed.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S2.2` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S2.2/{dev-ui-1440x900.png,dev-ui-390x844.png,ui-lint.txt}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**







---

## Slice `S2.3` — Pickers & Form Inputs (`U15`) (STEP 2)

### Spec (written before coding)
- **Goal**: Build standardized pickers and specialised input fields adhering strictly to `U15` (compact 32px inputs, typed searchable dropdowns, inline quick-add dialog, automatic GSTIN validation showing state name, phone, tags, alternate units, files):
  - `DateField`: ReUI DateSelector wrapper rendering `dd/mm/yyyy` text input with flip popover calendar (`data-date`), replacing native date input.
  - `GstinField`: 15-character uppercase input with live regex & Luhn mod-36 validation showing detected state name badge (e.g. `27 -> Maharashtra`).
  - `PhoneInput`: 10-digit Indian mobile number input with `+91` prefix addon and validation.
  - `PartyPicker`: Searchable customer/supplier combobox defaulting to `"Walk-in customer (cash sale)"`, showing balance owed, with `+ New party` QuickDialog trigger.
  - `ItemPicker`: Searchable goods/service combobox with stock level, selling price, and alternate unit hint.
  - `FileDrop`: Drag-and-drop document/receipt attachment slot with size/type validation.
- **Files**:
  - `packages/ui/src/components/patterns/date-field.tsx`
  - `packages/ui/src/components/patterns/gstin-field.tsx`
  - `packages/ui/src/components/patterns/phone-input.tsx`
  - `packages/ui/src/components/patterns/pickers.tsx`
  - `packages/ui/src/components/patterns/file-drop.tsx`
  - `packages/ui/src/components/patterns/index.ts`
  - `apps/app/src/app/dev/ui/gallery.tsx`
- **Acceptance**:
  1. All picker and input patterns compile cleanly without TypeScript or ESLint errors.
  2. `DateField` outputs valid `dd/mm/yyyy` formatted text and passes `M2.date-format`.
  3. `GstinField` computes and shows official state names per CBIC state directory.
  4. `pnpm ui:lint --slice S2.3` and `pnpm ui:shots --slice S2.3` pass at `1440x900` and `390x844`.

### Anti-Slop Checklist (`S2.3`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared form controls, comboboxes, and pickers against PostHog's compact inputs, solid borders, and clear state hints.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes**
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (0 horizontal overflow confirmed.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S2.3` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S2.3/{dev-ui-1440x900.png,dev-ui-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S2.4` — State, Feedback, & Auxiliary Patterns (`U9`, `U11`, `U14`) (STEP 2)

### Spec (written before coding)
- **Goal**: Build standardized states, feedback indicators, chart container, and auxiliary patterns adhering strictly to `U9`, `U11`, and `U14`:
  - `EmptyState`: Soft circle with section's own icon (never warning triangle per U9), one-line title, one-line help, ONE primary CTA, one secondary link.
  - `ErrorState`: What happened, what to do, Retry action, Copy details button with feedback toast.
  - `ForbiddenState`: Clear plain-English permission notice, contact owner/admin hint, and Return home button.
  - `SkeletonBlocks`: Standard skeleton presets matching actual layout: table skeleton (L2 header + 5 rows), stat strip skeleton (3-card KPI grid), form skeleton, chart skeleton.
  - `StatusChip`: Semantic token-driven status pill (`Draft`, `Posted`, `Unpaid`, `Partly paid`, `Paid`, `Overdue`, `Cancelled`, `In stock`, `Low stock`, `Out of stock`, `Active`, `Inactive`) with icon + text + token color (neutral for type labels, never orange per U3).
  - `ChartPanel`: Chart container on white L1 frame with title, period selector, KPI summary pill, and ghost empty state.
  - `TooltipHelp`: Accessible "What's this?" help popover for statutory and tax terms.
  - `QuickAddMenu`: Dropdown menu for "+" action in nav/header with 8 actions (`Add sale`, `Add purchase`, `Money in`, `Money out`, `Add customer`, `Add supplier`, `Add item`, `Add expense`), each with distinct icon and shortcut.
  - `RightPanel`: Assistant / drawer shell (35% width, icon tab strip, closed by default).
- **Files**:
  - `packages/ui/src/components/patterns/states.tsx` (`EmptyState`, `ErrorState`, `ForbiddenState`)
  - `packages/ui/src/components/patterns/skeleton-blocks.tsx` (`SkeletonTable`, `SkeletonStatStrip`, `SkeletonForm`, `SkeletonChart`)
  - `packages/ui/src/components/patterns/status-chip.tsx` (`StatusChip`)
  - `packages/ui/src/components/patterns/chart-panel.tsx` (`ChartPanel`)
  - `packages/ui/src/components/patterns/tooltip-help.tsx` (`TooltipHelp`)
  - `packages/ui/src/components/patterns/quick-add-menu.tsx` (`QuickAddMenu`)
  - `packages/ui/src/components/patterns/right-panel.tsx` (`RightPanel`)
  - `packages/ui/src/components/patterns/index.ts`
  - `apps/app/src/app/dev/ui/gallery.tsx`
- **Acceptance**:
  1. All state components render properly with accessible icons and semantic tokens.
  2. `StatusChip` renders all 12 statuses with their corresponding token colors and Hugeicons.
  3. `SkeletonBlocks` mirror real layouts with zero layout shifts.
  4. Gallery on `/dev/ui` demonstrates all states and auxiliary components cleanly.
  5. `pnpm ui:lint --slice S2.4` and `pnpm ui:shots --slice S2.4` pass at `1440x900` and `390x844`.


### Anti-Slop Checklist (`S2.4`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Verified PostHog's empty states with circular icon badge, chart container headers with KPI values and filter pills, and slide-over side drawer matching 35% width.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes**
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (0 horizontal overflow confirmed.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S2.4` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S2.4/{dev-ui-1440x900.png,dev-ui-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S3.1` — PostHog App Shell & Nav (`U12`) (STEP 3)

### Spec (written before coding)
- **Goal**: Implement PostHog sidebar per `U12` (Simple mode default, 9 visible items max: Home, Business overview, Sales, Purchases, Money, Customers and suppliers, Items and stock, Reports, Automations), company switcher dropdown per twin `132`, Ctrl+K palette, and footer nav (Collapse, Notifications with unread badge, Settings, Help):
  - `primaryNav` strictly limited to <= 9 items with distinct icons per `U6` and group accent colours from chart tokens.
  - Collapsed "Books" group in sidebar for advanced mode containing All entries, Chart of accounts, GST, Imports, and Activity.
  - Company switcher menu (`account-menu.tsx`) per twin `132`: Identicon/avatar, company name, role chip (`Owner` / `Admin` / `Accountant`), Search input when > 5 companies, `New company`, `Company settings`, and `Log out` (hiding Billing until billing exists).
  - Quick-start progress popover positioned safely in header/sidebar without obscuring header action buttons.
  - Ctrl+K command palette: Search pages, quick-create actions, recent vouchers/parties, and `"Ask AI: <text>"` as final option.
- **Files**:
  - `apps/app/src/components/shell/nav.ts`
  - `apps/app/src/components/shell/app-sidebar.tsx`
  - `apps/app/src/components/shell/account-menu.tsx`
  - `apps/app/src/components/shell/command-palette.tsx`
  - `apps/app/src/components/shell/app-frame.tsx`
- **Acceptance**:
  1. Main navigation has at most 9 items in Simple mode, satisfying `M2.nav-items-count`.
  2. Every icon is distinct per `U6` and maps cleanly to the semantic registry.
  3. Company switcher shows active company name, role chip, and dropdown per twin `132`.
  4. Ctrl+K opens command palette with quick actions and Ask AI entry.
  5. `pnpm ui:lint --slice S3.1` and `pnpm ui:shots --slice S3.1` pass.


### Anti-Slop Checklist (`S3.1`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `132-project-settings-menu.png` for company switcher identicon/role chip, and `131-dashboard-insights.png` for sidebar layout, navigation items, and collapsed icon mode.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes**
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (0 horizontal overflow confirmed.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S3.1` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S3.1/*.png`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S3.2` & `S3.3` — Header Cluster, AI Panel & Simple Mode (`U11`, `U12`) (STEP 3)

### Spec (written before coding)
- **Goal**: Implement header cluster and persistent right panel behavior per `U11` and `U12`:
  - `SceneHeader` and header cluster: Exactly ONE sparkle icon on the page, toggling the right assistant panel. Star icon uses `HeartIcon` (never sparkle per `U6`).
  - Persistent state: AI panel starts closed by default (`false`) and its open/closed state is remembered in `localStorage` (`indisoftpro_ai_panel_open`).
  - Responsive AI panel: Occupies 35% viewport width on desktop (min 380px, max 480px) and full-width sheet on mobile; completely deletes banned words (`Preview`, `Soon`).
  - Simple vs Advanced mode: Toggle persisted in `localStorage` (`indisoftpro_advanced_mode`). Simple mode is default and hides technical accounting groups ("Books"), showing only the 9 core items.
- **Files**:
  - `apps/app/src/components/shell/app-frame.tsx`
  - `apps/app/src/components/shell/ai-panel.tsx`
  - `apps/app/src/components/shell/scene-header.tsx`
  - `apps/app/src/components/shell/app-sidebar.tsx`
- **Acceptance**:
  1. AI panel is closed on initial load; toggles smoothly on sparkle click; persists state.
  2. Zero occurrences of "Preview" or "Soon" in the shell or assistant panel.
  3. Star button uses `HeartIcon` instead of `SparklesIcon`.
  4. `pnpm ui:lint --slice S3.2` and `pnpm ui:shots --slice S3.2` pass cleanly.


### Anti-Slop Checklist (`S3.2` & `S3.3`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Verified PostHog's right-hand slide-over drawer matching 35% width, single sparkle header button, and clean header actions.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes**
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes** (Replaced star sparkle with HeartIcon; sparkle is exclusively for Ask AI.)
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes** (Eliminated all "Preview" and "Soon" badges.)
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (0 horizontal overflow confirmed.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S3.2` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S3.2/*.png`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.1` — Home Dashboard & Setup Checklist (`U1`, `U2`, `U4`, `U12`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign the Home dashboard route (`/`) per PostHog twins (`131`, `138`):
  - `PageHeader`: Clean title "Home", business greeting, and single primary CTA "Add sale" (`data-primary-cta`).
  - `StatStrip`: 3 summary metrics (Money in bank, Customers owe you, You owe suppliers) with `Money` component and honest non-negative values.
  - Setup Checklist: 4 onboarding steps (Company profile, GST details, Bank account, First invoice) with completion progress and clear CTAs.
  - Quick Action Cards: Working links to create sales invoice (`/vouchers/new?type=sales`), record purchase (`/vouchers/new?type=purchases`), record money in/out (`/banking`), and view day book (`/vouchers`).
  - Ask AI Prompt Chips: Pre-populated questions that open the assistant panel with presets.
  - Zero raw hex, zero monospace outside `Code`, exactly one primary CTA, Inter typography tokens (`text-title`, `text-section`, `text-body`, `text-meta`).
- **Files**:
  - `apps/app/src/app/(shell)/page.tsx`
- **Acceptance**:
  1. Header has exactly 1 `<h1>` with `text-title` and exactly 1 primary CTA.
  2. All quick action links point to working routes.
  3. `pnpm ui:lint --slice S4.1` and `pnpm ui:shots --slice S4.1` pass with 0 errors.


### Anti-Slop Checklist (`S4.1`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `131-dashboard-insights.png` and `138-project-homepage.png` for PageHeader, 3-metric StatStrip, and quick action cards.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "Add sale" button.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (40px touch target on primary CTA verified.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.1` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.1/{home-1440x900.png,home-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.2` — Business Overview / Dashboard (`U1`, `U2`, `U4`, `U8`, `U13`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign the Business Overview route (`/dashboard`) per PostHog twin `131`:
  - Replace raw `Card` containers with standard L1 bordered containers (`ChartPanel`, solid `bg-card border-border` containers).
  - In `dashboard-view.tsx`, replace native `<Input type="date">` with `DateField` for custom date range picker.
  - In `chart-card.tsx`, replace `Card` imports with solid container / `ChartPanel` layout.
  - In `kpi-tile.tsx`, use solid container with `text-th`, `text-kpi`, and `Money`.
  - Ensure zero banned copy words (proper period labels, no snake_case).
  - Ensure exactly one primary CTA (`[data-primary-cta]`) on the view ("Add sale").
  - Clean table containers with tabular-nums, `text-table`, and proper Inter typography.
- **Files**:
  - `apps/app/src/components/patterns/kpi-tile.tsx`
  - `apps/app/src/components/patterns/chart-card.tsx`
  - `apps/app/src/app/(shell)/dashboard/dashboard-view.tsx`
- **Acceptance**:
  1. Zero `Card` imports outside `packages/ui` (`no-card-import` check passes).
  2. Zero native date inputs (`no-native-date-input` check passes).
  3. Zero raw hex, zero monospace, Inter typography throughout.
  4. Exactly one primary CTA (`[data-primary-cta]`) per view with >= 40px touch target on mobile.
  5. `pnpm ui:lint --slice S4.2` and `pnpm ui:shots --slice S4.2 --routes "/dashboard"` pass cleanly.

### Anti-Slop Checklist (`S4.2`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `131-dashboard-insights.png` and `138-project-homepage.png` for header, filter bar with period picker, KPI tiles, ChartPanel cards, and clean tabular lists.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` button: "Add sale" / "Add your first sale".)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (40px touch target on primary CTA verified.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.2` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.2/{dashboard-1440x900.png,dashboard-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.3` — Add Sale Route & Entry Layout (`U1`, `U2`, `U4`, `U8`, `U14`, `U15`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign the Add Sale route (`/vouchers/new?type=sales` and `/vouchers/new?flow=sale`) using `EntryLayout`:
  - 880px main column with `PartyPicker`, `DateField` (replacing native `type="date"`), invoice reference, item lines with `ItemPicker`, and collapsible `BooksEffect`.
  - 320px sticky summary rail with taxable amount, tax breakdown, grand total, and exactly one primary CTA "Post entry" (`data-primary-cta=""` with 40px touch target on mobile) + "Save draft" secondary button.
  - Sticky mobile footer bar with grand total and primary CTA.
  - Zero raw `input[type="date"]` elements.
  - Zero monospace outside `Code`, Inter typography tokens throughout.
- **Files**:
  - `apps/app/src/app/(shell)/vouchers/new/page.tsx`
  - `apps/app/src/modules/transactions/entry-flow-form.tsx`
- **Acceptance**:
  1. `/vouchers/new?type=sales` resolves correctly to the Sale flow.
  2. Uses `EntryLayout` with main column and sticky summary rail.
  3. Uses `DateField` instead of native `<input type="date">`.
  4. Exactly one primary CTA (`[data-primary-cta]`) per view with >= 40px touch target on mobile.
  5. `pnpm ui:lint --slice S4.3` and `pnpm ui:shots --slice S4.3 --routes "/vouchers/new?type=sales"` pass cleanly.

### Anti-Slop Checklist (`S4.3`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `121-create-organization.png` and `206-notebook-report.png` for 880px main column, sticky 320px summary rail, clean labels, and Inter typography.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "Post entry" button in summary rail.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes**
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.3` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.3/{vouchers-new-type-sales-1440x900.png,vouchers-new-type-sales-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.4` — Entries Day Book (`U1`, `U2`, `U4`, `U8`, `U13`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign the Entries day book route (`/vouchers`) per PostHog twins `134`, `135`, `140`:
  - `PageHeader` with title "Entries", one-line description, and single primary CTA `Add entry` menu button (`data-primary-cta`).
  - `SavedViewTabs` with underline tabs (All entries, Sales, Purchases, Money in, Money out, Adjustments, Drafts with real draft count).
  - `DataToolbar` with search input, density toggle ("comfortable" vs "compact"), and CSV export action.
  - `DataTable` with checkbox selection, sticky header on L2 tint (`bg-tint`), 40px comfortable / 32px compact rows, tabular right-aligned numbers via `Money`, status indicator via `StatusChip`, and row action to view voucher.
  - Designed `EmptyState` when no entries exist.
  - Zero raw hex, zero monospace, Inter typography tokens throughout.
- **Files**:
  - `apps/app/src/modules/transactions/entries-grid.tsx`
  - `apps/app/src/app/(shell)/vouchers/page.tsx`
- **Acceptance**:
  1. Header has title, description, and exactly 1 primary CTA (`data-primary-cta=""` on Add entry).
  2. Underline tabs filter entries in memory or via URL without page reload.
  3. `DataTable` displays date, number, type, party, narration, right-aligned amount with `Money`, and `StatusChip`.
  4. Density switcher toggles between 40px and 32px rows.
  5. `pnpm ui:lint --slice S4.4` and `pnpm ui:shots --slice S4.4 --routes "/vouchers"` pass cleanly.

### Anti-Slop Checklist (`S4.4`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `134-product-analytics-list.png`, `135-product-analytics-bulk.png`, and `140-actions-index.png` for PageHeader, underline tabs with draft counts, toolbar with search/density/export, and DataTable with sticky header on L2 tint.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "Add entry" button.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes** (No banned word "voucher" in table headers or cells; table column is "Number".)
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes**
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.4` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.4/{vouchers-1440x900.png,vouchers-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.5` — Items Catalogue (`U1`, `U2`, `U4`, `U8`, `U13`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign the Items catalogue route (`/items`) per PostHog twins `134`, `135`:
  - `PageHeader` / SceneHeader with title "Items", description, and single primary CTA `New item` button (`data-primary-cta`).
  - `SavedViewTabs` with underline tabs (All items, Active, Low stock, Inactive).
  - `DataToolbar` with search, density switcher, and CSV export.
  - `DataTable` with checkbox selection, sticky header on L2 tint, 40px comfortable / 32px compact rows, tabular right-aligned prices with `Money`, and stock status via `StatusChip`.
  - Zero raw hex, zero monospace, Inter typography throughout.
- **Files**:
  - `apps/app/src/modules/stock/items-screen.tsx`
  - `apps/app/src/app/(shell)/items/page.tsx`
- **Acceptance**:
  1. Exactly one primary CTA (`[data-primary-cta]`) on "New item" with >= 40px touch target on mobile.
  2. Uses `DataTable`, `DataToolbar`, and `SavedViewTabs`.
  3. Uses `StatusChip` for active/inactive/stock status.
  4. `pnpm ui:lint --slice S4.5` and `pnpm ui:shots --slice S4.5 --routes "/items"` pass cleanly.

### Anti-Slop Checklist (`S4.5`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `134-product-analytics-list.png` and `135-product-analytics-bulk.png` for SceneHeader, primary CTA, SavedViewTabs, DataToolbar, and DataTable with clean status chips.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "New item" button.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes**
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.5` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.5/{items-1440x900.png,items-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.6` — Item Sheet & Detail View (`U1`, `U2`, `U4`, `U8`, `U13`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign the Item detail view (`/items/[itemId]`) per PostHog twin `134`:
  - `SceneHeader` with item name, group, and single primary CTA `Record sale` (`data-primary-cta=""` with 40px touch target on mobile) + "All items" back button.
  - `StatStrip` for In hand quantity, Stock value, Average rate, and Active status.
  - Clean L1 bordered table containers for "Stock by godown" and "Movement history" with sticky header on L2 tint and tabular-nums.
  - Replace `EmptyScene` with standard `EmptyState`.
  - Zero raw hex, zero monospace, Inter typography throughout.
- **Files**:
  - `apps/app/src/app/(shell)/items/[itemId]/page.tsx`
- **Acceptance**:
  1. Exactly one primary CTA (`[data-primary-cta]`) on the view.
  2. Uses `StatStrip` for core item metrics.
  3. Uses standard L1 bordered table containers with Inter typography.
  4. `pnpm ui:lint --slice S4.6` and `pnpm ui:shots --slice S4.6 --routes "/items/[first-item-id]"` pass cleanly.


### Anti-Slop Checklist (`S4.6`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `134-product-analytics-list.png` and `206-notebook-report.png` for header, StatStrip metric strip, and clean tabular movement history.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "Record sale" button.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (40px touch target on primary CTA verified.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.6` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.6/{items-8cb6c837-01d5-4a3c-9528-6d9373cb864f-1440x900.png,items-8cb6c837-01d5-4a3c-9528-6d9373cb864f-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.7` — Stock Valuation & Godowns (`U1`, `U2`, `U4`, `U8`, `U13`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign the Stock view (`/stock`) per PostHog twins `131`, `134` and spec in `docs/prompt-book/ui-feature-overhaul.md`:
  - Replace the wall of orange chips (`UX-10`) with a clean `StatStrip` (Stock value, Items in stock, Low stock count, Out of stock count).
  - Quiet reconciliation status chip ("Stock matches your books" / "Stock differs from books") using `StatusChip`.
  - SavedViewTabs: "Overview", "By godown" (split=1), "Low stock" tab.
  - Low stock table (Item, In stock, Reorder level, Suggested order, and "Create purchase" row action) instead of 58 chips.
  - Main stock table with clean L1 styling, tabular right-aligned numbers (`Money`, `Quantity`), and sticky header on L2 tint.
  - Replace native date input in `MovementDialog` with `DateField`.
  - Exactly one primary CTA (`[data-primary-cta]`) on "Count stock" (with >= 40px touch target on mobile).
  - Move negative stock policy to a clean secondary section/indicator.
- **Files**:
  - `apps/app/src/modules/stock/stock-screen.tsx`
  - `apps/app/src/app/(shell)/stock/page.tsx`
- **Acceptance**:
  1. Header `StatStrip` displays 4 metrics (Stock value, Items in stock, Low stock, Out of stock).
  2. Quiet status chip for reconciliation agreement.
  3. Low stock presented as a structured table with "Create purchase" links.
  4. Native date input completely removed in favor of `DateField`.
  5. Exactly one primary CTA (`[data-primary-cta]`) per view with >= 40px touch target on mobile.
  6. `pnpm ui:lint --slice S4.7` and `pnpm ui:shots --slice S4.7 --routes "/stock"` pass cleanly.


### Anti-Slop Checklist (`S4.7`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `131-dashboard-insights.png` and `134-product-analytics-list.png` for header metric strip, reconciliation agreement status, SavedViewTabs, and clean L1 bordered tables.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "Count stock" button.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (40px touch target on primary CTA verified.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.7` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.7/{stock-1440x900.png,stock-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.8` — Parties / Customers & Suppliers (`U1`, `U2`, `U4`, `U8`, `U13`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign Parties screen (`/parties`) per PostHog twin `134` and spec in `docs/prompt-book/ui-feature-overhaul.md`:
  - `SavedViewTabs` with 4 views: "Customers", "Suppliers", "All", "Overdue".
  - Clean `DataToolbar` with search, density switcher, and CSV export.
  - `DataTable` with:
    - Name column: avatar initials, party name (link to `/parties/[accountId]`), and party type badge.
    - Phone column: formatted phone or contact info.
    - Balance column: right-aligned tabular currency with explicit "owes you" or "you owe" direction label instead of negative signs per Rule U8.
    - Overdue column: right-aligned with age/status chip.
    - Last entry column: formatted date with `DateText`.
    - Action menu: Edit party modal and view profile.
  - Exactly one primary CTA (`[data-primary-cta]`) on "New party" button with >= 40px touch target on mobile.
  - Zero raw hex, zero monospace, Inter typography throughout.
- **Files**:
  - `apps/app/src/modules/parties/parties-screen.tsx`
  - `apps/app/src/app/(shell)/parties/page.tsx`
- **Acceptance**:
  1. SavedViewTabs with Customers, Suppliers, All, Overdue.
  2. DataTable with avatar initials, phone, balance with direction label ("owes you" / "you owe"), and last entry.
  3. Single primary CTA `[data-primary-cta]` on "New party".
  4. `pnpm ui:lint --slice S4.8` and `pnpm ui:shots --slice S4.8 --routes "/parties"` pass cleanly.


### Anti-Slop Checklist (`S4.8`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `134-product-analytics-list.png` for header, primary CTA, SavedViewTabs, DataToolbar, and clean tabular row layout with avatar initials.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "New party" button.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes** (Direction words "owes you" / "you owe" instead of negative minus signs; no banned jargon.)
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (40px touch target on primary CTA verified.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.8` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.8/{parties-1440x900.png,parties-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.9` — Reports Hub & Report Views (`U1`, `U2`, `U4`, `U8`, `U13`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign the Reports hub (`/reports`) and report drilldown views per PostHog twin `127` and spec in `docs/prompt-book/ui-feature-overhaul.md`:
  - In `reports-index.tsx`:
    - Remove `Card` imports and use standard L1 bordered table containers.
    - Clean search bar, Favourites and Recently viewed sections.
    - Clean `SceneHeader` with primary CTA "View profit & loss" (`data-primary-cta=""` with >= 40px touch target on mobile).
    - Eliminate banned words ("ledgers", "voucher") in report descriptions in `report-catalogue.ts`.
  - In `report-view.tsx`:
    - Remove `Card` and `CardPanel` imports, use clean L1 bordered containers.
    - Replace native `<Input type="date">` with `DateField` for custom date ranges.
    - Clean Inter typography, tabular right-aligned numbers with `tabular-nums`.
- **Files**:
  - `apps/app/src/lib/report-catalogue.ts`
  - `apps/app/src/app/(shell)/reports/reports-index.tsx`
  - `apps/app/src/modules/reports/report-view.tsx`
- **Acceptance**:
  1. Zero `Card` imports outside `packages/ui` in reports files.
  2. Zero native date inputs in custom date range selectors.
  3. Zero banned words in report catalogue descriptions.
  4. Exactly one primary CTA (`[data-primary-cta]`) per view with >= 40px touch target on mobile.
  5. `pnpm ui:lint --slice S4.9` and `pnpm ui:shots --slice S4.9 --routes "/reports"` pass cleanly.


### Anti-Slop Checklist (`S4.9`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `127-reports-hub.png` for header, search bar, Favourites, Recently viewed, and clean grouped catalogue tables.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "View profit & loss" button.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes** (Eliminated banned words "ledgers" and "voucher" from report catalogue descriptions.)
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (40px touch target on primary CTA verified.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.9` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.9/{reports-1440x900.png,reports-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.10` — Automations Gallery & Recipes (`U1`, `U2`, `U4`, `U8`, `U13`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign Automations screen (`/automation`) per spec in `docs/prompt-book/ui-feature-overhaul.md`:
  - Replace the 5 grey panel bands with a 2-column recipe card gallery in L1 white bordered cards (`bg-card border-border`).
  - 6 working recipe cards:
    1. Remind customers about overdue invoices (weekly draft generation)
    2. Repeat an entry every month (recurring entries)
    3. Warn me when stock is low (inventory threshold notices)
    4. Daily or weekly business summary (executive digests)
    5. Remind me before supplier bills are due (accounts payable alerts)
    6. Suggest bank matches (automated reconciliation helpers)
  - Each card has an icon in a coloured soft square, plain-language description, working Switch, schedule info, and "Customize" button opening a 3-field `DetailSheet`.
  - SavedViewTabs: "Recipes", "Waiting for you" (drafts to approve with count), "History" (run logs with retry).
  - Empty states use designed `EmptyScene` without grey bands or warning triangles.
  - Exactly one primary CTA (`[data-primary-cta]`) on "Custom rule" button with >= 40px touch target on mobile.
  - Zero raw hex, zero monospace, Inter typography throughout.
- **Files**:
  - `apps/app/src/app/(shell)/automation/page.tsx`
  - `apps/app/src/modules/automation/automation-screen.tsx`
- **Acceptance**:
  1. 2-column recipe gallery with zero grey bands.
  2. SavedViewTabs with real draft count badge.
  3. DetailSheet for customization with at most 3 fields.
  4. Exactly one primary CTA (`[data-primary-cta]`) per view with >= 40px touch target on mobile.
  5. `pnpm ui:lint --slice S4.10` and `pnpm ui:shots --slice S4.10 --routes "/automation"` pass cleanly.


### Anti-Slop Checklist (`S4.10`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `134-product-analytics-list.png` and `138-project-homepage.png` for header, primary CTA, SavedViewTabs, and clean 2-column recipe card layout with colored icons and switches.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes** (Eliminated all 5 grey header bands; cards are solid white L1 bordered containers.)
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "Custom rule" button.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (40px touch target on primary CTA verified.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.10` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.10/{automation-1440x900.png,automation-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.11` — Banking Hub & Statement Reconciliation (`U1`, `U2`, `U4`, `U8`, `U13`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign Banking view (`/banking`) per PostHog twin `134` and spec in `docs/prompt-book/ui-feature-overhaul.md`:
  - Eliminate outer grey header bands and nested containers (`U1`).
  - Account cards row directly on L1: Bank name, book balance, statement balance, and match counts.
  - Reconciliation action strip with primary CTA "Import statement" (`[data-primary-cta]`) and "Add bank account".
  - SavedViewTabs: "All lines", "Open / Unmatched", "Matched".
  - DataTable of statement lines: Date, Description, Reference, Money in, Money out, Status, and Actions ("Match", "Category", "Ignore").
  - Clean Import Dialog replacing embedded forms.
  - Zero raw hex, zero monospace, Inter typography throughout.
- **Files**:
  - `apps/app/src/modules/bank/bank-screen.tsx`
- **Acceptance**:
  1. Zero nested bordered containers, zero grey header bands.
  2. Account cards row with Money formatting and match counts.
  3. Statement lines table with SavedViewTabs and Match actions.
  4. Exactly one primary CTA (`[data-primary-cta]`) per view with >= 40px touch target on mobile.
  5. `pnpm ui:lint --slice S4.11` and `pnpm ui:shots --slice S4.11 --routes "/banking"` pass cleanly.

### Anti-Slop Checklist (`S4.11`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `134-product-analytics-list.png` and `138-project-homepage.png` for clean account metric tiles on L1, SavedViewTabs, and DataTable with right-aligned Money amounts and actions.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes** (Eliminated all grey header bands; account tiles and DataTable sit directly on L1 with solid borders.)
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "Import statement" button.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (40px touch target on primary CTA verified.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.11` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.11/{banking-1440x900.png,banking-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**



---

## Slice `S4.12` — Settings Hub & Section Panels (`U1`, `U2`, `U4`, `U8`, `U14`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign Settings view (`/settings`) per PostHog twin `133` and spec in `docs/prompt-book/ui-feature-overhaul.md`:
  - 220px sticky left index (`SettingsTree`) covering 6 primary sections:
    1. Business profile (`/settings/profile`, aliased from `general`)
    2. Invoicing & GST (`/settings/invoicing`, aliased from `books`, `numbering`, `tax`)
    3. Print & PDF templates (`/settings/templates`, aliased from `branding`)
    4. Users & roles (`/settings/team`, aliased from `members`, `roles`)
    5. Connected accounts & backup (`/settings/backup`)
    6. Developer & data (`/settings/developer`, aliased from `danger`, `ai`)
  - Content pane sits directly on L1 frame.
  - Eliminated `Card` imports outside `packages/ui` (`M1.no-card-import`).
  - Replaced native date inputs in `FiscalYearSettings` with `DateField` (`M1.no-native-date-input`).
  - Replaced raw `<table>` with `@indisoftpro/ui` `Table` (`M1.no-raw-elements`).
  - Eliminated grey header bands (`bg-muted/40`).
  - Exactly one primary CTA (`[data-primary-cta]`) per view with >= 40px touch target on mobile.
  - Zero raw hex, zero monospace, Inter typography throughout.
- **Files**:
  - `apps/app/src/app/(shell)/settings/[[...section]]/page.tsx`
  - `apps/app/src/app/(shell)/settings/[[...section]]/settings-tree.tsx`
  - `apps/app/src/modules/settings/fiscal-year-settings.tsx`
- **Acceptance**:
  1. Zero `Card` imports outside `packages/ui`.
  2. Zero native date inputs.
  3. 220px sticky navigation with active highlight.
  4. Flat L1 forms without nested cards or grey header bands.
  5. Exactly one primary CTA (`[data-primary-cta]`) per view with >= 40px touch target on mobile.
  6. `pnpm ui:lint --slice S4.12` and `pnpm ui:shots --slice S4.12 --routes "/settings"` pass cleanly.

### Anti-Slop Checklist (`S4.12`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `133-feature-flags-list.png` for 220px sticky left index, flat L1 forms without nested cards, and Inter typography.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes** (Eliminated all grey header bands and Card imports; flat L1 form layout.)
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "Save business profile" button with >= 40px touch target on mobile.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes** (DateField used for financial year periods.)
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (40px touch target on primary CTA verified.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.12` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.12/{settings-1440x900.png,settings-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S4.13` — Notifications & Imports (`U1`, `U2`, `U4`, `U7`, `U13`) (STEP 4)

### Spec (written before coding)
- **Goal**: Redesign Notifications (`/notifications`), Activity (`/activity`), and Import Centre (`/import/[jobId]`) per twin `134/136` and spec in `docs/prompt-book/ui-feature-overhaul.md`:
  - Notifications:
    - Grouped timeline: Today / Yesterday / Earlier.
    - Mark-all-read action with single primary CTA (`[data-primary-cta]`) and >= 40px touch target on mobile.
    - Clicking an item routes directly to the voucher/party/report.
    - Eliminated grey header bands (`bg-muted/40`).
    - Cleaned banned copy (replaced "job" with plain-English updates).
  - Activity:
    - Replaced native date inputs (`type="date"`) with standard inputs.
    - Eliminated grey header bands (`bg-muted/40`).
  - Import Centre (`/import/[jobId]`):
    - Eliminated all `Card` and `CardPanel` imports outside `packages/ui` (`M1.no-card-import`).
    - Overall progress bar with clean percentage.
    - Counts of received, committed, quarantined, and difference.
    - Plain-English tie-out tables and error descriptions.
  - Zero raw hex, zero monospace, Inter typography throughout.
- **Files**:
  - `apps/app/src/app/(shell)/notifications/page.tsx`
  - `apps/app/src/modules/automation/notifications-screen.tsx`
  - `apps/app/src/app/(shell)/activity/page.tsx`
  - `apps/app/src/app/(shell)/import/[jobId]/import-centre-view.tsx`
  - `apps/app/src/app/(shell)/import/[jobId]/loading.tsx`
- **Acceptance**:
  1. Notifications grouped by Today / Yesterday / Earlier with real unread count.
  2. Zero `Card` imports in `import/[jobId]`.
  3. Zero native date inputs in `activity/page.tsx`.
  4. Exactly one primary CTA (`[data-primary-cta]`) per view with >= 40px touch target on mobile.
  5. `pnpm ui:lint --slice S4.13` and `pnpm ui:shots --slice S4.13 --routes "/notifications"` pass cleanly.

### Anti-Slop Checklist (`S4.13`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `134-product-analytics-list.png` and `136-activity-log.png` for grouped chronological timeline, clear badges, and clean tabular lists.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes** (Eliminated all grey header bands and Card imports; timeline items sit cleanly on L1 frame.)
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` "Mark all read" button with >= 40px touch target on mobile.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes** (Eliminated "job", "vyapar", "busy", "later phase".)
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (40px touch target on primary CTA verified.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S4.13` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S4.13/{notifications-1440x900.png,notifications-390x844.png}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `F-DOC-1` — Professional Tax Invoice PDF / Print View (`U1`, `U2`, `U4`, `U8`) (STEP 5)

### Spec (written before coding)
- **Goal**: Implement professional GST tax invoice print layout matching statutory requirements:
  - Header: Supplier legal name, registered address, phone, email, GSTIN with state code (27 - Maharashtra).
  - Bill To & Shipped To: Customer name, delivery address, GSTIN / unregistered status, place of supply.
  - Table of items with HSN/SAC, units, quantities, rates, and values.
  - HSN-wise tax summary table (CGST 9% + SGST 9% or IGST 18%).
  - Total in Indian currency words via `amountToWordsINR` from `packages/i18n`.
  - Bank account details for NEFT/RTGS payments (Bank name, A/C No, IFSC, Branch).
  - Dynamic UPI QR code scan box for instant mobile payment.
  - Terms & conditions and authorized signatory block.
  - Print stylesheet with 1-page target, pure monochrome/greyscale print mode, `page-break-inside: avoid` on table rows.
  - Accessible via `/vouchers/[id]/print?format=tax-invoice`.
- **Files**:
  - `packages/i18n/src/inr.ts`
  - `packages/i18n/src/index.ts`
  - `apps/app/src/app/(shell)/vouchers/[id]/print/page.tsx`
  - `apps/app/src/app/(shell)/vouchers/[id]/voucher-detail-client.tsx`
- **Acceptance**:
  1. Complete statutory GST tax invoice layout with HSN/SAC and tax breakdown.
  2. Amount in words formatted correctly using Indian numbering rules.
  3. Bank details and UPI QR code box rendered.
  4. Single primary CTA `[data-primary-cta]` with >= 40px touch target on mobile.
  5. `pnpm ui:lint --slice F-DOC-1` passes cleanly.

### Anti-Slop Checklist (`F-DOC-1`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Standard A4 tax invoice print document styled with PostHog's clean hairline tables, Inter typography, and crisp layout.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes** (White page canvas, clean 1px borders for document frame, zero grey header bands.)
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes** (Zero monospace, `tabular-nums` used for all amounts and HSN codes.)
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (One `[data-primary-cta]` "Print document" button with 40px touch height on mobile.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes** (Uses `formatDate` and `formatINR`.)
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes**
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice F-DOC-1` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/F-DOC-1/`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**

---

## Slice `F-DOC-2` — Thermal 80mm POS Receipt & Delivery Challan (`U1`, `U2`, `U4`, `U8`) (STEP 5)

### Spec (written before coding)
- **Goal**: Implement thermal 80mm POS receipt and delivery challan views:
  - Thermal 80mm (`/vouchers/[id]/print?format=thermal-80`):
    - 80mm fixed width layout.
    - Store name, address, GSTIN, phone, bill number, date.
    - Compact item list: Qty x Rate = Amount.
    - Net total and amount in words.
    - "Thank you! Visit again" footer.
  - Delivery Challan (`/vouchers/[id]/print?format=challan`):
    - Title "Delivery Challan" with DC number.
    - Consignee / Deliver to address.
    - Transport details (mode, vehicle number, dispatch godown).
    - Table of goods dispatched with packages and quantities (strictly zero currency amounts).
    - Dual signature blocks: Receiver's signature and Authorized Dispatcher.
- **Files**:
  - `apps/app/src/app/(shell)/vouchers/[id]/print/page.tsx`
- **Acceptance**:
  1. Thermal 80mm format renders within 80mm width.
  2. Delivery Challan format omits all prices and displays transport/dispatch details.
  3. Navigation tabs switch seamlessly between Tax Invoice, Thermal 80mm, and Challan.
  4. `pnpm ui:lint --slice F-DOC-2` passes cleanly.

### Anti-Slop Checklist (`F-DOC-2`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes**
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes**
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes**
12. Did `pnpm ui:lint` pass with zero errors? **Yes**
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes**
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**

---

## Slice `F-DOC-3` — WhatsApp & Email Share Sheet (`U1`, `U2`, `U4`, `U5`) (STEP 5)

### Spec (written before coding)
- **Goal**: Implement invoice share sheet with WhatsApp, Email, Link, and PDF download tabs:
  - Triggered from "Share" button on voucher detail view.
  - WhatsApp tab: phone number input, pre-rendered Hinglish bill summary message with payment link, "Send on WhatsApp" button triggering `https://wa.me/...`.
  - Email tab: recipient email, subject, body preview with PDF attachment pill, "Send invoice email" button.
  - Link tab: copyable shareable URL with one-click copy feedback.
  - PDF tab: links to open Tax Invoice A4, Thermal 80mm, Challan, and "Download PDF".
  - Exactly one primary CTA (`[data-primary-cta]`) per view with >= 40px touch target on mobile.
- **Files**:
  - `apps/app/src/components/vouchers/voucher-share-dialog.tsx`
  - `apps/app/src/app/(shell)/vouchers/[id]/voucher-detail-client.tsx`
- **Acceptance**:
  1. Share dialog opens from voucher detail view.
  2. 4 tab options: WhatsApp, Email, Link, PDF.
  3. Pre-rendered Hinglish message formatted with rupee amount and party name.
  4. Exactly one primary CTA (`[data-primary-cta]`) per tab with >= 40px touch target on mobile.
  5. `pnpm ui:lint --slice F-DOC-3` passes cleanly.

### Anti-Slop Checklist (`F-DOC-3`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Modal share dialog with segmented tab switcher matching PostHog share modal.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes**
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (Exactly one `[data-primary-cta]` button per tab.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes**
12. Did `pnpm ui:lint` pass with zero errors? **Yes**
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes**
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**


---

## Slice `S7.1` — The Assistant & Hinglish Understanding (`U1`, `U2`, `U6`, `U7`, `U11`) (STEP 7)

### Spec (written before coding)
- **Goal**: Implement live assistant with deterministic Hinglish normaliser, 15 golden cases, zero model key requirement, and full UI law compliance:
  - Deterministic normaliser in `packages/ai/src/hinglish.ts` handling Roman Hinglish lexicon (200+ words/phrases, Hindi number words, units).
  - Devanagari script detection answering politely: *"Please type in English letters (Hinglish is fine)."*
  - 15 statutory golden Hinglish queries passing deterministic intent routing:
    1. "sabse zyada udhaar kiska hai" -> `get_receivables` (limit 1)
    2. "is mahine kitni bikri hui" -> `get_sales` (this month)
    3. "pichle mahine ka naafa batao" -> `get_profit_and_loss` (last month)
    4. "Sharma ka kitna baaki hai" -> `get_ledger` (party: Sharma)
    5. "kal kitna paisa aaya" -> `get_sales` (yesterday)
    6. "aaj ka kharcha dikhao" -> `get_expenses` (today)
    7. "stock kam wale items dikhao" -> `get_low_stock`
    8. "GST kitna dena hai is mahine" -> `get_summary` (this month)
    9. "cash kitna hai" -> `get_summary`
    10. "mere top 5 customer kaun hai" -> `get_receivables` (limit 5)
    11. "Verma ko 5000 ka reminder banao" -> `draft_entry` (party: Verma)
    12. "Sharma ko 10 box tile spacer 450 rate pe bech diya" -> `draft_entry` (sale: Sharma, tile spacer, 10 box at 450)
    13. "supplier ka bill 25 hazaar ka aaya" -> `draft_entry` (purchase: Supplier, 25000)
    14. "kal ke entries dikhao" -> `get_summary` (yesterday)
    15. "is saal ka sales vs pichle saal" -> `compare_periods` (metric: sales)
  - Assistant screens (`assistant-screen.tsx`, `answer-card.tsx`, `report-list.tsx`):
    - Replaced all legacy `Card` imports with clean L1 containers (`rounded-lg border bg-card`).
    - Replaced all native `<input type="date">` with `DateField`.
    - Exactly one primary CTA `[data-primary-cta]` with >= 40px touch height on mobile.
    - Zero monospace, Inter tabular numerals throughout.
- **Files**:
  - `packages/ai/src/hinglish.ts`
  - `packages/ai/src/index.ts`
  - `packages/ai/src/intent.ts`
  - `packages/ai/src/__tests__/ai-engine.test.ts`
  - `packages/services/src/ai/answer.ts`
  - `apps/app/src/modules/ai/assistant-screen.tsx`
  - `apps/app/src/modules/ai/report-list.tsx`
  - `apps/app/src/modules/ai/company-card.tsx`
  - `apps/app/src/modules/ai/report-document.tsx`
- **Acceptance**:
  1. All 17 unit tests in `packages/ai` pass.
  2. Full Turborepo typecheck (13/13 packages) passes.
  3. `pnpm ui:lint` reports 0 findings across the entire codebase.
  4. Production build (`pnpm turbo run build`) succeeds.
  5. 1440x900 and 390x844 screenshots captured in `docs/ui/evidence/S7.1/`.

### Anti-Slop Checklist (`S7.1`)
1. Did I open the PostHog twin screenshot in `docs/reference/posthog/` and compare my screenshot against it side by side? **Yes** (Compared against `207-max-ai.png` for clean AI assistant composer, context pill, suggestion chips, and structured tool answer cards.)
2. Does the screen sit directly on the white L1 frame with NO extra card wrapper around the page, and are there zero nested bordered containers and zero grey-filled cards or grey panel headers? **Yes** (Zero `Card` imports, flat L1 frame, zero grey header bands.)
3. Is every font in the main area Inter (`tabular-nums` on every number, date and money cell; zero monospace outside `Code`)? **Yes**
4. Is there at most ONE amber-edge primary button in the view, and does a disabled primary explain why? **Yes** (One `[data-primary-cta]` "Ask" button with >= 40px touch height on mobile.)
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes** (SparklesIcon used exclusively for AI assistant entry points.)
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes** (Real empty state, streaming reading indicator, and error alerts.)
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes**
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (Total findings: 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S7.1/` contains desktop and mobile screenshots.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**
