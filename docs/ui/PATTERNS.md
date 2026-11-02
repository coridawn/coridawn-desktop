# UI Pattern Library (`@indisoftpro/ui/patterns`)

This document defines the single source of truth for all reusable UI pattern components across Indisoftpro, adhering to the UI Law (`U1`–`U15`). Hand-styling of pages, local `Field`/`Stat`/`Detail` helpers, and importing `Card` or raw table elements into product routes is strictly forbidden.

All pattern components are exported from `@indisoftpro/ui/patterns` and verified by `pnpm ui:lint` (`M1`–`M5`).

---

## 1. Layers & Structural Containers (`U1`)

### `Section`

- **File**: `packages/ui/src/components/patterns/section.tsx`
- **Layer**: L1 surface container
- **Purpose**: Groups related page sections with standard spacing, title, and optional description. Never nests inside another bordered container.
- **Props**:
  - `title?: string`
  - `description?: string`
  - `actions?: React.ReactNode`
  - `children: React.ReactNode`
  - `className?: string`

### `PageHeader`

- **File**: `packages/ui/src/components/patterns/page-header.tsx`
- **Layer**: L1 surface
- **Purpose**: Standardised top-of-page header containing title, breadcrumbs or parent link, primary action (`[data-primary-cta]`), secondary actions, and AI sparkle button.
- **Props**:
  - `title: string`
  - `subtitle?: string`
  - `breadcrumbs?: Array<{ label: string; href?: string }>`
  - `primaryAction?: { label: string; onClick?: () => void; href?: string; icon?: React.ReactNode }`
  - `secondaryActions?: React.ReactNode`
  - `onOpenAi?: () => void`

### `EntryLayout`

- **File**: `packages/ui/src/components/patterns/entry-layout.tsx`
- **Layer**: L1 split form container
- **Purpose**: Two-column or structured layout for voucher and entity entries, positioning lines, tax calculations, and payment summaries.
- **Props**:
  - `main: React.ReactNode`
  - `sidebar: React.ReactNode`
  - `footer?: React.ReactNode`

---

## 2. Data Display & Grids (`U13`)

### `DataTable<T>`

- **File**: `packages/ui/src/components/patterns/data-table.tsx`
- **Layer**: L1 bordered container with L2 tint header
- **Purpose**: Dense data table conforming to `U13` (sticky L2 header, 40px row height, right-aligned tabular numerals, hover action menu, checkbox selection, detail sheet click).
- **Props**:
  - `columns: ColumnDef<T>[]`
  - `data: T[]`
  - `onRowClick?: (row: T) => void`
  - `selectable?: boolean`
  - `onSelectionChange?: (selectedRows: T[]) => void`
  - `emptyState?: React.ReactNode`

### `DataToolbar`

- **File**: `packages/ui/src/components/patterns/data-toolbar.tsx`
- **Layer**: L1 control strip
- **Purpose**: Standard search input with icon, filter chips, sort dropdown, column toggle, density selector, and export trigger.
- **Props**:
  - `searchValue: string`
  - `onSearchChange: (value: string) => void`
  - `filters?: React.ReactNode`
  - `sortOptions?: Array<{ label: string; value: string }>`
  - `onExport?: () => void`

### `SavedViewTabs`

- **File**: `packages/ui/src/components/patterns/saved-view-tabs.tsx`
- **Layer**: L1 underline navigation
- **Purpose**: Clean underline tab bar for views (e.g., "All", "Overdue", "Drafts") without grey pill backgrounds.
- **Props**:
  - `tabs: Array<{ id: string; label: string; count?: number }>`
  - `activeTab: string`
  - `onTabChange: (id: string) => void`

### `StatStrip`

- **File**: `packages/ui/src/components/patterns/stat-strip.tsx`
- **Layer**: L1 bordered card strip
- **Purpose**: Displays 3–4 high-level KPI cards with semibold values, trend badges, and contextual hover Explain buttons.
- **Props**:
  - `stats: Array<{ label: string; value: string; change?: string; trend?: 'up' | 'down' | 'neutral'; onExplain?: () => void }>`

---

## 3. Form & Input Patterns (`U8`, `U14`)

### `DateField`

- **File**: `packages/ui/src/components/patterns/date-field.tsx`
- **Purpose**: Statutory DD/MM/YYYY Indian date input replacing all native `<input type="date">`. Supports keyboard typing and flipping popover calendar.
- **Props**:
  - `value?: Date | string`
  - `onChange?: (date: Date | undefined) => void`
  - `label?: string`
  - `error?: string`
  - `disabled?: boolean`

### `GstinField`

- **File**: `packages/ui/src/components/patterns/gstin-field.tsx`
- **Purpose**: Formatted 15-character GSTIN input with checksum validation and automated state code parsing.
- **Props**:
  - `value: string`
  - `onChange: (gstin: string) => void`
  - `onValidGstin?: (details: { stateCode: string; pan: string }) => void`

### `PhoneInput`

- **File**: `packages/ui/src/components/patterns/phone-input.tsx`
- **Purpose**: 10-digit Indian mobile number input with mandatory `+91` prefix.

### `PartyPicker` & `ItemPicker`

- **File**: `packages/ui/src/components/patterns/pickers.tsx`
- **Purpose**: Searchable Combobox for selecting customers, suppliers, and inventory items with balance and stock indicators.

### `FileDrop`

- **File**: `packages/ui/src/components/patterns/file-drop.tsx`
- **Purpose**: Drag-and-drop file upload zone for imports, receipts, and bank statements with CSV/Excel/PDF validation.

---

## 4. Drawers, Panels & Dialogs (`U11`)

### `DetailSheet`

- **File**: `packages/ui/src/components/patterns/detail-sheet.tsx`
- **Layer**: Slide-over drawer
- **Purpose**: Row click preview drawer showing entity or voucher details, timeline, and quick actions without navigating away.

### `RightPanel`

- **File**: `packages/ui/src/components/patterns/right-panel.tsx`
- **Layer**: L1 collapsible overlay (35% width)
- **Purpose**: The single AI assistant panel (`U11`) closed by default, supporting Hinglish queries and contextual suggestions.

### `QuickAddMenu`

- **File**: `packages/ui/src/components/patterns/quick-add-menu.tsx`
- **Purpose**: Header quick-create dropdown (`+ Create`) for Sales, Purchase, Money In, Money Out, Party, and Item.

---

## 5. Visual Indicators & States (`U3`, `U9`)

### `StatusChip`

- **File**: `packages/ui/src/components/patterns/status-chip.tsx`
- **Purpose**: Semantic status badge with mandatory icon and label (Success, Warning, Danger, Info, Neutral).

### `EmptyState`, `ErrorState`, `ForbiddenState`

- **File**: `packages/ui/src/components/patterns/states.tsx`
- **Purpose**: Standard states with soft circle icon, concise copy, and single primary action. Zero warning triangles for empty states.

### `SkeletonBlocks`

- **File**: `packages/ui/src/components/patterns/skeleton-blocks.tsx`
- **Purpose**: Layout-matched skeleton loading states for tables, forms, and detail views.

### `TooltipHelp`

- **File**: `packages/ui/src/components/patterns/tooltip-help.tsx`
- **Purpose**: Subtle help icon with accessible tooltip explaining statutory definitions or disabled button states.

### `ChartPanel`

- **File**: `packages/ui/src/components/patterns/chart-panel.tsx`
- **Purpose**: Clean L1 chart container for business overview, cash flow, and tax liability graphs.
