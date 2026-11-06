# DataGrid — Reusable Table Primitive

> UX2 — Production-grade table component in `packages/ui`. Built on TanStack Table v8 (headless) + coss Table (styled primitives). Single source for all data tables in Indisoftpro.

## Installation

No extra setup needed. The DataGrid is exported from `@indisoftpro/ui/components/ui/data-grid`.

## Quick Start

```tsx
import { DataGrid } from "@indisoftpro/ui/components/ui/data-grid";
import type { DataGridColumnDef } from "@indisoftpro/ui/components/data-grid/types";

interface Invoice {
  id: string;
  number: string;
  party: string;
  date: string;
  amount: string;
  status: "draft" | "posted" | "cancelled";
}

const columns: DataGridColumnDef<Invoice>[] = [
  {
    accessorKey: "number",
    header: "Number",
    dataType: "documentNumber",
    label: "Invoice number",
  },
  {
    accessorKey: "party",
    header: "Party",
    dataType: "party",
    label: "Customer",
  },
  {
    accessorKey: "date",
    header: "Date",
    dataType: "date",
    label: "Invoice date",
  },
  {
    accessorKey: "amount",
    header: "Amount",
    dataType: "currency",
    label: "Total",
    rightAlign: true,
    tabularNums: true,
    cell: ({ getValue }) => {
      const value = getValue() as string;
      return `₹${value}`;
    },
  },
  {
    accessorKey: "status",
    header: "Status",
    dataType: "status",
    label: "Status",
    statusVariants: {
      draft: "secondary",
      posted: "success",
      cancelled: "destructive",
    },
  },
];

function InvoiceList({ invoices }: { invoices: Invoice[] }) {
  return (
    <DataGrid
      data={invoices}
      columns={columns}
      ariaLabel="Sales invoices"
      enableGlobalSearch
      enableColumnVisibility
      enableExport
      exportFileName="invoices"
      showTotalCount
    />
  );
}
```

## API

### Props

| Prop                     | Type                         | Default         | Description                       |
| ------------------------ | ---------------------------- | --------------- | --------------------------------- |
| `data`                   | `TData[]`                    | (required)      | Row data array                    |
| `columns`                | `DataGridColumnDef<TData>[]` | (required)      | Column definitions                |
| `loading`                | `boolean`                    | `false`         | Show loading skeleton             |
| `loadingRows`            | `number`                     | `8`             | Number of skeleton rows           |
| `error`                  | `string \| null`             | `null`          | Error message to display          |
| `onRetry`                | `() => void`                 | —               | Retry button handler              |
| `forbidden`              | `boolean`                    | `false`         | Show 403 state                    |
| `offline`                | `boolean`                    | `false`         | Show offline state                |
| `enableRowSelection`     | `boolean`                    | `false`         | Enable checkbox selection         |
| `enableMultiSort`        | `boolean`                    | `false`         | Allow sorting by multiple columns |
| `enablePagination`       | `boolean`                    | `true`          | Show pagination controls          |
| `manualPagination`       | `boolean`                    | `false`         | Server-side pagination mode       |
| `rowCount`               | `number`                     | —               | Total rows (server-side)          |
| `enableGlobalSearch`     | `boolean`                    | `false`         | Show search input                 |
| `enableColumnVisibility` | `boolean`                    | `false`         | Show column chooser               |
| `enableExport`           | `boolean`                    | `false`         | Show CSV export button            |
| `exportFileName`         | `string`                     | `"export"`      | CSV file name prefix              |
| `density`                | `"comfortable" \| "compact"` | `"comfortable"` | Row height preset                 |
| `onDensityChange`        | `(d) => void`                | —               | Density change handler            |
| `emptyContent`           | `ReactNode`                  | —               | Custom empty state                |
| `enableStickyHeader`     | `boolean`                    | `true`          | Pin header on scroll              |
| `showToolbar`            | `boolean`                    | `true`          | Show toolbar                      |
| `showPagination`         | `boolean`                    | `true`          | Show pagination bar               |
| `renderRowActions`       | `(row) => ReactNode`         | —               | Per-row action buttons            |
| `renderBulkActions`      | `(rows) => ReactNode`        | —               | Bulk action bar                   |
| `ariaLabel`              | `string`                     | —               | Table accessibility label         |
| `showTotalCount`         | `boolean`                    | `false`         | Show row count                    |

### Column Definition

Each column extends TanStack's `ColumnDef` with accounting metadata:

