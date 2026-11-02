# 3-Layer Visual System (`docs/ui/LAYERS.md`)

Enforced by `docs/ui/DESIGN-CONTRACT.md` and machine checks `M1` / `M2` in `pnpm ui:lint`.

## Layer Definitions (V3 Single Design Law)

| Layer         | CSS Token                      | Utility Class                    | Hex / Value | Purpose                                                                                                                                                                                                                                                                                         |
| ------------- | ------------------------------ | -------------------------------- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **L0 Canvas** | `--nav-bg`, `--background`     | `bg-background`                  | `#0d1117`   | The deep dark navigation shell and the 6px canvas gutter (`--frame-gutter: 6px`) that surrounds the application.                                                                                                                                                                                |
| **L1 Frame**  | `--surface`, `--card`          | `bg-surface`, `bg-card`          | `#ffffff`   | The main inset white frame (`--radius-frame: 16px`, 1px hairline border `--border`). Every screen and section sits directly on L1. Form cards, data tables, charts, and stat strips have 1px hairline border and `--shadow-card`. Never nested inside another bordered container.               |
| **L2 Tint**   | `--surface-subdued`, `--muted` | `bg-surface-subdued`, `bg-muted` | `#f6f6f7`   | Neutral low-contrast background tint for control tracks and structure. Allowed ONLY for: table header rows (`<TableHeader className="bg-surface-subdued">`), hover/selected rows, segmented control tracks, input add-ons, code chips. **Never used as a panel header band or grey card fill.** |

## Strictly Forbidden (`M1` / `M2`)

1. **Grey-filled cards**: `--card` is `#ffffff`, never `bg-muted/30` or grey card fills.
2. **Grey panel header bands**: Section headings sit directly on L1 or inside a white container separated by a `1px` hairline (`border-b border-border`), never a grey header strip.
3. **Nested bordered containers**: A `[data-container]` or `[data-slot="panel"]` element may never appear inside another `[data-container]` or `[data-slot="panel"]`.
4. **Dashed borders**: `border-dashed` is forbidden in product UI (use solid `1px border-border` with subtle surface hover).
5. **Chunky / 3D Buttons**: `border-b-3`, `button-edge`, `button-border` are strictly banned. Primary CTA is a black capsule button (`rounded-full bg-primary text-primary-foreground px-4 h-8 sm:h-9 hover:bg-primary/90 font-medium text-xs sm:text-sm`).
6. **Monospace in Main UI**: Inter Variable exclusively. Monospace is forbidden in main application pages (`M1.no-font-mono`, `M2.no-mono-in-main`) and permitted only inside `<Code>` / `<CodeBlock>` for IRN, HMAC keys, and JSON.
