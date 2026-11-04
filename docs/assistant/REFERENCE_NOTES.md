# Assistant Reference Notes (`docs/assistant/REFERENCE_NOTES.md`)

This reference specification is derived from a full-resolution audit of all reference materials in `docs/reference/` (Shopify Sidekick, PostHog Agent, and the owner's review screenshots).

---

## 1. Primary Reference Archetypes

### A. Shopify Sidekick (UI & Motion Law)
*References: `docs/reference/shopify/`, `docs/reference/chatbot/`, and `user-sidekick-todos.png` / `user-sidekick-docked.png`.*

1. **Docked Side Panel Geometry**:
   - Width: `465px–480px` (desktop: pushes the main application canvas via flex layout with smooth transition, instead of floating on top and occluding form inputs).
   - Radius: `12px` (`rounded-xl` / `rounded-frame`).
   - Margin / Inset: `5px` top, right, bottom relative to the dark `#0a0a0a` outer application shell.
   - Background: Pure white `#ffffff` in light mode, `#161616` in dark mode. 1px subtle hairline border `#e5e5e5` / `#262626`.

2. **Panel Header Controls**:
   - Height: `52px` fixed.
   - Left: Conversation title (`14px` font-semibold, truncated with dropdown chevron or inline edit pencil).
   - Right cluster: Three circular 32px action buttons (`border border-border rounded-full hover:bg-surface-secondary`):
     - Edit / Rename conversation (`PencilIcon`)
     - Expand to full-page chat (`Maximize2Icon` / `ArrowsPointingOutIcon`)
     - Close side panel (`XIcon`)

3. **Message Styles**:
   - **User Message**: Right-aligned light-grey capsule pill (`#f1f1f1` in light, `#262626` in dark), `rounded-2xl` (18px radius), padding `10px 16px`, `14px` text (`text-foreground`), max-width `85%`.
   - **Assistant Message**: **NO enclosing card bubble**. Direct left-aligned typography (`14px`, line-height `20px`, paragraph spacing `12px`). Uses GFM markdown (bullet lists, bold highlights, tables, inline code).
   - **Action Bar**: Below assistant answer: Copy, Thumbs Up, Thumbs Down, Regenerate, View Trace (`28px` circular ghost buttons with `16px` glyphs).
   - **Muted Basis Line**: Below every answer: `"Based on 142 vouchers · 1 Apr 2026 – today · This business"`.

4. **The Gradient To-Do / Plan Card**:
   - Featured prominently in `user-sidekick-todos.png` and `47482d88`.
   - Container: Rounded card (`14px` radius, `border border-border/80 shadow-sm overflow-hidden mb-4`).
   - Banner Header: Glowing gradient from magenta/pink (`#e02475`) to vibrant orange (`#f97316`), padding `10px 14px`, text white.
     - Title: `To-dos` (`13px font-bold text-white`).
     - Progress badge: Right-aligned pill (`0/5` or `3/5`, `bg-white/20 px-2 py-0.5 rounded-full text-xs font-semibold`).
   - Step Checklist Body: White card background, padding `12px 14px`, vertical step stack.
     - Parent Step: Circle icon (`16px`, purple ring with partial/full fill), `13px` title font-medium, right sub-step count (`↪ 3`).
     - Child Sub-step: Indented with an `L`-shaped branch line (`border-l border-b border-border w-3 h-3`), followed by `12px` text.

5. **The "Thought for N sec" Row**:
   - Featured in `user-sidekick-todos.png` and PostHog `bd25266d`.
   - Collapsible summary row with lightbulb icon (`size-3.5 text-muted-foreground`), label `Thought for 1 sec` (or dynamic elapsed duration), and subtle chevron.
   - When clicked/expanded: reveals the reasoning trace and tool execution list with latency and status.

6. **The "Working on it" State**:
   - Animated Braille 6-dot matrix spinner (`⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏` cycling at `80ms` interval) or glowing dot glyph.
   - Text: `"Working on it"` or rotating accounting status verb (`"Reconciling bank entries"`, `"Tallying receivables"`, `"Checking GST registers"`).
   - Collapsible Step Tree: 1px continuous vertical left rule (`#e5e5e5` / `#2e2e2e`) indented 8px, connecting tool step rows (icon + label + live shimmer).
   - Stop Button: Circular 32px button with dark square stop icon (`10px`).

7. **Floating Bottom Composer Pill & Docked Composer**:
   - Floating Pill: `452px–468px` width, `56px` height, `rounded-full` (`9999px`), `#ffffff` background with elevation shadow. Left avatar (`28px`), placeholder `"Work with Assistant"`, right cluster (`+`, mic, vertical rule, panel toggle).
   - Docked Composer: Pinned to bottom of panel, `12px` rounded card, auto-growing textarea, 2px focus ring, bottom row with context chip, `+` button, mic button, and send button.

---

### B. PostHog Agent (Feature & Rich Analytics Law)
*References: `docs/reference/posthog/`, `97058987`, `bd25266d`, `c5a5c151`.*

1. **Centred Empty State**:
   - Centred brand mark (`40px`), question heading (`24px` bold: `"What would you like to know or do today?"`), subtitle.
   - Suggestion chips: `"Try Assistant for..."` with real dynamic data triggers (e.g. `"Which parties have overdue balances?"`, `"Summarize GSTR-3B liability for this month"`).

2. **Full-Page Chat Experience**:
   - Collapsible left chat history rail (`210px` width) with search box, `+` New chat, grouped sections: `TODAY`, `LAST 30 DAYS`, `OLDER`, and live `"Just now"` active chat item.
   - Streamed column (`760px` max-width, centred).

3. **Rich Data Grounding Output**:
   - **Data Table**: Sortable headers, right-aligned monetary values with Indian rupee formatting (`₹12,34,567.00`), formula-safe CSV export, and `"Open in full report"` CTA.
   - **Charts**: Line, Bar, Area, Donut with labelled vertices, dashed line for incomplete periods, interactive series legend, and `"View as table"` toggle.
   - **KPI Cards**: Giant metric display with count-up animation, period delta comparison (`+14.2% vs last month`), and sparkline.
   - **Report Cards**: Financial report summaries with `"Create full report"` linking to `/reports/ai/[reportId]`.

---

## 2. Token & Motion Specifications

| Attribute | Specification |
|:---|:---|
| **Text Animation** | Word-by-word blur-to-sharp fade-in (`opacity: 0 → 1`, `filter: blur(6px) → blur(0)`, `translateY(2px) → 0`) over 280ms ease-out. Stagger 18ms per word. Zero typewriter effect. `prefers-reduced-motion` uses plain instant opacity. |
| **Panel Transitions** | Transform (`translateX`) & width transition: `280ms cubic-bezier(0.16, 1, 0.3, 1)`. |
| **Control Heights** | Compact: `28px`, Default: `36px`, Primary/Pill: `44px`. |
| **Border Radii** | Pill: `9999px`, Frame: `12px`, Card: `12px`, Inner element: `8px`. |
| **Number Formatting** | Statutory Indian Rupee: `₹` symbol, lakh/crore commas (`₹12,34,567.00`), tabular numbers (`font-mono` / `tabular-nums`). |
| **Dates** | `DD MMM YYYY` (e.g., `04 Nov 2026`) or `FY 2026-27`. |
| **Brand Terms** | `Assistant` (never `Sidekick`, `PostHog`, `Max`). Accounting nouns: `report`, `chart`, `table`, `draft`, `entry`, `item`, `party`, `business`, `voucher`. |
