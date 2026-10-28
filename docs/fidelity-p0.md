# P0 gallery fidelity check

Command: `ENABLE_DEV_UI=1 pnpm --filter @indisoftpro/app start` then `node apps/app/scripts/gallery-screenshot.mjs <outDir>` (1600x900 viewport; viewport, full-page, dialog and command captures). Compared visually against `docs/reference/posthog/` 121 (form + chunky button), 127 (sidebar, cards), 133 (settings cards), 136 (tabs, filters, KPI row, stacked bar), 140 (index table, segmented control).

Status: AI-verified (agent visual review; no pixel-diff tooling, since the reference screens are different content).

## Matches

- Canvas `#f3f4f0` with white 1px-bordered cards, 6px radius, no heavy shadow (127/133).
- Sidebar on canvas, selected row `#e5e7df` soft fill, uppercase section labels, Ctrl K kbd (127/140).
- Chunky button: white, 1px border, thick amber bottom edge (121 "Create organization", 140 "New action").
- Filled orange primary with darker bottom edge (136 "Stop").
- Orange underline tab + orange active label (136 "Results").
- Segmented control with amber-ringed active segment (140 "All actions / My actions").
- Pill filters with leading icon / chevron (136 filter row; reference uses 6px radius, pills are per the P0 brief).
- Uppercase bold table headers on white table, row dividers, row "…" menu (140).
- KPI tiles: uppercase label, large tabular number, muted sub-line (136); stacked bar in green/amber/blue (136).
- Orange switch "on" state and checkbox (136 "Count each person once").

## Deltas (accepted or follow-up)

1. Inputs rendered on canvas grey instead of white (coss uses `bg-background`) — **fixed** in this phase (inputs → `bg-card`).
2. Info alert is blue-tinted; reference banners are white with a border. Gallery switched to the default alert; `info` variant kept for later use.
3. Body text is 14px; reference density is closer to 13–14px. Acceptable; revisit with real screens.
4. Font is Inter (engineering choice); the reference face is not identifiable from screenshots. Owner to confirm.
5. Charts are placeholders (stacked bar + legend); real chart component comes with Reports.

## Owner feedback round (2026-10-25)

Reference: owner's dashboard-list screenshot (1024x576), sampled exactly, plus a PNG-wide amber histogram of 121–141.

- Tab underline in the new reference is exactly `#f54e00` (63 px) — unchanged.
- The CTA ("New dashboard") is white with a `#b17816` border and `#eb9d2a` bottom edge (exact counts across PNGs: `#eb9d2a` 17.6k, `#b17816` 4.9k). **Changed:** `Button` default is now this amber CTA; the filled orange moved to `variant="solid"`.
- Secondary buttons ("Quick start", "Pinned", "Tags") are transparent with a grey border and grey 3 px bottom edge. **Changed:** `chunky` now uses `border-b-input` instead of amber.
- Stacked-bar amber in 136/137 is `#ffa100` (24k px). **Changed:** `--chart-4`.
- Font: the previous `--font-sans: 'Inter'` did not match the self-hosted family name (`Inter Variable`), so pages fell back to Arial. **Fixed** with the owner-approved stack (Inter first).
- Residual: secondary bottom edge in the reference is a slightly darker grey (~`#d0cfcf`) than `--input`; within tolerance.
