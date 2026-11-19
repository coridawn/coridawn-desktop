# Indisoftpro UI Patterns

This document describes the canonical UI patterns used across Indisoftpro. Every screen composes these patterns—no ad-hoc tables, forms, dialogs, selects, date inputs, or charts.

## 1. Shell & Navigation

### 1.1 App Frame

**Component:** `AppFrame` (packages/ui/components/shell/app-frame.tsx)

- **Sidebar**: Collapsible to icon rail (`Sidebar` from packages/ui)
- **Header**: SceneHeader with star, QuickStart, AI toggle
- **Inset**: `SidebarInset` with `p-2` canvas, `rounded-lg border bg-surface shadow-xs/5` panel

### 1.2 Sidebar Navigation

**Component:** `AppSidebar` (packages/ui/components/shell/app-sidebar.tsx)

- **Tabs**: Apps / Reports / Chat (via `Tabs`)
- **Groups**: Primary, Accounting, Starred (collapsible), See all reports
- **Items**: `SidebarMenuButton` with `render={<Link />}` for navigation
- **Starred**: `Collapsible` with `SidebarMenuAction` for quick-create
- **Footer**: Collapse/Expand toggle (`Ctrl+B`), Notifications, Settings

### 1.3 Account Menu (Company Switcher)

**Component:** `AccountMenu` (packages/ui/components/shell/account-menu.tsx)

- **Company**: Switcher submenu with search, role badge, checkmark, invite members, company settings
- **Account**: Billing & usage (disabled "Soon"), Account settings (disabled "Soon")
- **Profile**: User avatar/name/email, Sign in / Log out

### 1.4 Command Palette

**Component:** `CommandPalette` (packages/ui/components/shell/command-palette.tsx)

- **Trigger**: `CommandDialogTrigger` with `Ctrl+K`
- **Groups**: Starred / Pages / Accounting / Actions
- **Items**: `CommandItem` with `CommandShortcut`, `onClick` navigation

---

## 2. Scene Layout

### 2.1 SceneHeader

**Component:** `SceneHeader` (packages/ui/components/shell/scene-header.tsx)

```tsx
<SceneHeader
  icon={<GaugeIcon />}
  title="Business overview"
  description="Sales, purchases, cash and dues at a glance."
  actions={<Button>New voucher</Button>}
/>
```

- Icon (size-5, text-primary)
- Title (font-semibold text-xl)
- Optional description (text-sm)
- Star button (SparklesIcon, icon-xs, ghost)
- QuickStart popover (SetupChecklist)
- Actions slot
- AI assistant toggle (Tooltip + Button)

### 2.2 FilterBar

**Component:** `FilterBar` (packages/ui/components/patterns/filter-bar.tsx)

```tsx
<FilterBar
  start={<Button>Refresh</Button>}
  end={
    <Button>
      Filters <ChevronDownIcon />
    </Button>
  }
/>
```

- Left slot (refresh, period selectors)
- Right slot (filter button, SampleBadge)
- Full-width on mobile, flex-row on desktop

### 2.3 KpiTile

**Component:** `KpiTile` (packages/ui/components/patterns/kpi-tile.tsx)

```tsx
<KpiTile label="Sales" value="1845000.00" prior="1520000.00" />
```

- Label, formatted value (formatINRCompact), prior period comparison
- Trend indicator (up/down/neutral)

### 2.4 ChartCard

**Component:** `ChartCard` (packages/ui/components/patterns/chart-card.tsx)

- Recharts line/bar/area via `packages/ui/components/ui/chart`
- Config: series label + CSS var color (`--chart-1` through `--chart-5`)
- Meta line (updated time, unit)
- "Show details" expand → `Table` with same data

### 2.5 RightRail

**Component:** `RightRail` (packages/ui/components/patterns/right-rail.tsx)

- Sticky aside on `xl:` with title + list of alerts/actions
- SampleBadge at bottom

### 2.6 EmptyScene

**Component:** `EmptyScene` (packages/ui/components/patterns/empty-scene.tsx)

```tsx
<EmptyScene
  icon={SettingsIcon}
  title="Tax settings"
  description="These settings arrive in a later phase."
/>
```

