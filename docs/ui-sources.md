# UI Component Sources & Licences (Indisoftpro v12.2)

> Records all UI component registries, sources, installation methods, and licence tiers in accordance with prompt pack rules 15 and 6B.

## Registry Hierarchy

1. **ReUI** (`https://reui.io`) — Primary component source for shared primitives, tables, lists, filters, kanban boards, trees, and navigation components. Installed via shadcn CLI (`shadcn add @reui/<item>`) or adapted into `packages/ui`.
2. **shadcn/ui** — Secondary component source for official UI primitives and data table patterns.
3. **coss.ui** — Base UI foundational components restyled with PostHog theme tokens.
4. **Custom Domain Primitives** — Indisoftpro-specific components (MoneyInput, GstinText, AmountInWords, Identicon) built on top of ReUI/shadcn primitives.

---

## Component Inventory & Licencing Matrix

| Component Category     | Component Name                                    | Source Registry      | Licence Tier | Implementation / Notes                                                      |
| ---------------------- | ------------------------------------------------- | -------------------- | ------------ | --------------------------------------------------------------------------- |
| **Primitives**         | Button, Badge, Avatar, Separator                  | ReUI / coss / shadcn | Free (MIT)   | Restyled with PostHog tokens (`packages/ui`)                                |
| **Primitives**         | Input, Textarea, Select, Checkbox, Radio          | ReUI / coss / shadcn | Free (MIT)   | Form primitives with react-hook-form & Zod                                  |
| **Data & Tables**      | DataTable (TanStack Table v8)                     | shadcn / ReUI        | Free (MIT)   | Standard table view with sorting, filtering, pagination                     |
| **Data & Tables**      | DataGrid (Advanced features)                      | ReUI / TanStack      | Free / Pro   | Basic features free; advanced pinning/virtualisation gated per licence      |
| **View Framework**     | Kanban Board (`kanban-board.tsx`)                 | ReUI / dnd-kit       | Free (MIT)   | Enum/status columns, drag-and-drop, card templates                          |
| **View Framework**     | Tree & TreeGrid (`tree-view.tsx`)                 | ReUI Tree            | Free (MIT)   | Hierarchical entities (Chart of Accounts, Cost Centres, BOM)                |
| **View Framework**     | List, Calendar, Report Views                      | ReUI / shadcn        | Free (MIT)   | Multi-view switcher framework (`packages/ui/src/components/view-framework`) |
| **Shell & Navigation** | AppSidebar, CommandPalette, AccountMenu           | coss.ui / ReUI       | Free (MIT)   | PostHog-styled dark rail, collapsible secondary nav, Ctrl+K                 |
| **Dashboard & Viz**    | KpiTile, DashboardGrid, BaseChart (Recharts)      | Recharts / ReUI      | Free (MIT)   | Dashboard KPIs, trends, ageing charts with no mock data in production       |
| **Forms & Inputs**     | NumberField, Autocomplete, Combobox, DateSelector | ReUI / shadcn        | Free (MIT)   | Forms, create-on-the-go drawers, line-item arrays                           |

---

## Styling & Theme Rules

- **Theme:** PostHog-inspired dark/light palette defined in `packages/ui/src/styles/globals.css`.
- **Icons:** HugeIcons (stroke rounded) for core UI; Phosphor (fill/duotone) for status/accents through central wrapper in `packages/ui/src/components/ui/icons.tsx`. No direct lucide-react imports.
- **Typography & Numbers:** Tabular numerals (`tabular-nums`) for all monetary and quantitative amounts; Indian number grouping (lakh/crore) via `packages/i18n`.
