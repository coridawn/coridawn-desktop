# Coridawn UI Surfaces & Detail Layout Standard

These seven rules are binding across `apps/app` and `packages/ui`, inspired by Shopify Polaris 2.0's calm, single-container architecture while preserving Coridawn's warm stone canvas, crisp borders, and brand tokens.

## Binding Rules

### (a) One Surface per section — never nest Surfaces

- Section titles, descriptions, and section-level actions sit directly on the page canvas (`bg-page-bg`).
- The content below a section header is wrapped in **one** `<Surface>` (`border border-border rounded-xl bg-card`).
- Inner grouping inside a `<Surface>` uses hairline dividers (`divide-y divide-border` / `border-t border-border`) or whitespace (`gap-*`), **never** another bordered, rounded, or shadowed container.
- `<Surface>` sets `data-surface="true"` and throws in non-production builds if mounted inside another `<Surface>`.
- Enforced statically via `coridawn/no-nested-surface`.

### (b) Edge-to-edge tables inside a Surface

- Tables inside `<Surface padding="none">` use `<SurfaceTable>` and bleed cleanly to the Surface edge.
- `<SurfaceTable>` suppresses any inner `<DataGridContainer>` border, border-radius, and elevation shadow (`shadow-container`).
- Table headers use a subtle secondary tint (`bg-surface-secondary`) and hairline row dividers (`divide-y divide-border`), with no double borders.
- Tables with `<= 6` columns hide low-priority columns (`meta.priority = "low" | "medium"`) cleanly via `SurfaceTable` responsive column visibility rather than introducing inner horizontal scrollbars when space narrows (e.g. when the Copilot panel opens).

### (c) Borderless key-value summaries

- Account summaries, valuation summaries, custom field lists, and totals use `<KeyValueList>`.
- Each row is borderless inside the parent `<Surface>`: label on the left, optional muted context in the middle, tabular value on the right, separated by hairline dividers.
- Totals sit below a `border-t border-border` rule in bold tabular typography.

### (d) Flat Right Rail

- Right-hand inspector rails contain `<RailSection>` blocks directly on the page canvas separated by subtle hairline dividers (`divide-y divide-border`) and generous spacing (`py-5`).
- Rail captions use small muted text (`text-xs font-medium text-muted-foreground`) with no outer card border.
- Only a primary call-to-action button (e.g. `Create PO`) or contextual action control may be a raised surface inside the rail.

### (e) Capped Page Header Status Chips (<= 3)

- `<PageHeader>` and `<SceneHeader>` display at most **3 status chips** inline beside the page title (`chips` prop or explicit capped list).
- Secondary statutory/compliance badges belong in the right rail's `<RailSection>` or an overflow menu rather than cluttering the header.
- Sticky `<FrameHeader>` action clusters use `min-h-top-bar` with vertical breathing room (`py-1.5`) so buttons never clip at the top viewport edge when scrolled.

### (f) Conditional Pagination

- `<DataGridPagination>` and its `"Rows per page"` selector render **only** when `recordCount` exceeds the smallest configured page size (default `5`).
- Single-row and short tables render cleanly without redundant pagination chrome.

### (g) Domain Formatting & Column Behavior

- **Money**: Always formatted through the shared `<Money>` component or `@coridawn/i18n` `formatINR`.
- **Quantities**: Formatted to the unit's `decimalPlaces` via `<Quantity decimals={...} unit={...} />` and `formatQuantityValue` (units with `0` decimals such as `Nos`, `pcs`, `Box` never display `.0000`).
- **Identifiers & Amounts**: Voucher numbers, GSTINs, SKUs, and monetary/quantity columns use `whitespace-nowrap tabular-nums` and auto-size cleanly without clipping.
- **Long Names & Notes**: Item descriptions and godown/ledger names use plain typography (never input-like boxed spans) and `<MiddleTruncate>` when space is tight, exposing the full value on hover (`title`) and keyboard focus (`tabIndex={0}`).
- **Bottom Bar Clearance**: Scrollable page containers include `pb-copilot-clearance` (`--copilot-bar-clearance`) whenever the floating Copilot dock is visible so content at the bottom is never covered.
- **Detail Reflow**: `<DetailPage>` uses a container query (`@detail-split/detail`, `960px` of container width) so the right rail drops cleanly below the main column whenever the workspace narrows (e.g. Copilot split-pane open at `1024px`).