- Icon, title, description, optional action button

### 2.7 SampleBadge

**Component:** `SampleBadge` (packages/ui/components/patterns/sample-badge.tsx)

- `Badge variant="outline"` — "Sample data"

---

## 3. Data Display

### 3.1 DataGrid (Operational Record Lists)

**Component:** ReUI `DataGrid` (`packages/ui/src/components/reui/data-grid`)

Use the TanStack-backed ReUI DataGrid for operational record lists that need
consistent sorting, row rendering, scrolling, and pagination. Keep the table's
data and columns typed, and provide a stable row ID:

```tsx
const table = useTable({
  features: dataGridFeatures,
  data: rows,
  columns,
  getRowId: (row) => row.id,
});

<DataGrid
  table={table}
  recordCount={rows.length}
  tableLayout={RECORD_TABLE_LAYOUT}
>
  <DataGridContainer>
    <DataGridScrollArea>
      <DataGridTable />
    </DataGridScrollArea>
  </DataGridContainer>
  <DataGridPagination />
</DataGrid>;
```

In the app, `RECORD_TABLE_LAYOUT` from `apps/app/src/lib/record-table-layout.ts`
is the shared compact, bordered-row preset. Configure page-specific columns,
selection, totals, and actions on top of it. Use the same ReUI DataGrid for
items, vouchers, parties, banking, stock, and other operational record lists.

Keep purpose-built `Table` compositions for editable voucher line items,
printed or preview documents, compact dashboard summaries, and report or
statutory aggregates with a fixed presentation; those are not record-list grids.

### 3.2 Table (Simple Read-Only)

**Component:** `Table` (packages/ui/components/ui/table.tsx)

- Use only when the region is intentionally static and does not need sorting,
  filtering, row actions, or pagination (for example, chart detail expansions,
  short dashboard summaries, and document previews).
- Use `DataGrid` for record lists and operational tie-outs, even when they are
  read-only.
- Keep formatting requirements specific to report and statutory output in
  their purpose-built compositions rather than forcing them into a record grid.

### 3.3 Card / CardPanel / CardHeader / CardTitle

**Component:** `Card` family (packages/ui/components/ui/card.tsx)

- Standard container for sections
- `CardPanel` for padded content
- `CardHeader` with title/description

---

## 4. Forms

### 4.1 FormKit (Standard Form)

**Package:** `@indisoftpro/form-kit`

```tsx
<Form onSubmit={handleSubmit}>
  <Field name="name">
    <FieldLabel>Party name</FieldLabel>
    <Input placeholder="Sharma Traders" required />
    <FieldDescription>As printed on the invoice.</FieldDescription>
    <FieldError>Party name is required.</FieldError>
  </Field>
  <Field name="role">
    <FieldLabel>Role</FieldLabel>
    <Select defaultValue="customer" items={roles}>
      <SelectTrigger>
        <SelectValue />
      </SelectTrigger>
      <SelectPopup>
        {roles.map((r) => (
          <SelectItem key={r.value} value={r.value}>
            {r.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  </Field>
</Form>
```

**Components:**

- `Form`, `Field`, `FieldLabel`, `FieldError`, `FieldDescription`
- Layout: `FormPage`, `FormSection`, `FormColumns`, `FormTabs`, `FieldGroup`, `InlineHelp`, `AdvancedOptions`, `ActionBar`
- Zod schema validation via `useForm` (react-hook-form)

### 4.2 Input Variants

- `Input` — text, email, search
- `NumberField` — stepper with decrement/increment
- `Combobox` — searchable selection for longer lists or items identified by name/code
- `Autocomplete` — free-text with suggestions
- `Select` — one choice from a short, fixed list
- `DatePicker` — custom dd/mm/yyyy (no native input)
- `Checkbox`, `Switch`, `RadioGroup`, `CheckboxGroup`
- `Textarea`, `OtpField`

All single-line inputs, selects, combobox triggers, and input groups use the
shared 36px (`h-9`) height, `rounded-md` radius, and standard text sizing.
Do not add per-field height, radius, or text-size classes; use the shared
component defaults. Reserve `className` overrides for exceptional state or
layout needs, not routine field sizing.

