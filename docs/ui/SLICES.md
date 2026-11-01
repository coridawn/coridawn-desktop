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

