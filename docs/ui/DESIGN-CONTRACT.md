# Indisoftpro V3 Design Contract & Single Law

> [!IMPORTANT]
> **Single Design Law**: This document describes the design system shipped in Final Overhaul V3 (September 2026 Shopify Admin redesign target). This is the **single design law** that will be preserved during the merge between `final-overhaul` and `qa-hardening`. All legacy PostHog/amber/chunky button patterns are superseded by this contract.

---

## 1. Visual Hierarchy & Surface Architecture (3 Layers)

Indisoftpro strictly adheres to a three-layer visual model:

| Layer               | Token / Name                               | Purpose & Values                                                                                                 | Allowed Elements                                                                                                                                                                                       |
| ------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **L0 Canvas**       | `--nav-bg`, `--background` (`#0d1117`)     | The deep dark navigation shell and the 6px canvas gutter (`--frame-gutter: 6px`) that surrounds the application. | Sidebar, company switcher, search trigger pill, shell background.                                                                                                                                      |
| **L1 Main Frame**   | `--surface`, `--card` (`#ffffff`)          | The inset white content frame (`--radius-frame: 16px`). Everything the shopkeeper works on sits directly on L1.  | Tables, data grids, form cards, charts, stat strips, popovers, dialogs. Containers have 1px `--border` hairline and `--p-shadow-container`. Never nested inside another bordered container.            |
| **L2 Subdued Tint** | `--surface-subdued`, `--muted` (`#f6f6f7`) | Neutral low-contrast background tint for control tracks and structure.                                           | Table header rows (`<TableHeader className="bg-surface-subdued">`), hover/selected rows, segmented control tracks, input add-ons, code chips. **Never used as a panel header band or grey card fill.** |

---

## 2. Button Hierarchy & Capsule Policy

| Style                   | Classes / Implementation                                                                                                                                    | Rules                                                                                                   |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| **Primary CTA**         | `primaryCta` / `data-primary-cta=""` (`rounded-full bg-primary text-primary-foreground px-4 h-8 sm:h-9 hover:bg-primary/90 font-medium text-xs sm:text-sm`) | Black capsule button. Exactly **one** primary CTA per screen/view (enforced by `M2.primary-cta-count`). |
| **Secondary / Outline** | `variant="outline"` (`rounded-lg border border-border bg-card text-foreground hover:bg-surface-hover h-8 px-3 text-xs`)                                     | Hairline border, white background, subtle surface hover.                                                |
| **Ghost / Subtle**      | `variant="ghost"` (`rounded-lg text-muted-foreground hover:text-foreground hover:bg-surface-hover h-8 px-2 text-xs`)                                        | For icon buttons, secondary dismissals, row actions.                                                    |
| **Destructive**         | `variant="destructive"` (`rounded-lg border border-destructive/20 bg-destructive/10 text-destructive hover:bg-destructive/20 h-8 px-3 text-xs`)             | Soft red tint with crisp text. Destructive actions require explicit confirmation dialogs.               |

> [!CAUTION]
> **Chunky Buttons Forbidden**: Legacy 3D beveled buttons (`border-b-3`, `button-edge`, `button-border`, `variant="chunky"`) are strictly banned by `M1.no-chunky-button-border` and `M1.no-legacy-tokens`.

---

## 3. Shadow Policy

Shadows provide functional elevation and are restricted to Polaris tokens:

- `--p-shadow-container` — Elevated containers, cards, and frames; preserves the token's mobile and high-contrast fallbacks.
- `--p-shadow-popover` — Dropdown menus, selects, and combobox popups, with a high-contrast border fallback.
- `--p-shadow-dialog` — Dialogs and full sheets, with a high-contrast border fallback.
- `--p-shadow-button`, `--p-shadow-button-primary`, and `--p-shadow-button-primary-critical` — Button elevations by variant.
- `--p-shadow-input-focus` and `--p-shadow-item-focus` — Focus and selected-item states, with mobile and high-contrast fallbacks where defined.
- `--p-shadow-100` and `--p-shadow-200` — Generic elevation levels for surfaces without a more specific semantic role.
- Arbitrary box shadows or heavy fuzzy drop shadows outside these tokens are forbidden.

---

## 4. Status Badge Colors

- Use semantic theme utilities from `globals.css` for interface surfaces, text, borders, focus, and status meaning (`bg-muted`, `text-muted-foreground`, `border-border`, `ring-focus`, `text-destructive`, etc.).
- Do not choose raw Tailwind palette utilities for semantic UI colors. Reserve raw palette colors for categorical identity, such as chart series or user-selected colors, and pair them with a dark-mode variant.
- Voucher-entry components under `apps/app/src/modules/transactions/components/entry-flow/` and `apps/app/src/components/vouchers/` are checked by `indisoftpro/no-raw-design-tokens`; raw palette utilities are rejected there so paper, status, focus, and error colors must use the corresponding semantic tokens.
- Solid status badges use `*-solid` badge color utilities, with text tokens designed for those fills.
- Light status badges use `--p-color-badge-bg-fill-*` and `--p-color-badge-text-*`; their text uses high-contrast fallbacks for info and critical states.
- Outlined status badges use the matching `--p-color-border-*` token and badge text token.
- `destructive` badge variants map to the design-system `critical` color tokens. Caution and AI badges use their dedicated semantic tokens.
- Use the shared `<Badge>` variants instead of recreating status color pairs in component classes.

---

## 5. Typography Scale & Numeric Formatting