Use the shared `Input`, `Textarea`, `Select`, and `Combobox` components in
entry forms; do not build searchable menus from dropdown menus or native
inputs. Keep `DropdownMenu` for commands and actions, not value selection.

### 4.3 Semantic Color Roles

Use semantic tokens for meaning instead of raw palette utilities:

- Page surfaces and text: `background` / `foreground`, `card` /
  `card-foreground`, and `muted` / `muted-foreground`.
- Form controls: `input`, `border`, and `focus` for resting and focused
  states; `destructive` for invalid fields and validation messages.
- Status: `success`, `warning`, `info`, and `destructive` tokens, with their
  matching foreground tokens for readable text.
- Voucher paper: `paper`, `paper-foreground`, `paper-muted`, `paper-border`,
  and `paper-accent`. These document tokens intentionally remain light in dark
  mode so the printed-page preview keeps its paper appearance. The voucher
  sheet scopes shared surface, text, border, and input roles to those paper
  tokens so shared controls retain readable contrast in the preview.

Do not use a raw palette color to communicate validation, status, focus, or
surface hierarchy. Raw palette utilities are reserved for categorical
identity, and must include a matching `dark:` value.

### 4.4 Drawer (Create/Edit)

**Component:** `DashboardDrawer`
(`apps/app/src/components/shell/dashboard-drawer.tsx`), composed from `Drawer`
(`packages/ui/src/components/ui/drawer.tsx`)

```tsx
<Drawer>
  <DrawerTrigger render={<Button>New party</Button>} />
  <DrawerPopup showBar>
    <DrawerHeader>
      <DrawerTitle>New party</DrawerTitle>
    </DrawerHeader>
    <DrawerPanel>
      <Form>...</Form>
    </DrawerPanel>
    <DrawerFooter>
      <Button>Save</Button>
    </DrawerFooter>
  </DrawerPopup>
</Drawer>
```

- `showBar` for drag handle
- Create/edit drawers use the full dashboard content width; on desktop they begin after the current sidebar width, including the collapsed rail, and on mobile they use the full viewport.
- The app surface scales back while the drawer opens; the shared component keeps the drawer animation, focus trap, and close behavior consistent.
- Focus trap, ESC to close

### 4.5 Dialog (Confirm/Simple)

**Component:** `Dialog` (packages/ui/components/ui/dialog.tsx)

- Centered modal, `sm:max-w-sm` default
- `DialogTrigger` with `render={<Button />}`

### 4.6 Sheet (Details)

**Component:** `Sheet` (packages/ui/components/ui/sheet.tsx)

- Bottom sheet on mobile, side panel on desktop
- Used for document details, voucher preview

---

## 5. Document Page (Record Detail)

**Pattern:** `/[entity]/[id]` route

- **Header**: SceneHeader with entity icon, name, star, actions
- **Tabs**: Overview / Activity / Linked Documents / Attachments
- **Overview**: FormKit in read-only mode (Field with readOnly Input)
- **Activity**: DataGrid with audit-log rows (user, action, before/after, timestamp)
- **Linked Documents**: DataGrid of related vouchers, bills, allocations
- **Attachments**: Gallery view of files with upload/delete

---

## 6. Overlays & Feedback

### 6.1 Toast

**Component:** `toastManager` + `ToastProvider` (packages/ui/components/ui/toast.tsx)

```tsx
toastManager.add({ title: "Saved", description: "Party created." });
```

### 6.2 Tooltip

**Component:** `Tooltip` / `TooltipTrigger` / `TooltipPopup`

- Hover/focus, `TooltipPopup` content

### 6.3 Popover

**Component:** `Popover` / `PopoverTrigger` / `PopoverPopup`

- Click-triggered, `align="end"`, `className="w-80"`

### 6.4 Menu / Context Menu

**Component:** `Menu` / `MenuTrigger` / `MenuPopup` / `MenuItem` / `MenuSub` / `MenuSeparator`

- Row actions (Open, Duplicate, Cancel)
- Header actions (Export, Import, New)

