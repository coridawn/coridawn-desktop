# UI requests

One line per thing a lane needs from the design system. Screens stay on the
nearest existing pattern until `docs/ui/PATTERNS.md` exports a replacement.

| Lane | Screen                  | Request                                                        | Now (nearest pattern)                                                                         |
| ---- | ----------------------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| B    | items, stock, party hub | `Field` (label + control + hint)                               | local `Field` in `modules/stock/items-screen.tsx`                                             |
| B    | item detail, party hub  | `StatStrip` / `Stat` (label + value tile)                      | local `Stat` in `modules/parties/party-profile.tsx` and `app/(shell)/items/[itemId]/page.tsx` |
| B    | party hub               | `Detail` (inline label/value pair)                             | local `Detail` in `modules/parties/party-profile.tsx`                                         |
| B    | items, stock, parties   | `DataToolbar` (search + segmented filter + one primary action) | hand-built row of `Button` links plus a GET form                                              |
| B    | items, stock, parties   | `FormSection` (fieldset grouping inside a dialog)              | plain `fieldset` + `legend`                                                                   |
| B    | stock overview          | `CalloutBanner` (state-coloured reconcile notice)              | hand-built div with `text-success` / `text-warning-foreground`                                |
| B    | items, stock, parties   | `EmptyState` for a filtered-but-empty list                     | `EmptyScene` only exists for a whole scene                                                    |
| A/C  | transactions, reports   | `MoneyFilterRow` for as-of + period pickers                    | `Button` link groups                                                                          |

Pending once patterns land: Lane B screens (`modules/stock/*`, `modules/parties/*`)
need a pass to delete the local `Field`/`Stat`/`Detail` helpers and take the
exported ones. Data contracts, props and services are already final.

| ui (packages/ui) | everywhere | `DataGrid` forwards a ref its render function never accepts, so `DataGridRef` (`refresh`, `getTable`, `getSelectedRows`) is always null and React logs a dev-only warning | drop the `forwardRef` or add the `ref` parameter |

| D | assistant, saved reports | the shell `AiPanel` should render the real assistant (same screen as `/assistant`) instead of the static placeholder; needs an `AssistantChat` component with a compact prop | static `components/shell/ai-panel.tsx` |
| D | portfolio, saved reports | `StatStrip` for combined totals and a `Document` print layout | four local `Total` cards; `ReportDocument` in `modules/ai/report-document.tsx` |
