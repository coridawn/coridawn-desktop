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

| Token (CSS var)                                          | Value                              | Evidence                                                                    | Role                                         |
| -------------------------------------------------------- | ---------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------- |
| `--background` (canvas)                                  | `#f3f4f0`                          | 22.3 % avg share, #2 colour overall                                         | page canvas, sidebar                         |
| `--surface` (main panel)                                 | `color-mix(card 74 %, background)` | derived (owner request 2026-10-27)                                          | inset main panel over the darker canvas      |
| `--card`, `--popover`                                    | `#ffffff`                          | 29.0 % avg share                                                            | cards, tables, overlays                      |
| `--muted`, `--accent`, `--secondary`, `--sidebar-accent` | `#e5e7df`                          | 6.7 %                                                                       | selected nav row, hover, segmented track     |
| `--border`                                               | `#dbded4`                          | most frequent 1 px line colour                                              | card/table borders                           |
| `--input`                                                | `#d9dbd4`                          | input outlines                                                              | inputs, outline buttons                      |
| `--foreground` (text)                                    | `#131526`                          | 1.2 %, darkest UI text                                                      | body + headings                              |
| `--muted-foreground`                                     | `#666666`                          | top mid-grey (x16.5k)                                                       | secondary text, labels                       |
| `--primary` (orange accent)                              | `#f54e00`                          | orange bin x7.5k (links, active tab, "Stop")                                | primary button, active tab, links, switch    |
| `--button-edge`                                          | `#eb9d2a`                          | exact x17.6k (primary CTA bottom edge, active segment)                      | primary CTA bottom edge, active segment ring |
| `--button-border`                                        | `#b17816`                          | exact x4.9k (primary CTA 1px border; owner dashboard screenshot 2026-10-25) | primary CTA border                           |
| `--primary-edge`                                         | `color-mix(primary 72 %, black)`   | derived                                                                     | bottom edge of filled primary button         |
| `--warning`                                              | `#f7a501`                          | amber bin                                                                   | warnings, "Dismissed"/"Passives" bars        |
| `--success`                                              | `#228500`                          | green bin x15.8k                                                            | positive values, promoters                   |
| `--destructive` (danger)                                 | `#f54e4b`                          | red bin                                                                     | errors, detractors, destructive              |
| `--info` / `--chart-1` (blue)                            | `#1d4aff`                          | blue bin (also `#0b3fff`)                                                   | chart primary, info                          |
| `--chart-2` (purple)                                     | `#a135fc`                          | violet bin x3.9k                                                            | chart secondary                              |
| `--chart-3` (purple 2)                                   | `#8a57bd`                          | violet bin x2.3k                                                            | chart tertiary                               |
| `--chart-4` / `--chart-5`                                | `#ffa100` / `#228500`              | exact x24k (stacked bar, 136/137) / green                                   | chart amber / green                          |

`*-foreground` variants for warning/destructive/info are `color-mix` darkenings of the base token for text-on-tint contrast (derived, not sampled).

## Typography