### 6.5 Progress / Meter

- `Progress` — determinate bar (import progress)
- `Meter` — semi-circle (GST returns filed)

### 6.6 Skeleton

**Component:** `Skeleton` (packages/ui/components/ui/skeleton.tsx)

- Loading placeholders for cards, tables, lists

---

## 7. Icons

**Package:** `@indisoftpro/ui/components/ui/icons`

- **Stroke** → Hugeicons (`Stroke.*`): ActivityIcon, ChevronDownIcon, PlusIcon, etc.
- **Filled/Duotone** → Phosphor (`Fill.*`): SparklesIcon, LoaderIcon, CheckCircle2Icon, AlertTriangleIcon
- **Never** import `@hugeicons/*` or `@phosphor-icons/*` directly (lint rule: `no-direct-icon-imports`)
- Size: 20px default, `strokeWidth={1.5}` for 14px text density

---

## 8. Theming & Tokens

**File:** `packages/ui/src/styles/globals.css`

- **Colors**: CSS variables only — `--background`, `--foreground`, `--card`, `--border`, `--primary`, `--muted`, `--accent`, `--success`, `--warning`, `--destructive`, `--chart-1`..`--chart-5`, `--surface`, `--ai`, `--ai-surface`, `--highlight`, `--avatar`
- **Radius**: `--radius: 6px` → `rounded-lg` (6px), `rounded-md` (4px), `rounded-sm` (2px), `rounded-xs` (1px)
- **Controls**: 32px height (comfortable), 28px (compact)
- **Fonts**: Inter Variable, `font-sans`
- **Indian grouping**: `formatINR` / `formatINRCompact` from `@indisoftpro/i18n` (lakh/crore)
- **Dates**: ISO in storage, Asia/Kolkata, displayed dd/mm/yyyy

**Never** use hex, arbitrary px, or raw color values in components.

---

## 9. Accessibility

- Keyboard-only completion of every flow
- Visible focus (`focus-visible:ring-2 focus-visible:ring-ring`)
- Correct ARIA roles/labels (`aria-label`, `aria-labelledby`, `aria-describedby`)
- Color never the only signal (icons + text)
- axe-core clean on every route
- WCAG 2.2 AA target

---

## 10. Import Boundaries (Lint-Enforced)

| Library                   | Allowed In                                           |
| ------------------------- | ---------------------------------------------------- |
| `@tanstack/react-table`   | `packages/ui/components/data-grid` only              |
| `@tanstack/react-virtual` | `packages/ui/components/data-grid` only              |
| `react-hook-form`         | `packages/form-kit` only                             |
| `zod`                     | `packages/form-kit`, `packages/entities`, API routes |
| `recharts`                | `packages/ui/components/ui/chart` only               |
| `@hugeicons/*`            | `packages/ui/components/ui/icons.tsx` only           |
| `@phosphor-icons/*`       | `packages/ui/components/ui/icons.tsx` only           |
| `decimal.js`              | `packages/i18n`, `packages/tax`, `packages/kernel`   |

---

## 11. Entity-Driven UI (packages/entities)

Every entity definition drives:

- **List**: DataGrid with `list.defaultColumns`, `list.defaultSort`, `views`
- **Create/Edit**: FormKit from `form.sections` + `nestedForms`
- **Document Page**: Tabs from `views` keys (list, tree, board, gallery, report)
- **Search**: `search.fields` + fullText + transliteration
- **Permissions**: `permissions.*` checked on every mutation
- **Audit**: `audit.enabled` + `audit.sensitiveFields`
- **Quick Create**: `quickCreate.fields` for on-the-go creation
- **Duplicate Detection**: `duplicateDetection.fields` + fuzzy
- **Merge**: `merge.strategy` + `merge.previewRequired`

**Reference Entity:** Party (`packages/entities/src/party.ts`)

- List: DataGrid with saved views, tree (by customerCategory), board (by role)
- Create/Edit: Drawer + Page with nested forms (addresses, contacts, bankDetails)
- Document Page: Overview (read-only form), Activity (audit), Linked Documents, Attachments