- **Font Family**: Inter Variable exclusively. Monospace is forbidden in main application pages (`M1.no-font-mono`, `M2.no-mono-in-main`) and permitted only inside `<Code>` / `<CodeBlock>` for IRN, HMAC keys, and JSON.
- **Scale**:
  - Page Title: `20px / 28px` semibold (`text-title`). Exactly one visible `<h1>` per page (`M2.single-h1`).
  - Section Heading: `16px / 24px` semibold (`text-section`).
  - Card / Table Title: `14px / 20px` font-semibold.
  - Body Text: `14px / 20px` regular (`text-sm`).
  - Meta / Label: `12px / 16px` font-medium (`text-xs`).
  - Micro / Pill: `11px / 14px` font-medium.
- **Tabular Numerics**:
  - Currency (`[data-money]`), quantities (`[data-qty]`), percentages, and dates (`[data-date]`) use `tabular-nums` and right alignment in tables (`M2.tabular-nums`).
  - Dates use strictly `dd/mm/yyyy` format (`M2.date-format`).

---

## 6. Controls & Density

- **Control Height**: Standard 32px height (`h-8`), 8px radius (`rounded-lg`).
- **Base UI Select & Combobox**:
  - 32px trigger with subtle chevron indicator.
  - Right-aligned checkmark (`CheckIcon`) for selected items.
  - 36px option rows (`h-9`) with aligned text and secondary metadata.
  - Action rows (`(+) Add "<name>"`) pinned at the top or bottom of combobox popups.
- **Two-Column Layouts**:
  - Add Sale / Voucher Flow (Twin `S1`): Left column for Customer, Items Table, and Notes card; Right rail (320px) for Invoice Details and Summary Card.
  - Item Form (Twin `P1`/`P2`): Left column for Basics, Pricing, Tax, Units (Alternate conversion table `1 Box = 12 Pieces`), and Inventory; Right rail for Status, Category, Brand, and Tags.

---

## 7. Navigation & Assistant Shell

- **Dark Navigation**: 240px width, `#0d1117`, collapsible to 56px compact rail. Company switcher at top with quick avatar pill. Central search pill with `Ctrl+K` keycap.
- **Primary Nav Limit**: Maximum 9 primary nav items (`M2.simple-nav-max-9`), each with a distinct `data-icon-id`.
- **Frame Header**: 52px height with breadcrumb trail, back navigation button, notification bell, and Sidekick avatar trigger (`Ctrl+J`).
- **Docked Assistant Panel**: 30% width docked on right margin, smoothly resizing the main inset frame without obscuring content (`Twin P1`).

---

## 8. Machine Enforcement via `pnpm ui:lint`

The design contract is machine-verified through the following rules:

### Static Rules (M1)

1. `M1.no-font-mono`: Forbids `font-mono` / `ui-monospace` outside `<Code>` components.
2. `M1.no-raw-hex`: Forbids raw `#hex` color literals in TSX files (tokens only).
3. `M1.no-legacy-tokens`: Forbids deprecated PostHog tokens (`--color-posthog`, `eb9d2a`, `f54e00`, `button-edge`, `button-border`).
4. `M1.no-chunky-button-border`: Forbids `border-b-3` chunky button bevels.
5. `M1.no-border-dashed`: Forbids `border-dashed` (1px solid hairlines required).
6. `M1.no-lucide`: Forbids direct imports from `lucide-react` (barrel only).
7. `M1.no-direct-icon-imports`: Forbids direct imports from icon libraries outside `@indisoftpro/ui/components/ui/icons`.
8. `M1.no-card-import`: Forbids direct Card imports outside `packages/ui`.
9. `M1.no-raw-elements`: Forbids raw HTML `<button>`, `<input>`, `<select>`, `<textarea>`, `<table>`, `<dialog>` elements.
10. `M1.no-native-date-input`: Forbids native `<input type="date">` (use `DateField`).
11. `M1.no-tailwind-greys`: Forbids non-token Tailwind greys (`bg-gray-*`, `bg-zinc-*`, `bg-slate-*`).
12. `M1.distinct-icons`: Enforces 1:1 mapping between concepts and icons in `docs/ui/ICONS.md`.

### DOM Rules (M2) & Copy Rules (M3)

1. `M2.no-mono-in-main`: Verifies 0 monospace computed styles inside `<main>`.
2. `M2.tabular-nums`: Verifies `tabular-nums` on all `[data-money]` and `[data-qty]` elements.
3. `M2.no-nested-containers`: Prevents nested `[data-slot=panel]` or `[data-container]`.
4. `M2.primary-cta-count`: Enforces at most 1 `[data-primary-cta]` per route.
5. `M2.single-h1`: Enforces exactly 1 visible `<h1>` per route.
6. `M2.accessible-names`: Enforces accessible name/label on every interactive control.
7. `M2.date-format`: Enforces `dd/mm/yyyy` on all `[data-date]` values.
8. `M2.no-horizontal-overflow`: Ensures 0 horizontal overflow at 1440px and 390px viewports.
9. `M2.touch-targets-390`: Ensures interactive touch target height at 390px is at least 36px.
10. `M2.copy-banned-words`: Scans visible text for banned words and unformatted `snake_case` tokens from `docs/ui/COPY.md`.
11. `M2.simple-nav-max-9`: Ensures sidebar has at most 9 primary items with unique icons.
12. `M2.ai-panel-closed`: Confirms Sidekick panel is closed by default on initial page load.
13. `M2.no-console-errors`: Fails on unhandled client-side runtime errors.
