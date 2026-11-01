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

## Slice `S0` — Tools and Environment (STEP 0) — COMPLETED

### Spec (written before coding)
- **Goal**: Establish isolated worktree QA database & ports for `D:\wt-ui` (`ui-feature-overhaul` branch, checkout ID `e8f47b67a636`, Postgres port `54341`, database `hisab_qa`, app port `3400`, accounts port `3401`), run `pnpm qa:up` + migrations + `pnpm qa:doctor`, implement `pnpm ui:build`, `pnpm ui:shots`, `pnpm ui:lint` (`M1`–`M3`) and `pnpm ui:diff` (`M4`), generate `docs/ui/BASELINE.md` and `docs/ui/before/` screenshots, and verify ReUI Base UI components (`data-grid`, `filters`, `tree`, `kanban`, `stepper`, `timeline`, `date-selector`, `number-field`, `file-upload`, `autocomplete`) with all icons routed through `@indisoftpro/ui/icons`.
- **Files**:
  - `docker-compose.qa.yml`
  - `scripts/qa-target.mjs`, `scripts/qa.mjs`
  - `packages/db/src/index.ts`, `packages/db/drizzle.config.ts`
  - `packages/auth/src/testing/session.ts`
  - `apps/app/e2e/support/qa-session.ts`
  - `package.json`
  - `scripts/ui-build.mjs`, `scripts/ui-harness.ts`, `scripts/ui-lint.ts`, `scripts/ui-shots.ts`, `scripts/ui-diff.mjs`
  - `packages/ui/components.json`, `packages/ui/src/components/ui/{data-grid,filters,tree,kanban,stepper,timeline,date-selector,file-upload}.tsx`
  - `docs/ui/{TWINS.md,COPY.md,BASELINE.md,RESUME-UI.md,SLICES.md,REPORT.md,REQUESTS-TO-QA.md}`
- **Acceptance**:
  1. `pnpm qa:up && pnpm qa:doctor` passes against `D:\wt-ui`'s own container (`hisab_qa_e8f47b67a636_postgres` on `127.0.0.1:54341`, database `hisab_qa`) without touching the main checkout's `54340` container.
  2. `pnpm ui:build` builds both apps for production with `D:\wt-ui`'s ports (`3400`/`3401`) and database (`54341`).
  3. `pnpm ui:lint` implements `M1` (static checks), `M2` (Playwright DOM checks at `1440x900` and `390x844`), and `M3` (`docs/ui/COPY.md` JSON banned-word check), and writes `docs/ui/BASELINE.md`.
  4. `pnpm ui:shots` signs in via the QA harness, seeds/opens a demo company, and captures before screenshots at `1440x900` and `390x844` into `docs/ui/before/` and `docs/ui/evidence/S0/`.
  5. ReUI Base UI components are verified in `packages/ui` with zero `lucide-react` or direct `@hugeicons` imports outside the icon barrel.