- `font-sans`: **Inter Variable** (`@fontsource-variable/inter`, self-hosted) — confirmed by owner 2026-10-25. Stack: `"Inter Variable", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Helvetica, Arial, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol"` (the reference app's stack minus its proprietary brand face and the flag-emoji polyfill; Inter kept first so it stays the primary face). Devanagari falls back to the OS font (Nirmala UI / Noto).
- `font-mono`: system monospace stack (`ui-monospace, SFMono-Regular, Menlo, Consolas`).
- Base size `text-sm` (14 px) on desktop; table headers, section labels and meta lines `text-xs` uppercase `tracking-wide font-semibold`.
- Numbers: `tabular-nums` for money columns.

## Radii

- `--radius: 0.375rem` (6 px) → `rounded-lg` = 6 px (cards, buttons, inputs), `rounded-md` ≈ 5 px, `rounded-sm` ≈ 4 px (badges).
- Pill filters: `rounded-full`.

## Spacing and control heights

- Tailwind default 4 px scale.
- Controls: `--control-h: 2rem` (32 px, coss `sm:h-8` default), `--control-h-sm: 1.75rem` (28 px, `size="sm"`). Matches search/filter/button heights measured in 136/140 after DPI normalisation.
- Sidebar width 16 rem (256 px) by default; resizable 200–480 px per docked side, persisted in `localStorage` (`indisoftpro:sidebar-width:<side>`); double-click or Enter/Space on the resize handle collapses to the 3 rem icon rail (also `Ctrl/Cmd+B`); nav 32 px rows; page gutter `p-6`; card padding `p-4`–`p-6`.
- Main content sits in an inset panel: `p-2` gap from the darker canvas, `rounded-lg`, 1 px border, `bg-surface`, `shadow-xs/5`, and its own scroll area.
- Cards: 1 px border, at most `shadow-xs`.

## Component patterns → implementation

| Pattern (reference)                                                        | Implementation                                                                                                                                                 |
| -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primary CTA ("New dashboard", "Create organization", "New action")         | `Button` (default): card bg, `border-button-border`, `border-b-3 border-b-button-edge`, presses down 1 px                                                      |
| Secondary ("Quick start", "Pinned", "Tags")                                | `Button variant="chunky"`: transparent, `border-input` with a 3 px `border-b-input` edge                                                                       |
| Filled orange (rare, e.g. 136 "Stop")                                      | `Button variant="solid"`: `bg-primary`, darker bottom edge                                                                                                     |
| Filled primary ("Stop")                                                    | `Button` default: orange bg, `border-b-3 border-b-primary-edge`                                                                                                |
| Pill filter ("Last 90 days", "Filter by response")                         | `Button variant="pill" size="sm"`; `aria-pressed` → edge-coloured outline                                                                                      |
| Segmented control (Apps/Files/Chat, All/My actions)                        | `Tabs`/`SegmentedControl`: `bg-muted` track, active surface `ring-button-edge`                                                                                 |
| Orange tab underline ("Results")                                           | `TabsList variant="underline"`: 2 px `bg-primary` indicator + `text-primary` active label                                                                      |
| Uppercase section label ("STARTED", "PROJECT")                             | `SectionLabel`, `SidebarGroupLabel`                                                                                                                            |
| Index table (uppercase headers, white rows)                                | `Table` (`TableHead` uppercase `text-xs font-semibold`) inside `Card`                                                                                          |
| KPI tile (label / big number / sub-line)                                   | `Card` + `SectionLabel` + `text-2xl tabular-nums`                                                                                                              |
| Stacked bar / meter                                                        | `Meter`, chart tokens                                                                                                                                          |
| Info banner with link + action + dismiss                                   | `Alert`                                                                                                                                                        |
| Toast bottom-right                                                         | `Toast`                                                                                                                                                        |
| ⌘K search (grouped results, category column, AI fallback, keyboard footer) | `Command` + `Kbd`; `CommandDialog` with grouped `CommandGroup`s and `CommandFooter`                                                                            |
| Resizable / collapsible rail                                               | `Sidebar` `collapsible="icon"`: drag or arrow keys on the `role="separator"` handle, double-click to collapse, explicit Collapse/Expand row in `SidebarFooter` |
| Inset main panel over a darker canvas                                      | `SidebarInset` + `rounded-lg border bg-surface shadow-xs/5` wrapper (see page frame)                                                                           |
| Quick start progress popover                                               | `Popover` + `Progress` + locked follow-up rows + Skip all                                                                                                      |
| Organization & profile switcher (COMPANY / ACCOUNT / PROFILE)              | `Menu` + `MenuSub` account menu: company switcher with search, invite/settings, billing, profile and sign-in/log-out                                           |

## Accounting mapping

Product analytics → Reports; insights → saved reports; web analytics → Overview; quick start → Setup checklist; welcome → Home; notebooks → Notes.

## Owner decisions (2026-10-25)

- Inter confirmed as the primary font.
- Accent: the CTA accent is the amber `#eb9d2a` edge with `#b17816` border (the dashboard screenshot), not a filled orange button. `#f54e00` stays for the active tab underline/label, switch, checkbox and focus (sampled exactly from the same screenshot's tab underline).
