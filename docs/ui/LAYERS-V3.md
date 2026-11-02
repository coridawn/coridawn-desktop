# Indisoftpro Visual Architecture: The 3-Layer System (V3)

Adhering to the **September 2026 Shopify Admin redesign** (`docs/reference/`).

---

## 1. Visual Hierarchy & Layer Definitions

The interface is structured in exactly three physical and semantic layers:

```
+-------------------------------------------------------------------------+
| L0: Canvas & Navigation Shell (#0d1117 / #0a0a0a)                        |
|                                                                         |
|  +-- 6px dark gutter --+---------------------------------------------+  |
|  |                     | L1: Inset Page Frame                        |  |
|  |  [Dark Nav 240px]   |     Background: #ffffff (Home/AI/Lists)     |  |
|  |  (Collapses to      |     or #f6f6f7 (Forms/Detail pages)         |  |
|  |   56px icon rail)   |     Radius: 16px (--radius-frame)           |  |
|  |                     |     No outer shadow                         |  |
|  |                     |                                             |  |
|  |                     |   +--------------------------------------+  |  |
|  |                     |   | L2: Surface Cards                    |  |  |
|  |                     |   |     Background: #ffffff              |  |  |
|  |                     |   |     Border: 1px rgba(0,0,0,0.08)     |  |  |
|  |                     |   |     Radius: 12px-16px                |  |  |
|  |                     |   |     Padding: 16px (p-4)              |  |  |
|  |                     |   |     Shadow: soft card shadow         |  |  |
|  |                     |   +--------------------------------------+  |  |
|  |                     +---------------------------------------------+  |
+-------------------------------------------------------------------------+
```

### Layer 0: Canvas & Navigation Shell (L0)

- **Background**: `--nav-bg: #0d1117` (`#0a0a0a` in dark mode).
- **Scope**: Behind the navigation sidebar and forming a thin **6px gutter** (`--frame-gutter: 6px`) wrapping around the main viewport frame on desktop.
- **Navigation Sidebar**:
  - Full width: `240px`.
  - Collapsed rail: `56px` (toggled via `Ctrl+B` or hamburger).
  - Text & Icons: `--nav-fg: #d0d7de`, active item: pill background `--nav-active: rgba(255, 255, 255, 0.12)`, text `#ffffff`.
  - Brand Mark: Deep teal logo mark (`--brand: #0f766e`) with soft glow at bottom of nav.
  - Company Switcher: Top of nav, 32px avatar initials, company name, chevron.

### Layer 1: Inset Page Frame (L1)

- **Background**:
  - `--frame-bg: #ffffff` on dashboard, home, full-page assistant (`C1`), and table lists.
  - `--page-bg: #f6f6f7` on multi-card form and detail pages (e.g. Add Product `P1`, Item Detail, Add Sale).
- **Border Radius**: `--radius-frame: 16px` on top-left, bottom-left, top-right, and bottom-right edges where it meets the L0 canvas gutter.
- **Shadow**: None. The frame is cleanly defined by its contrast against the dark L0 canvas.
- **Frame Header**:
  - Breadcrumb / page title at left (with back arrow button on child routes).
  - Right controls: Ask Assistant avatar button, Notifications bell, Help popover.
  - Sticky with hairline border on scroll.

### Layer 2: Surface Cards & Bordered Containers (L2)

- **Background**: `--card: #ffffff` (or `--surface: #ffffff`).
- **Border**: `1px solid rgba(0, 0, 0, 0.08)` (`--border`).
- **Corner Radius**: `--radius-lg: 12px` (or `16px` for standalone hero/billing cards).
- **Shadow**: `--shadow-card: 0 1px 0 rgba(0, 0, 0, 0.05), 0 0 0 1px rgba(0, 0, 0, 0.06)`.
- **Padding**: Standard `16px` (`p-4`).
- **Usage**:
  - Form sections on 2-column layouts (`P1`).
  - Data grids and tables.
  - Stat strips and KPI groups.
  - Popovers, dialogs, and sheets.
- **Sub-surfaces Inside L2 Cards**:
  - Property pills, add-on chips, and nested value badges use `--surface-secondary: #f7f7f7` with `8px` radius and **zero border**.
  - Sections inside a card are separated only by headings and `1px` hairlines (`border-b border-border`).

---

## 2. Inviolable Container Rules

1. **No Card Nesting**: A card NEVER contains another card. If a section within a card requires visual grouping, use `--surface-secondary` with `8px` radius and no border, or a divider hairline.
2. **No Grey Panel Header Bands**: Headers of cards and tables must share the white card background, separated by a `1px` border or subtle padding.
3. **No Dashed Borders**: Borders are strictly solid `1px` hairlines. Drag-and-drop dropzones use solid hairlines with `--surface-secondary` fill.
4. **No Chunky 3px Buttons**: All buttons use 1px flat borders or clean solid fills. Primary CTA is a black pill capsule (`#101010`, `rounded-full`, text `#ffffff`).
5. **No Monospace Outside Code**: Monospace fonts (`JetBrains Mono Variable`) are strictly quarantined inside the `<Code>` component for IRN, GSTIN raw hashes, API keys, or raw JSON payloads.
6. **No Double Borders**: Adjacent borders must collapse or share a single hairline.

---

## 3. Screen Pattern Mapping

| Screen / Feature           | Shopify Reference Twin        | Frame Background (L1)   | Card Structure (L2)                                                                                        |
| -------------------------- | ----------------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| **Onboarding**             | Twin `O1` (`1bb36567-...png`) | Dark L0 canvas backdrop | Single centered white card (16px radius, black pill button)                                                |
| **Home (At Rest)**         | Twin `H1` (`23c17788-...png`) | White (`#ffffff`)       | Centered greeting, Sidekick composer, 3-column setup cards                                                 |
| **Home (Focused)**         | Twin `H2` (`0779070b-...png`) | White (`#ffffff`)       | Suggestion arrow rows `->`, recent questions                                                               |
| **Add / Edit Item**        | Twin `P1` (`8d86bc02-...png`) | Light tint (`#f6f6f7`)  | 2-column layout: left column white cards (Basics, Pricing, Tax, Units, Stock), right column property pills |
| **Item Media / Upload**    | Twin `P2` (`d48f2c4e-...png`) | Light tint (`#f6f6f7`)  | FileDrop card with rich text toolbar and category combobox                                                 |
| **Combobox Popovers**      | Twin `P3` (`9ab4d130-...png`) | Popover layer           | Search row top, results middle, `(+) Add "<typed text>"` action row bottom                                 |
| **Order / Voucher Detail** | Twin `S1` (`fcc7d0d4-...png`) | Light tint (`#f6f6f7`)  | 2-column cards: line items table card left, customer & payment cards right                                 |
| **Assistant Full-Page**    | Twin `C1` (`6a59b6a1-...png`) | White (`#ffffff`)       | Plain surface conversation, grey user bubble (`#f1f2f4`), chart cards, docked composer                     |
| **Subscribe Modal**        | Twin `B1` (`f86a6726-...png`) | Modal backdrop          | Split modal: left trial summary, right UPI/Card selection & black capsule CTA                              |
| **Plans & Pricing**        | Twin `B2` (`401b1e45-...png`) | White (`#ffffff`)       | 4-plan card grid (16px radius), interval toggle chip, feature comparison table                             |
