# Indisoftpro UI fidelity spec

Target: the observed UI in `docs/reference/posthog/` (21 owner-supplied screenshots, `Screenshot (121).png` … `Screenshot (141).png`, 1920x1080; 136–141 are video stills with a grey letterbox). The reference product's name, logo, mascot and illustrations are **not** used anywhere in Indisoftpro; only layout patterns and measured tokens are re-implemented.

Status: **AI-verified** (programmatic sampling + visual review by the engineering agent). Owner confirmation pending for font and accent shade (see "Open").

## Method
- `pnpm sample:colours` (`scripts/sample-exact.mjs`, Node + pngjs): exact per-pixel counts, **no quantisation** (the earlier 16-step bucket sampler produced off-palette values such as `#f0f0f0`/`#d0d0d0`; those are superseded).
- Neutrals = most frequent exact colours (average share per image). Accents = most frequent saturated pixels (S > 0.45, V > 0.45) per hue bin. Muted text = most frequent mid-grey (70–175, chroma ≤ 24), excluding the video letterbox grey `#91908f`.
- Browser chrome (`#020412`, dark wallpaper) and screen-recording overlays are excluded.
- Visual review at 1600 px of 121, 127, 133, 136, 140 for patterns.

## Colour tokens
Defined once in `packages/ui/src/styles/globals.css` (`:root`), exposed as Tailwind utilities (`bg-background`, `text-muted-foreground`, `border-b-button-edge`, …). Components never use hex.

| Token (CSS var) | Value | Evidence | Role |
|---|---|---|---|
| `--background` (canvas) | `#f3f4f0` | 22.3 % avg share, #2 colour overall | page canvas, sidebar |
| `--card`, `--popover` | `#ffffff` | 29.0 % avg share | cards, tables, overlays |
| `--muted`, `--accent`, `--secondary`, `--sidebar-accent` | `#e5e7df` | 6.7 % | selected nav row, hover, segmented track |
| `--border` | `#dbded4` | most frequent 1 px line colour | card/table borders |
| `--input` | `#d9dbd4` | input outlines | inputs, outline buttons |
| `--foreground` (text) | `#131526` | 1.2 %, darkest UI text | body + headings |
| `--muted-foreground` | `#666666` | top mid-grey (x16.5k) | secondary text, labels |
| `--primary` (orange accent) | `#f54e00` | orange bin x7.5k (links, active tab, "Stop") | primary button, active tab, links, switch |
| `--button-edge` | `#eb9d2a` | orange bin x17.6k (chunky button bottom edge, active segment) | chunky edge, active segment ring |
| `--primary-edge` | `color-mix(primary 72 %, black)` | derived | bottom edge of filled primary button |
| `--warning` | `#f7a501` | amber bin | warnings, "Dismissed"/"Passives" bars |
| `--success` | `#228500` | green bin x15.8k | positive values, promoters |
| `--destructive` (danger) | `#f54e4b` | red bin | errors, detractors, destructive |
| `--info` / `--chart-1` (blue) | `#1d4aff` | blue bin (also `#0b3fff`) | chart primary, info |
| `--chart-2` (purple) | `#a135fc` | violet bin x3.9k | chart secondary |
| `--chart-3` (purple 2) | `#8a57bd` | violet bin x2.3k | chart tertiary |
| `--chart-4` / `--chart-5` | `#f7a501` / `#228500` | amber / green bins | chart extras |

`*-foreground` variants for warning/destructive/info are `color-mix` darkenings of the base token for text-on-tint contrast (derived, not sampled).

## Typography
- `font-sans`: **Inter Variable** (`@fontsource-variable/inter`, self-hosted, no network) — closest open font to the observed neo-grotesque UI face. Engineering choice; not a pixel-verified identification.
- `font-mono`: system monospace stack (`ui-monospace, SFMono-Regular, Menlo, Consolas`).
- Base size `text-sm` (14 px) on desktop; table headers, section labels and meta lines `text-xs` uppercase `tracking-wide font-semibold`.
- Numbers: `tabular-nums` for money columns.

## Radii
- `--radius: 0.375rem` (6 px) → `rounded-lg` = 6 px (cards, buttons, inputs), `rounded-md` ≈ 5 px, `rounded-sm` ≈ 4 px (badges).
- Pill filters: `rounded-full`.

## Spacing and control heights
- Tailwind default 4 px scale.
- Controls: `--control-h: 2rem` (32 px, coss `sm:h-8` default), `--control-h-sm: 1.75rem` (28 px, `size="sm"`). Matches search/filter/button heights measured in 136/140 after DPI normalisation.
- Sidebar width 16 rem; nav rows 32 px; page gutter `p-6`; card padding `p-4`–`p-6`.
- Cards: 1 px border, at most `shadow-xs`.

## Component patterns → implementation
| Pattern (reference) | Implementation |
|---|---|
| Chunky bottom-edge button ("Create organization", "New action") | `Button variant="chunky"`: card bg, `border-b-3 border-b-button-edge`, presses down 1 px |
| Filled primary ("Stop") | `Button` default: orange bg, `border-b-3 border-b-primary-edge` |
| Pill filter ("Last 90 days", "Filter by response") | `Button variant="pill" size="sm"`; `aria-pressed` → edge-coloured outline |
| Segmented control (Apps/Files/Chat, All/My actions) | `Tabs`/`SegmentedControl`: `bg-muted` track, active surface `ring-button-edge` |
| Orange tab underline ("Results") | `TabsList variant="underline"`: 2 px `bg-primary` indicator + `text-primary` active label |
| Uppercase section label ("STARTED", "PROJECT") | `SectionLabel`, `SidebarGroupLabel` |
| Index table (uppercase headers, white rows) | `Table` (`TableHead` uppercase `text-xs font-semibold`) inside `Card` |
| KPI tile (label / big number / sub-line) | `Card` + `SectionLabel` + `text-2xl tabular-nums` |
| Stacked bar / meter | `Meter`, chart tokens |
| Info banner with link + action + dismiss | `Alert` |
| Toast bottom-right | `Toast` |
| ⌘K search | `Command` + `Kbd` |

## Accounting mapping
Product analytics → Reports; insights → saved reports; web analytics → Overview; quick start → Setup checklist; welcome → Home; notebooks → Notes.

## Open (owner)
- Confirm Inter as the product font.
- Confirm `#f54e00` as the single orange accent (observed range `#f54e00`–`#ffa100`).
