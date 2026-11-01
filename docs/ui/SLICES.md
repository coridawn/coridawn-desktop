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

### Spec (written before coding)
- **Goal**: Establish isolated worktree QA database & ports for `D:\wt-ui` (`ui-feature-overhaul` branch, checkout ID `e8f47b67a636`, Postgres port `54341`, database `hisab_qa`, app port `3400`, accounts port `3401`), run `pnpm qa:up` + migrations + `pnpm qa:doctor`, implement `pnpm ui:build`, `pnpm ui:shots`, `pnpm ui:lint` (`M1`–`M3`) and `pnpm ui:diff` (`M4`), generate `docs/ui/BASELINE.md` and `docs/ui/before/` screenshots, and verify ReUI Base UI components (`data-grid`, `filters`, `tree`, `kanban`, `stepper`, `timeline`, `date-selector`, `number-field`, `file-upload`, `autocomplete`) with all icons routed through `@indisoftpro/ui/icons`.
- **Files**: `docker-compose.qa.yml`, `scripts/qa-target.mjs`, `scripts/qa.mjs`, `packages/db/src/index.ts`, `packages/db/drizzle.config.ts`, `packages/auth/src/testing/session.ts`, `apps/app/e2e/support/qa-session.ts`, `package.json`, `scripts/ui-build.mjs`, `scripts/ui-harness.ts`, `scripts/ui-lint.ts`, `scripts/ui-shots.ts`, `scripts/ui-diff.mjs`, `packages/ui/components.json`, `packages/ui/src/components/ui/{data-grid,filters,tree,kanban,stepper,timeline,date-selector,file-upload}.tsx`, `docs/ui/{TWINS.md,COPY.md,BASELINE.md,RESUME-UI.md,SLICES.md,REPORT.md,REQUESTS-TO-QA.md}`.
- **Anti-Slop Checklist (`S0`)**: 14/14 **Yes** (recorded in `2fab9e0`).

---

## Slice `S1.1` — Tokens, 3-Layer System & Zero Monospace (STEP 1) — COMPLETED

### Spec (written before coding)
- **Goal**: Enforce `U1` (exactly three layers: L0 `--background` `#f3f4f0`, L1 `--surface` `#ffffff`, L2 `--muted` / `--tint` `color-mix(in srgb, #e5e7df 55%, transparent)`, bordered containers `--card` `#ffffff` with `1px solid var(--border)` `#e5e7df`), remove grey-filled card token (`--card: var(--color-gray-100)` -> `var(--color-white)`), add `Code` component (`[data-code]`) in `packages/ui/src/components/ui/code.tsx`, replace `font-mono` across product/UI files with `tabular-nums`, remove `JetBrains_Mono` from root layouts, remove `border-dashed` across app/UI files, and document the 3-layer system in `docs/ui/LAYERS.md`.
- **Files**:
  - `docs/ui/LAYERS.md`
  - `packages/ui/src/styles/globals.css`
  - `packages/ui/src/tokens/index.ts`
  - `packages/ui/src/components/ui/{code,code-block,card,number-field,chart,money,quantity,percent-text,date-text,amount-in-words,item-chip,party-chip}.tsx`
  - `apps/app/src/app/layout.tsx`, `apps/accounts/src/app/layout.tsx`
  - `apps/app/src/components/shell/app-frame.tsx`
  - `apps/app/src/app/dev/ui/gallery.tsx`
- **Acceptance**:
  1. `docs/ui/LAYERS.md` documents L0 (`--background`), L1 (`--surface`), Bordered Containers (`--card` / `--container`), and L2 (`--muted` / `--tint`).
  2. `packages/ui/src/styles/globals.css` sets `--background: #f3f4f0`, `--surface: #ffffff`, `--card: #ffffff`, `--container: #ffffff`, `--tint: color-mix(in srgb, #e5e7df 55%, transparent)`, `--border: #e5e7df`, `--radius: 0.375rem` (6px) and `--radius-frame: 0.5rem` (8px), and `kbd` uses `var(--font-sans)`.
  3. `packages/ui/src/components/ui/code.tsx` exports `<Code>` with `data-code` attribute.
  4. Zero `M1.no-border-dashed`, zero `M1.no-raw-hex`, and zero `M1.no-font-mono` across product/UI components.
  5. `/dev/ui` renders on the white L1 frame with crisp white cards and passes `pnpm ui:lint --slice S1.1` and `pnpm ui:shots --slice S1.1`.

