# Coridawn UI Rules

## Rule 4 — Canonical DataGrid & Table Usage

- Always use `@coridawn/ui`'s unified `DataGrid` (`@coridawn/ui/components/data-grid`) with `features={{ ... }}` for any dynamic list, register, report, or editable grid; use lightweight `Table` (`@coridawn/ui/components/ui/table`) only for static summary or print tables (`< 10` fixed rows with no sorting, filtering, resizing, or pinning).
- Never build bespoke `<table>` wrappers or separate DataGrid shells per screen for inline editing, saved views, column resizing, sticky pinning, grouping, or custom pagination.
- Always declare `reference` on foreign-key / entity-link columns (`stock_item`, `party`, `voucher`, `warehouse`, `ledger`, `cost_centre`, `profit_centre`, `purchase_order`, `gst_return`) so users get consistent 1-click record navigation and hover route prefetching.
- Always pass a `cache` config with `resourceKey` and `tenantKey` for server-fetched grids, and call `invalidateGridResource("<resource>")` after every create, update, post, delete, or import mutation.
- Keep zero raw palette or arbitrary bracket CSS classes in UI code; use `.cd-grid-*` and semantic OKLCH design tokens from `packages/ui/src/styles/globals.css`.

# Coridawn UI — Permanent Component & UX Architecture Rules

1. **One Canonical Primitive per Interaction Pattern (Feature-Flag via Props, Don't Duplicate):**
   - Never create a second Combobox, Select, SearchableDropdown, Autocomplete, DataGrid, Modal, or Card variant that re-implements trigger chrome, popovers, keyboard navigation, or icons.
   - Extend the canonical `@coridawn/ui` component (`Combobox` / `UnifiedCombobox`, `Card`, `Section`, `Dialog`, `Sheet`, `Drawer`, `DataGrid`) using typed props/feature flags (`searchable`, `clearable`, `multiple`, `creatable`, `group`, `onSearchChange`, `leadingIcon`, `emptyOption`, etc.).
   - A separate domain wrapper component (e.g., `PartyPicker`, `AccountGroupCombobox`, `TdsSectionCombobox`) is ONLY valid when it encapsulates domain data-fetching/caching/mapping — and it MUST render the canonical `@coridawn/ui` `Combobox` / `UnifiedCombobox` directly without overriding trigger borders, chevrons, heights, or popover shells.

2. **Copy Restraint & Progressive Disclosure (Zero Congested Forms):**
   - **Labels must be short (1–4 words, single line).** Never stuff parenthetical essays into labels (BAD: `"Default Cost Centre (Optional — usually empty for Stock Items)"` -> GOOD: `"Cost centre"` + `optional` badge/hint + `info` tooltip).
   - **Never place 2–4 line explanatory paragraphs under form fields.** Use `FieldLabel` / `FormField`'s `info` prop (renders a quiet inline info icon with a crisp dark tooltip via `InfoTooltip`) for accounting explanations, inheritance rules, and GST/TDS guidance.
   - **Inline `hint` text is strictly capped at one short line (<= 60 chars)** and used only for dynamic live state (e.g., `"Inherits from Electronics group"` or validation errors).
   - **Card descriptions must be <= 1 short sentence** — omit the card subtitle completely when the card title is already self-explanatory (and attach `info` on the header if guidance is helpful).
   - **No redundant prefixes in field values:** Keep select/combobox placeholders crisp and scannable (BAD: `"None (derive from Stock Group)"` or `"(Default: Purchase / Expense)"` -> GOOD: `"Inherit from Stock Group"` or `"Purchase Accounts (default)"`).

3. **Coridawn Design System Ownership:**
   - All layout tokens, components, and CSS utility classes belong to the **Coridawn Design System** (`@coridawn/ui`, OKLCH tokens in `packages/ui/src/styles/globals.css`, utilities prefixed `.cd-*` / `coridawn-layout.ts`).
   - Never use raw hex/rgb colors (`pnpm check:colors`), arbitrary Tailwind bracket classes (`no-arbitrary-ui-styles`), `transition-all`, `ease-out`, `will-change`, or `dangerouslySetInnerHTML`.
   - Respect `[data-effects-mode="balanced"]` and `[data-effects-mode="low"]` across transitions, blurs, and animations.
