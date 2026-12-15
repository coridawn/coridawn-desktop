# Coridawn UI Rules

## Rule 4 — Canonical DataGrid & Table Usage

- Always use `@coridawn/ui`'s unified `DataGrid` (`@coridawn/ui/components/data-grid`) with `features={{ ... }}` for any dynamic list, register, report, or editable grid; use lightweight `Table` (`@coridawn/ui/components/ui/table`) only for static summary or print tables (`< 10` fixed rows with no sorting, filtering, resizing, or pinning).
- Never build bespoke `<table>` wrappers or separate DataGrid shells per screen for inline editing, saved views, column resizing, sticky pinning, grouping, or custom pagination.
- Always declare `reference` on foreign-key / entity-link columns (`stock_item`, `party`, `voucher`, `warehouse`, `ledger`, `cost_centre`, `profit_centre`, `purchase_order`, `gst_return`) so users get consistent 1-click record navigation and hover route prefetching.
- Always pass a `cache` config with `resourceKey` and `tenantKey` for server-fetched grids, and call `invalidateGridResource("<resource>")` after every create, update, post, delete, or import mutation.
- Keep zero raw palette or arbitrary bracket CSS classes in UI code; use `.cd-grid-*` and semantic OKLCH design tokens from `packages/ui/src/styles/globals.css`.