### Anti-Slop Checklist (`S1.1`)
1. Did I open the PostHog twin screenshot from `docs/ui/TWINS.md` before coding, and can I name the file? **Yes** (`Screenshot (124).png` and `Screenshot (122).png` — verified L0 `#f3f4f0` gutter, L1 `#ffffff` inset frame, white cards with `1px` `#e5e7df` border, no grey card fills.)
2. Does my `1440x900` screenshot sit on the white L1 frame with no grey-filled cards, no grey header bands, no nested bordered containers and no dashed borders? **Yes** (Verified in `docs/ui/evidence/S1.1/dev-ui-1440x900.png` — KPI tiles and cards are now crisp white on the white L1 frame.)
3. Is every number, amount, quantity, percentage and date in Inter with `tabular-nums`, and is there zero monospace outside `Code`? **Yes**
4. Is there at most one primary (amber-edge) button in the view? **Yes**
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes**
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes**
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes**
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes** (Verified in `docs/ui/evidence/S1.1/dev-ui-390x844.png`.)
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --slice S1.1` exited 0.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (`docs/ui/evidence/S1.1/{dev-ui-1440x900.png,dev-ui-390x844.png,ui-lint.txt}`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**

---

## Slice `S1.2` — Type Scale & Numeral Components (`U2`, `U8`) (STEP 1)

### Spec (written before coding)
- **Goal**: Implement `U2` and `U8` type scale utilities and numeral/date display components:
  1. Add utility classes in `packages/ui/src/styles/globals.css`:
     - `.text-title` (`20px`/`28px`, `font-semibold`, `tracking-[-0.015em]`)
     - `.text-section` (`16px`/`24px`, `font-semibold`, `tracking-[-0.01em]`)
     - `.text-body` (`14px`/`20px`, `font-normal`)
     - `.text-table` (`13px`/`20px`, `font-normal`)
     - `.text-meta` (`12px`/`16px`, `text-muted-foreground`)
     - `.text-kpi` (`28px`/`32px`, `font-semibold`, `tabular-nums`, `tracking-[-0.02em]`)
     - `.text-th` (`11px`/`16px`, `font-semibold`, `uppercase`, `tracking-[0.04em]`, `text-muted-foreground`)
  2. Update `<Money>` (`packages/ui/src/components/ui/money.tsx`), `<Quantity>` / `<Qty>` (`packages/ui/src/components/ui/quantity.tsx`), `<PercentText>` / `<Percent>` (`packages/ui/src/components/ui/percent-text.tsx`), and `<DateText>` (`packages/ui/src/components/ui/date-text.tsx`):
     - Always emit `data-money=""`, `data-qty=""`, `data-percent=""`, `data-date=""` for `M2` DOM checks.
     - Always apply `tabular-nums` (and right-alignment in table cells).
     - Remove `showDrCr` from default `<Money>` usage (`U7` bans Dr/Cr in Simple mode); negative money shows `-₹1,234.00` with `text-destructive` only when `negativeIntent="loss" | "owed"` (default `true` for profit/balance, `false` when `allowNegative={false}` for opening stock value per `DATA-01` / `U8`).
     - `<Quantity>` formats unit labels with full name + short code when known (e.g. `Nos` -> `Numbers (Nos)`, `PCS` -> `Pieces (pcs)`, `KG` -> `Kilograms (kg)`, `BOX` -> `Boxes (box)`, `LTR` -> `Litres (ltr)`, `MTR` -> `Metres (mtr)` per `U7`), and exports alias `Qty`.
     - `<DateText>` defaults to `dd/mm/yyyy` (`formatDate` from `@indisoftpro/i18n`) so `[data-date]` always matches `^\d{2}/\d{2}/\d{4}$`.
     - Remove raw `<input>` / `<select>` from `money.tsx`, `quantity.tsx`, `percent-text.tsx` (use `Input` primitive).
  3. Showcase `.text-title`, `.text-section`, `.text-body`, `.text-table`, `.text-meta`, `.text-kpi`, `.text-th`, `<Money>`, `<Qty>`, `<Percent>`, and `<DateText>` on `/dev/ui`.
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
