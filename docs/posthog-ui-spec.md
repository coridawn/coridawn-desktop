# Indisoftpro UI fidelity spec

Target style: PostHog observed UI (docs/reference/posthog/, 17 owner-supplied screenshots, 1920x1080). Colours sampled programmatically from the screenshots with Node + pngjs (python/pillow unavailable in this env — scripts/sample-colours.mjs, scripts/sample-semantic.mjs). PostHog name/logo/art is NOT used; layouts and patterns are re-implemented.

## Measurement method
- Each screenshot downscaled by sampling every 4th pixel; colours quantized to 16-step buckets; top clusters recorded.
- Semantic colours: canvas = dominant page background; card = centre sample; border = light grey cluster; text = dark cluster; muted = slate-grey cluster; orange/blue/purple/danger/success = maximised channel pixels per file; modal agreement across screenshots used as the token value.

## Colour tokens (Tailwind v4 @theme)

| Token | Measured value | Role |
|-------|---------------|------|
| --color-canvas | #f0f0f0 | page background (warm off-white greige); dominant cluster in every screenshot |
| --color-card | #ffffff | cards, panels, overlays |
| --color-border | #d0d0d0 | 1px card/input borders |
| --color-text | #131526 | body/heading text (dark slate) |
| --color-muted | #606080 | secondary text, labels, icons |
| --color-orange | #f55520 | accent: active tab underline, primary buttons, quick-start badge, links (observed range #e74600–#ffbb00) |
| --color-blue | #0252f8 | chart palette: primary line/area |
| --color-purple | #5a82fb | chart palette: secondary line/area (most violet-leaning measured blue-violet) |
| --color-success | #1fbe4b | positive deltas, NPS green bars |
| --color-warning | #ffbb00 | amber alerts, badges |
| --color-danger | #ff4b40 | destructive actions, selection-bar outline |

Semantic aliases: primary = orange; text-inverse = canvas; card-border = border.

## Typography
- Font family: Inter with system-ui fallback (`font-sans`). Note: font identity could not be verified from screenshots (no OCR/vision available); Inter is an engineering choice to confirm with the owner. Not a CA item.
- Body text: text-xs (PostHog/Quill density default)
- Labels/section headers: uppercase, tracking-tight, text-muted, text-[10px]-ish small caps style
- Numbers: tabular-nums font-numeric

## Radii
- Card/panel: small radius (rounded-md, 6px)
- Pill / segmented: rounded-full (9999px)
- Dropdown/popover: small radius

## Spacing & control heights
- Default control height: h-7 (28px) — Quill/PostHog default
- Small control height: h-6 (24px)
- Body text density: text-xs
- No shadows or almost none on cards; 1px border only

## Component patterns (observed)
- Chunky bottom-edge button: solid filled button with pronounced bottom border weight (orange primary)
- Pill filter button: rounded-full, leading icon + trailing chevron, muted when inactive
- Uppercase section label: small, uppercase, muted, tracking-wider
- Tabs: plain text, active tab in orange with orange underline (border-orange, 2px), 1px divider below tab strip
- KPI tile: label + large number + muted delta line ("vs. 0 prior"); empty copy "No data for this period"
- Chart card: title + dropdown chevron + interval select + "Open as insight" + three-dot menu; blue/purple palette, light grid, smooth line + soft area fill; "Sample data" badge when mocked
- Dashboard card meta line: small caps ("TRENDS * LAST 90 DAYS")
- Index table: small uppercase muted headers, checkbox column, two-line name cell, relative dates, row menu; selection bar in red outline
- Info banner: icon, orange links, action button, dismiss X
- Toast: bottom-right, progress bar, "View" action
- Setup-checklist popover: progress "1/16", grouped steps, struck-through done items

## Accounting mapping (P0 only needs names)
Product analytics → Reports; insights → saved reports; web analytics → Overview; quick start → Setup checklist; welcome → Home ("Ask Indisoft AI"); notebooks → Notes; right rail labels: Notes, Help, Activity, Comments.

## Font / unconfirmed items
- Font choice unconfirmed from screenshots (engineering choice: Inter).
- Exact pixel radii not measured; spec uses small radius (rounded-md) per description.

Status: AI-verified (measured from screenshots). Pending owner confirmation of font and orange accent shade within observed range.