| Field             | Type                           | Description                                                                                                               |
| ----------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `label`           | `string`                       | Human-readable header and filter label                                                                                    |
| `dataType`        | `ColumnDataType`               | Determines filter operators: `text`, `number`, `date`, `currency`, `status`, `enum`, `boolean`, `documentNumber`, `party` |
| `rightAlign`      | `boolean`                      | Right-align cell content (for numbers)                                                                                    |
| `tabularNums`     | `boolean`                      | Apply `tabular-nums` font feature                                                                                         |
| `hiddenByDefault` | `boolean`                      | Start hidden                                                                                                              |
| `filterable`      | `boolean`                      | Enable column filter                                                                                                      |
| `sortable`        | `boolean`                      | Enable sorting                                                                                                            |
| `statusVariants`  | `Record<string, BadgeVariant>` | Map status values to badge colors                                                                                         |
| `currencySymbol`  | `string`                       | Currency prefix (e.g., `₹`)                                                                                               |
| `enumValues`      | `{ value, label }[]`           | Allowed values for enum columns                                                                                           |

## Accounting Semantics

### Numeric Columns

- Right-aligned with `text-right`
- Tabular numerals via `tabular-nums` for aligned digits
- Indian number grouping: `18,45,000.00` (lakh), `1,84,50,000.00` (crore)
- Currency prefix `₹` with two decimal places
- **No floats** — all amounts are decimal strings from the server
- **No accounting math in the UI** — totals come from the server

### Date Display

- Dates displayed as `dd/mm/yyyy` in the cell renderer
- ISO format in storage and data model

### Status Badges

- Use `statusVariants` to map values to badge colors
- Never colour-only — always pair colour with text

### Document Numbers

- Use `dataType: "documentNumber"` for invoice/voucher references
- Supports contains, equals, startsWith filters

## CSV Export

The export button produces a CSV file with:

- Formula injection protection (values starting with `=`, `+`, `-`, `@` are prefixed with `'`)
- Proper quoting for fields containing commas, quotes, or newlines
- Only filtered/visible data is exported

## Keyboard Navigation

| Key                         | Action                            |
| --------------------------- | --------------------------------- |
| `Click` header              | Toggle sort                       |
| `Enter` / `Space` on header | Toggle sort (keyboard focus)      |
| `Tab`                       | Move between interactive elements |

## Accessibility

- Semantic `<table>` element with proper `<thead>`, `<tbody>`, `<tr>`, `<th>`, `<td>`
- `role="region"` and `aria-label` on the container
- Sort indicators are visible (not colour-only)
- Pagination buttons have `aria-label`
- Loading state uses `Skeleton` components
- Empty state has descriptive text

## States

| State         | Trigger             | UI                                |
| ------------- | ------------------- | --------------------------------- |
| **Loading**   | `loading={true}`    | Skeleton rows with shimmer        |
| **Empty**     | `data.length === 0` | Icon + message, filter-aware      |
| **Error**     | `error="message"`   | Alert + retry button              |
| **Forbidden** | `forbidden={true}`  | Lock icon + access denied message |
| **Offline**   | `offline={true}`    | Icon + offline message            |

## Performance

- Client-side pagination for datasets up to ~1,000 rows
- Server-side pagination (`manualPagination`) for larger datasets
- Virtualization available via `@tanstack/react-virtual` (add when measured dataset exceeds budget)
- `flexRender` renders only visible cells

## Migration from Raw coss Table

**Before:**

```tsx
<Table>
  <TableHeader>
    <TableRow>
      <TableHead>Name</TableHead>
      <TableHead>Amount</TableHead>
    </TableRow>
  </TableHeader>
  <TableBody>
    {data.map((row) => (
      <TableRow key={row.id}>
        <TableCell>{row.name}</TableCell>
        <TableCell>{row.amount}</TableCell>
      </TableRow>
    ))}
  </TableBody>
</Table>
```

**After:**

```tsx
<DataGrid
  data={data}
  columns={[
    { accessorKey: "name", header: "Name" },
    {
      accessorKey: "amount",
      header: "Amount",
      rightAlign: true,
      tabularNums: true,
    },
  ]}
  enablePagination={false}
  showToolbar={false}
/>
```

## Dependencies

- `@tanstack/react-table@8.21.3` — headless table logic
- `@tanstack/react-virtual@3.14.23` — virtualization (available, not used by default)
- coss Table primitives — styled markup

## Files

| File                                                   | Purpose          |
| ------------------------------------------------------ | ---------------- |
| `packages/ui/src/components/ui/data-grid.tsx`          | Main component   |
| `packages/ui/src/components/data-grid/types.ts`        | Type definitions |
| `packages/ui/src/components/data-grid/filter-utils.ts` | Filter utilities |
| `packages/ui/src/components/data-grid/export.ts`       | CSV export       |
| `packages/ui/src/tests/data-grid/filter-utils.test.ts` | Filter tests     |
| `packages/ui/src/tests/data-grid/export.test.ts`       | Export tests     |
