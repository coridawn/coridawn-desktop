# 3-Layer Visual System (`docs/ui/LAYERS.md`)

Enforced by `U1` and machine checks `M1` / `M2` in `pnpm ui:lint`.

## Layer Definitions

| Layer | CSS Token | Utility Class | Hex / Value | Purpose |
|---|---|---|---|---|
| **L0 Canvas** | `--background` | `bg-background` | `#f3f4f0` (`--color-posthog-3000-50`) | Outer app shell behind the sidebar and the thin `4px` gutter around the main inset frame. |
| **L1 Frame** | `--surface` | `bg-surface` | `#ffffff` (`--color-white`) | The main inset frame (`8px` radius `--radius-frame`, `1px` border `--border`). Every screen and section sits directly on L1 with no extra background fill and no extra border, separated by `24px` spacing and `1px` hairlines (`border-border`). |
| **Bordered Container (on L1)** | `--card` / `--container` | `bg-card border border-border rounded-md` (`[data-container]`) | Fill `#ffffff`, border `1px solid #e5e7df`, radius `6px` (`--radius`) | Allowed ONLY for: `DataTable` / data grids, charts (`ChartPanel`), KPI stat strips (`StatStrip`), entry forms requiring a boundary, popovers, dialogs, and sheets. **Never contains another bordered container (`[data-container]` or `[data-slot="panel"]`).** |
| **L2 Tint** | `--muted` / `--tint` | `bg-muted` / `bg-tint` | `color-mix(in srgb, #e5e7df 55%, transparent)` | Allowed ONLY for: sticky table header rows (`thead`), selected/hover table rows, active sidebar nav item, input add-ons, `<Kbd>` / `<Code>` chips, and segmented-control tracks. **Never used as a card fill or panel header band.** |

## Strictly Forbidden (`U1` / `M1` / `M2`)

1. **Grey-filled cards**: `--card` is `#ffffff`, never `--color-gray-100` or `bg-muted/30`.
2. **Grey panel header bands**: Section headings sit directly on L1 or inside a white container separated by a `1px` hairline (`border-b border-border`), never a grey header strip.
3. **Nested bordered containers**: A `[data-container]` or `[data-slot="panel"]` element may never appear inside another `[data-container]` or `[data-slot="panel"]`.
4. **Dashed borders**: `border-dashed` is forbidden everywhere in product UI (including empty states and upload zones; use solid `1px border-border` with `bg-tint` on hover/drag).
5. **Box shadows on L1 content**: Shadows are reserved for floating overlays (`Popover`, `Menu`, `Dialog`, `Sheet`, `Toast`) and the 3D button bottom-edge token (`--button-edge`).