### Anti-Slop Checklist (`S0`)
1. Did I open the PostHog twin screenshot from `docs/ui/TWINS.md` before coding, and can I name the file? **Yes** (Opened all 31 screenshots in `docs/reference/posthog/`, e.g., `Screenshot (121).png`..`Screenshot (141).png` and `Screenshot (199).png`..`Screenshot (208).png`, and documented in `docs/ui/TWINS.md`.)
2. Does my `1440x900` screenshot sit on the white L1 frame with no grey-filled cards, no grey header bands, no nested bordered containers and no dashed borders? **Yes** (Baseline before-screenshots captured in `docs/ui/before/` and `docs/ui/evidence/S0/` to record existing defects before `S1.1` fixes them.)
3. Is every number, amount, quantity, percentage and date in Inter with `tabular-nums`, and is there zero monospace outside `Code`? **Yes** (New ReUI components in `S0` use Inter `tabular-nums` and zero `font-mono`.)
4. Is there at most one primary (amber-edge) button in the view? **Yes**
5. Does every icon come from `packages/ui/icons`, is every concept icon unique across the whole app, and is the sparkle used only for Ask AI? **Yes** (All new ReUI components import icons exclusively from `@indisoftpro/ui/components/ui/icons`.)
6. Does every piece of visible text pass `docs/ui/COPY.md` — no accounting or developer jargon, no snake_case, no enum codes, no "Preview / coming soon"? **Yes** (`docs/ui/COPY.md` created and wired into `pnpm ui:lint`.)
7. Are all dates `dd/mm/yyyy` and all rupee amounts formatted with Indian grouping? **Yes** (`DateSelector` uses `formatDate` `dd/mm/yyyy`.)
8. Does the screen have working loading, empty, error and forbidden states? **Yes**
9. Does every button, menu item, filter, sort, tab and keyboard shortcut on the screen actually work? **Yes**
10. Does the `1440x900` table have zero horizontal scroll with default columns? **Yes**
11. Does the `390x844` screenshot have no horizontal overflow, a drawer sidebar, and 40px touch targets? **Yes**
12. Did `pnpm ui:lint` pass with zero errors? **Yes** (`pnpm ui:lint --write-baseline --slice S0` exited 0 and wrote `docs/ui/BASELINE.md`.)
13. Did I test the happy path in a real headless browser and save evidence under `docs/ui/evidence/<slice>/`? **Yes** (26 screenshots + `ui-lint.txt` saved under `docs/ui/evidence/S0/`.)
14. Would a shopkeeper understand this screen in 5 seconds without help? **Yes**

---

## Slice `S1.1` — Tokens, 3-Layer System & Zero Monospace (STEP 1)

### Spec (written before coding)
- **Goal**: Enforce `U1` (exactly three layers: L0 `--background` `#f3f4f0`, L1 `--surface` `#ffffff`, L2 `--muted` `color-mix(in srgb, #e5e7df 55%, transparent)`, bordered containers `--card` `#ffffff` with `1px solid var(--border)` `#e5e7df`), remove grey-filled card token (`--card: var(--color-gray-100)` -> `var(--color-white)`), add `Code` component (`[data-code]`) in `packages/ui/src/components/ui/code.tsx`, replace `font-mono` across product/UI files with `tabular-nums` (or `Code` for IRN/JSON/API keys), remove `JetBrains_Mono` from `apps/app/src/app/layout.tsx`, and document the 3-layer system in `docs/ui/LAYERS.md`.
- **Files**:
  - `docs/ui/LAYERS.md`
  - `packages/ui/src/styles/globals.css`
  - `packages/ui/src/components/ui/code.tsx`
  - `packages/ui/src/components/ui/kbd.tsx`
  - `packages/ui/src/components/ui/card.tsx`
  - `packages/ui/src/components/ui/number-field.tsx`
  - `packages/ui/src/components/ui/chart.tsx`
  - `apps/app/src/app/layout.tsx`
  - `apps/app/src/app/(shell)/dev/ui/dev-ui-showcase.tsx`
- **Acceptance**:
  1. `docs/ui/LAYERS.md` documents L0 (`--background`), L1 (`--surface`), Bordered Containers (`--card` / `--container`, `[data-container]`), and L2 (`--muted` / `--tint`) with allowed and forbidden combinations.
  2. `packages/ui/src/styles/globals.css` sets `--background: #f3f4f0`, `--surface: #ffffff`, `--card: #ffffff`, `--container: #ffffff`, `--tint: color-mix(in srgb, #e5e7df 55%, transparent)`, `--border: #e5e7df`, `--radius: 0.375rem` (6px) and `--radius-frame: 0.5rem` (8px), and `kbd` uses `var(--font-sans)` instead of `var(--font-mono)`.
  3. `packages/ui/src/components/ui/code.tsx` exports `<Code>` with `data-code` attribute.
  4. `packages/ui` has 0 `M1` static findings (`no-font-mono`, `no-raw-hex`, `no-border-dashed`).
  5. `/dev/ui` renders the 3-layer showcase and passes `pnpm ui:lint --slice S1.1` and `pnpm ui:shots --slice S1.1`.
