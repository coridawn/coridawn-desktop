# PostHog reference — what the screenshots actually show

Written 31 Oct 2026 (QA hardening, START step 3). Every one of the 31 files in
`docs/reference/posthog/` was opened and read as an image; one (121) was also checked
line-by-line against these notes. Nothing here is written from memory of the reference
product, and nothing here is a brand asset: we re-implement **layout, density, tone and
state design only**. The reference product's name, logo, mascot, illustrations and copy
text must never appear in Indisoftpro (RULE: no PostHog name, logo or art in product code).

All frames are 1920x1080 desktop captures.

## 0. Capture artefacts — what to ignore when measuring

These are not product UI and were excluded from every measurement below:

- A dark starfield desktop wallpaper and an OS icon dock strip down the far left (~0–55 px).
- A browser URL/tab bar across the top (~0–55 px, up to ~95 px in 138–140).
- Video-still letterboxing: grey bands left/right or top (136, 141, 204, 207, 208) and
  rounded window insets (203, 205–208). **Consequence: pixel widths in the stills are not
  comparable across images** — 136 shows a ~155 px sidebar, 124 shows ~330 px, and both are
  the same real control at different capture scales. Use ratios and the window-relative
  readings, not raw pixels.
- Recording overlays: a bottom-left webcam bubble (138–140), a mascot thumbnail with an
  "x3"/"x8" speed chip (137, 203, 205), a drawn hand cursor (139, 202, 207), orange spiky
  "click burst" badges (138, 139), a row of nine dark numbered step pills with pointer tails
  (207, 208), a play triangle in a white square (204).
- Screen 200 is a marketing web page with a photo desktop behind it, not app UI; its embedded
  product card is a trace viewer. Noted, not used as a layout target.

## 1. Per-screenshot notes

### Unauthenticated / first-run (121–126, 141)

**121 — "Create a new organization".** No sidebar at all. One centred white form column
(~505 px wide) on a warm greige full-bleed canvas. Centred bold ~28 px heading, no tabs, no
actions, no description line. Field labels bold dark above each input; inputs white, 1 px grey
border, ~6 px radius, ~55 px tall, ~425 px wide. Muted helper line under a field ("You can
always rename your organization later"). Role is a dropdown. The submit button is **white fill +
orange border + a heavier orange bottom edge** — a hard-shadow CTA, not a filled one. Orange is
the only accent and it also carries every inline link. A dotted rule separates a muted footer
block ("Have questions? Visit support").

**122 — onboarding step 1 "Install".** Green/sage gradient canvas, brand mark above, one large
centred white inset card (~1260 px wide, ~16 px radius, soft shadow). Inside the card: a
horizontal numbered stepper (active step = orange circle, later steps grey), a "Project token"
label with a grey pill and copy icon, a full-width divider, then a big bold left title
("Install") with right-aligned status ("Verify installation" + an orange-bordered
"● Waiting for events" pill). Body = illustration + explanatory copy + a "Works with" icon row +
a bordered code panel. Card footer: "Skip setup" text button at left, "Skip for now" (white
bordered) and a disabled tan "Next →" at right.

**123 — onboarding step 3 "Select a plan".** Same canvas and card shell; stepper now shows
completed steps as green check circles. Two ~410 px pricing cards side by side: the unselected
one has a grey border, the selected one an **orange border plus a corner badge**. Feature lists
use green checks and grey crosses. Buttons: "Select this plan" = white + orange border + orange
bottom edge; "Unlock more features" = solid amber. A centred bold reassurance line sits under
the cards ("Monthly free tier applies to both plans").

**124 / 125 — logged-in Home.** Persistent left sidebar (greige) + slightly lighter content
canvas divided by a thin border; a full-width white bordered info banner near the top.
Sidebar top = project selector row with a search icon and a "Ctrl K" chip, then a
**segmented control "Apps | Files | Chat"** (active segment is a white pill in a grey track).
Nav rows ~40 px, icon left + label, selected row = darker greige fill with **no accent bar**.
A collapsible "Starred" group with per-row "+" affordances and chevrons; footer rows
Notifications / Settings / More (with an orange count badge) / a maintenance status row.
Content: centred brand mark + "Hello <name>" at ~36 px, a purple-bordered AI-disclosure box, a
wide command input ("What can I help you with? / for commands"), rows of pill chips, then two
columns under uppercase micro-labels ("ASK … AI", "PINNED DASHBOARDS"). 125 is the same screen
with the floating promo card dismissed, so the full nav list shows.

**126 — onboarding "Install" (no stepper variant).** Same green canvas + white card. Centred
bold headline ("Skip the install. Get 10–20 minutes back."), two muted lines, a wrapped block of
framework pill chips under "Supports:", illustration beside a bordered code panel with a copy
icon, then a centred bold "Need to set up manually?" and the right-aligned footer pair.

**141 — empty "New Dashboard".** Sidebar ~275 px (project switcher + Ctrl K, Apps|Files|Chat,
Starred group, "Dashboards" selected with grey fill and a trailing "+", footer with an orange
"1" badge). The main area is an **inset workspace: a dashed 1 px border rectangle leaving ~15 px
of canvas margin**. Header row: back arrow, icon, "New Dashboard" ~22 px bold + inline pencil +
×, right-aligned "Quick start" pill with an orange "9+" badge, an AI entry with sparkle, a panel
toggle; below the title a placeholder description line ("Enter description (optional)") with its
own pencil. Empty state is two-column: illustration left; right = H2 ("Build your dashboard"),
two grey lines, a label ("What do you want to learn?"), a tall textarea with an example
placeholder, an orange link plus a right-aligned outlined "Build it for me", then
"Start with a question" over ~64 px suggestion rows each carrying a small chart glyph at the
right edge. Footer row "+ Add a chart" / "Build it myself ⌄". Two toasts bottom-right, one with
a green check and a green progress strip.

### Analytics list pages — the grid language (134, 135, 140)

**134 — "Product analytics → All insights".** Sidebar as above ("Product analytics" selected,
grey fill, blue icon). Header stack ~150 px: icon + ~24 px bold title + tiny collapse chevron,
one grey description sentence beneath, right-aligned actions = "Quick start 9+" bordered pill
with a yellow count badge, "+ New" (white with **orange border**, reads as the single primary),
a purple sparkle, a panel toggle — **zero filled buttons**. Then an **underline tab strip**:
All insights | My insights | Alerts | Notifications | History, active tab = orange text + 2 px
orange underline. Filter row ~48 px: search input at left (~300 px), four bordered dropdowns at
right ("All types", "Tags", "Created by", a "Favorites" heart toggle). Table = one white
1 px-bordered card, header row ~48 px with **uppercase ~12 px grey** sortable labels
(checkbox, NAME, TAGS, CREATED BY, CREATED, LAST MODIFIED ↓, LAST VIEWED); rows ~76–80 px
because each name cell is bold ~16 px plus a two-line muted description; empty cells are an
em-dash; every row ends in a kebab. No pagination text visible — the list runs off the frame.
Numbers are not right-aligned here; this is a _record_ table, not a money table.

**135 — same table, one row selected.** An extra ~48 px **bulk-action strip appears between the
filter row and the table**, right-aligned, and the table shifts down. Selection is expressed in
orange: header checkbox solid orange with a white indeterminate dash, row checkbox solid orange
with a white check, and the selected row gets a barely-tinted warm background — never a heavy
highlight. The bar reads "1 insight selected" (the count lives in the bar, not the header) then
"Clear", "Update tags" (grey-bordered) and "Delete selected" (white, **orange border + orange
text + orange icon**).

**140 — "Actions" list.** Same header recipe (icon + ~24 px title + one grey description line)
but **one right-aligned primary only** ("New action", white with an orange focus ring) and no
tabs. Toolbar ~48 px: search input at left (~240×40, 8 px radius) and a **two-segment control
"All actions | My actions"** at right — the selected segment is white-filled with an orange
outline, so segmented ≠ underline-tab and they are used at different levels. The table has **no
card wrapper**: it sits directly on the cream canvas with a 1 px rule above and below. ALL-CAPS
~11 px sortable headers (PINNED, NAME, TYPE, TAGS, CREATED BY ↑↓, CREATED, WEBHOOK), light row
separators, no zebra, no checkbox column. Row height is content-driven: ~55 px single-line rows
vs ~100–130 px when the TYPE cell stacks repeated values. CREATED BY is avatar + name; CREATED
is relative text.

### Dashboard / report screens (131, 138)

**131 — "Web analytics" dashboard.** Header: green icon + ~24 px bold title + collapse chevron,
one description sentence, right-aligned "Quick start 7" pill, a "Filter test accounts" pill that
contains an off grey switch, purple sparkle, panel toggle. Then the underline tab strip
(Web analytics | Web vitals | Page reports | Live | Installation Health). Filter bar ~48 px:
square refresh button, "Last 7 days" (calendar icon) and "Previous period" (clock icon)
bordered dropdowns at left; "All domains", "Filters", "Presets" and a link icon at right.
**KPI row of 5 cards, ~285 px wide × ~120 px tall, ~14 px gaps**: label ~15 px regular dark,
number ~36–40 px bold, muted sub-line "vs. 0 prior". Two of the five show **no number at all**,
just "No data for this period" in the number slot — the tile keeps its shape. Then a full-width
chart card (~390 px tall): title + chevron at left, "Interval"/"Day" select, "Open as insight"
with an external icon and a kebab at right, a "Sample data" badge top-right. Chart = blue line
with pale-blue area fill and a purple line with pale-purple fill over very light horizontal
gridlines; y axis 0–80, x axis Mon–Sun in grey. Below it a "Paths" card with uppercase grey
table headers (PATH / VISITORS / VIEWS / BOUNCE RATE).

**138 — multi-card dashboard.** Sidebar here uses flat top rows then uppercase group labels
(Analytics, Behavior, Features), selected row = pale fill + caret, one item carries a small
yellow BETA chip. Header: back link "← Dashboards", ~22 px semibold title + pencil, "Launched
Jul 30" small grey + pencil; right = Share, Add text card, Add insight (orange focus ring), "…".
A **filter bar** below: date pill "No date range override", a filter chip with an ×, "+ Add
filter", "+ Add breakdown", and "Last refreshed 38 minutes ago" at the far right. Cards in a
2-up grid, ~810×420, ~20 px gaps, white with 1 px border on cream, no shadow. Each card:
**uppercase ~10 px grey micro-label "TRENDS • LAST 30 DAYS"**, then a ~15 px semibold title,
"Show details" and a kebab. Line charts have pale horizontal gridlines, rotated date labels, a
**dashed final segment for the incomplete period**, and small numbered circular event markers
sitting on the baseline; one dense multi-series stacked area with a teal top layer.

### Entity detail / configuration (127, 128, 129, 130, 132, 133, 136, 137)

**127 — "Create a new insight" card grid.** Header ~24 px with icon + collapse chevron, one
description line, right = Quick start pill, sparkle, panel toggle. A 3-column grid of cards
(white, 1 px border, ~12 px radius): ~180 px preview thumbnail with a dark "Hover to play" chip,
then icon + title, a two-line description, and an orange "Learn more ↗".

**128 — same page with the Quick start panel open.** A right-side panel ~410 px wide, white,
rounded, drop shadow, **floating over** the grid's right column. Panel header "Quick start" +
"1/16" + a thin green progress bar. Uppercase section labels ("POSTHOG SETUP", "GET STARTED
WITH …", "TRY MORE"); done rows = green check circle with struck-through grey text; locked rows
= grey padlock; open rows = empty circle checkbox; a right-aligned "Skip all" text link on the
last section header.

**129 — same page with the AI panel docked (not floating).** Three columns: sidebar ~290 px,
centre ~915 px, **right AI panel ~655 px flush to the window edge, split by a 1 px vertical
rule**. The panel has a toolbar of 3 icon tabs (sparkle active on a tinted square) + a close X,
then a centred brand mark, an H2 at ~28 px ("How can I help you build?"), an italic grey
tagline, a lavender notice box with a purple border and orange links, a **purple-framed input**
("Ask a question or / for commands") with a gold send arrow, chips "Auto" and "Add context", a
tip line, then suggestion chips in three wrapping rows.

**130 — Welcome / first-run chooser.** Two columns: a narrow ~365 px picker list at left under a
micro uppercase label ("OR INSTALL A SPECIFIC PRODUCT") — ~40 px icon+label rows, no card, no
hover — and a large white card at right (~1180×740, ~20 px page margin). Header: ~30 px bold
title, one description sentence, and at the far right a "Project token" label + monospace chip
with a copy icon. The card's empty state centres an illustration, an H3 (~22 px), a two-line
muted description, a ~110 px textarea with an example placeholder, **one orange-outlined button**
("Start a conversation"), then "Or start from an example" over three right-aligned pill
shortcuts.

**132 — two popovers open over 131.** The page dims slightly. Popover 1 anchors on the sidebar's
project row: ~315 px wide white card, 1 px border, soft shadow, three sections under micro
labels PROJECT / ORGANIZATION / ACCOUNT, ~40 px rows, the active row carries a checkmark and the
same light-grey rounded fill as sidebar selection, and rows include "Invite members",
"Project settings", "Billing & usage", "Log out". Popover 2 is a ~300 px project search: bordered
input with magnifier, a "✓ Default project" result with a muted "No data yet" chip, a divider,
then "+ New project".

**133 — Settings → General.** Sidebar ~290 px plus a **second-level nav column ~320 px rendered
as its own white bordered card** with ~16 px page gutter; the settings pane itself is **not** a
card — sections sit directly on the canvas. Second-level nav: a "Search settings…" input on top,
collapsible uppercase-ish sections (Project, AI, Products) of ~36 px label-only rows, selected
row = light-grey rounded fill. Page header "Settings - General" ~28 px bold, **no description
line, no tabs, no right actions**. Field cards are white bordered, ~1000 px wide, with a bold
label, a full-width monospace value field with reload + copy icon buttons, and a muted caption
explaining what the value is for; two ~490 px cards sit side by side below. H2 sections are ~20 px
bold each trailed by a small link icon; a collapsed "> Set up manually" row closes the page.

**136 / 137 — results page with the AI panel mid-stream.** Sidebar here is narrow (~155–215 px at
these capture scales) with a "Browse | Chat" segmented control at the top and uppercase group
labels PROJECT / RECENTS / MY APPS, ~28 px rows, and a fixed footer (Notifications, Settings,
Exports, Health, Help). Header: ~20 px semibold title + pencil; right = "Feedback" as plain text,
"Edit" outlined, "Stop" outlined **orange** — one reads primary. Underline tabs: Results |
Overview | Notifications | History. Content: three stat cards (SHOWN 1,068 / RESPONSES 76 green /
CONVERSION 7.12%), a stacked status bar (green 76 / orange 488 / blue 504) with a dot legend, a
rating bar chart 0–10 with **coloured value pills on every bar** ("1 (1.3%)" red … "43 (55.1%)"
green), grey axis-end labels, a centred grey caption "Click a rating to filter by that score.",
and a collapsed trend card. A mini "Actionable insights" table with ~11 px sentence-case headers
(Priority / Issue / Signal strength), ~44 px rows and traffic-dot severity.
The panel (137) shows the streaming recipe: right-aligned white user pill; assistant content as
plain text on the panel background (no bubble); collapsible "Thought ›" rows; tool rows
"Searched surveys ✓", "Analyzed survey responses ✓" in small grey with green checks; a
bracketed lowercase status in the composer ("[thinking…") with a dark square stop button.
**Progress is narrated in single-line rows, never as a spinner or a modal.**

### Assistant surfaces (199–208)

**199 / 201 / 202 — AI landing, three states.** No app chrome: a single centred column on a warm
light-grey canvas. Brand mark, then a ~52–54 px bold heading that **rotates** ("How can I help
you build?" ↔ "What do you want to know today?") over a constant italic grey tagline. The
composer is a white card ~1635–1710 px wide and ~255–270 px tall, ~18 px radius, with a **2–3 px
violet focus ring around the whole card**; typed text sits top-left, controls are pinned to the
card's bottom row — left: two outline chips ("Auto" with a shuffle icon, "@ Add context") ~44 px
tall, ~10 px radius, chevron suffixes; right: a square icon-only send button ~90×80 px, white
with an amber border and a **~3 px amber bottom edge** (202 shows it pressed, darker edge).
Below the card: a muted one-line disclaimer ("… can make mistakes. Please double-check
responses."), then a bold "Try … for…" label and two wrapping rows of icon+label chips (~52 px,
white, grey border, faint bottom shadow; the last is an icon-only gear). **201 swaps that whole
lower block** for one row of three larger outline pills (Learn / Build / Signals, ~68 px) — the
slot under the composer alternates between a mode selector and a suggestion list.

**203 — chat conversation.** Left history sidebar (~185 px at this scale) with a two-segment
"Browse | Chat" control, a "Chat history" search row with a "+" button, uppercase collapsible
group labels TODAY / LAST 30 DAYS / OLDER, ~33 px rows of truncated title + right-aligned grey
relative time ("12m", "1h"), the running chat marked by an orange dot and "Just now", and the
fixed footer (red dot badge on one row). A browser-style tab strip and a ~58 px toolbar hold the
page title (~22 px semibold) and right-aligned outline actions "Copy link" and "Open in context
panel" — neither primary. **The chat column is centred at ~555 px inside a very wide canvas.**
Sequence: right-aligned white user pill → "Thought" collapsible row (clock icon + chevron) →
tool row "Read data schema ✓" → another Thought → narration bubble → "Created an insight ✓" →
the chart card. Composer at the bottom with an unfocused grey border, "Thinking…" placeholder,
stop square, "Auto"/"Add context" chips inside. Chart: single blue line, **no vertical
gridlines**, comma-grouped y labels, **blue value pills with white text on every point**, dashed
last segment, small blue count badges on the x axis, and an uppercase 11 px card footer
"TRENDS • 2026-01-01 - 2026-03-31" with a sort chevron and two faint icons.

**204 — zoomed answer card.** Same narrow column. A "Thought" row between cards; the answer is a
bordered white block: lead sentence, then bullets with **bold run-in labels** ("Strong upward
trajectory:", "Acceleration in February:"), one inline phrase reversed out on an orange highlight
box, a closing paragraph that offers a next step. Under the card: **five ~18 px grey icon-only
actions, left-aligned** (copy / up / down / refresh / eye). Composer has the violet ring,
placeholder "Ask follow-up or / for commands", a mode chip ("Product analytics") + "Add context",
and a disabled grey send.

**205 — plan + generated report card.** Multi-series line card (blue, teal, purple, pink, olive)
with a **right-hand legend box of ~10 rows, each a coloured checkbox + a monospace label in a
bordered pill, scrollable**. Assistant flow: "All insights ready. Now assembling the report." →
Thought row → a collapsible **"Planning (4/5)"** header over a step list: four rows with filled
orange check circles and small dark text, one unchecked with a grey "(in progress)" suffix.
Inline result card (white, 1 px border, ~10 px radius): icon + bold title line with a grey
"Generating…" suffix, a ~30 px bold H1 inside the card, a "Period: … · Updated: …" meta line, a
bold "Summary" sub-heading, a justified body paragraph, and a **right-aligned outline button with
an amber border and bottom edge** ("Create notebook") that promotes the answer into a document.

**206 — the saved document.** Same sidebar; the main area is a **centred ~650 px document
column**. Toolbar row ~40 px: back arrow + "Last modified a few seconds ago by <avatar> you" at
left; at right an ellipsis, a "Guide" outline button with an info icon, a group of three ~32 px
icon buttons, and "Open in context panel". No tabs, no primary button. Type: ~40 px bold title,
~28 px bold H2, small "Period: … · Updated: …" meta, bold H3, ~16 px body, and a literal "---"
rule as a section break. Embedded chart cards carry their own header row — drag-handle dots +
bold caption at left, four faint icons (link, pin, collapse, more) at right — plus a
**resize corner at the bottom-right**.

**207 / 208 — split view: work surface left, AI panel right.** A hard vertical split (~53/47 in
207, ~63/37 in 208). Left keeps its own controls (an amber-outlined "Edit" near the split, a
filter row with dropdowns and "Options (1) ▾", the chart with percentage value pills and light
horizontal gridlines). The panel is a full-height white sheet with a left border and **an icon
tab strip of six ~28 px icons (info, sparkles active on a lavender tile, chat, lock, flag, doc)
with a close X at the far right**, then a header row "… AI" bold + an expand-corner icon. Its
body is the compact AI home (207): centred mark, ~34 px bold question heading, italic tagline, a
~150 px composer card with chips and an amber send, the disclaimer, "Try … for…" chips, then
**"Recent chats" bold at left / "View all" at right over ~44 px rows** (title left, grey relative
time right). 208 shows the answer form: Thought row, then a card with "Key findings" H2 + a
hairline rule, bold run-in sub-headings that each end in a figure, an **inline 2-column table
(~48 px rows, light grey cell borders, left-aligned numbers) where one row is filled orange and
another filled blue — highlight-as-narration, not zebra** — then "Summary" H2 and prose, the five
icon actions, and the composer pinned to the panel's bottom edge with its violet ring.

## 2. The rules these screenshots establish

1. **One canvas tone, white cards, no elevation.** Warm light-grey/cream canvas; every data
   surface is white with a 1 px border and ~8–12 px radius. Hierarchy comes from borders and tone
   steps. Drop shadow appears only on floating overlays (128's checklist, 132's popovers).
2. **Cards are for records; grids are not always cards.** Repeated lists sit in one bordered card
   (134/135) while a management list sits directly on the canvas with a rule above and below
   (140). Choose deliberately, per screen.
3. **The header recipe is invariant**: small icon + ~22–24 px semibold title + a tiny collapse
   chevron, **exactly one grey description sentence** under it, then a single right-aligned row of
   actions. Settings pages drop the description and the actions (133).
4. **Never more than one primary, and it is outlined, not filled.** White fill + orange border +
   a heavier orange bottom edge; the fill appears only for emphasis (amber "Unlock more
   features") and for destructive-adjacent AI controls (dark stop square). Buttons press down 1 px.
5. **Two different secondary-navigation devices**: an orange 2 px **underline tab strip** for
   views of one object (131, 134, 136, 139), and a grey-track **segmented control** for scopes or
   app-level switching (Apps|Files|Chat in the sidebar, All|My actions in a toolbar). Do not mix
   them in one place.
6. **Sidebar is fixed across the product** and always: project/company switcher row with a
   search + Ctrl K chip, segmented control at the top, ~28–40 px icon+label rows, uppercase
   collapsible group labels, selected row = pale fill with **no accent bar**, trailing "+"/chevron
   affordances, and a permanent footer block (Notifications / Settings / More / status).
7. **Table density**: uppercase ~11–12 px grey sortable headers, light 1 px row separators, no
   zebra, em-dash for empty cells, kebab per row, relative timestamps, and **content-driven row
   height** — a two-line description cell makes the whole row taller. Selection is orange
   (checkbox fill + a barely-tinted row) and reveals a right-aligned bulk bar above the table that
   carries the count text.
8. **Charts**: pale horizontal gridlines only, comma-grouped axis numbers, **value pills on key
   points** (blue/coloured fill, white text), **dashed last segment for the incomplete period**,
   numbered circular event markers on the axis, an uppercase micro-label footer with the series
   type and the exact date range, and a scrollable checkbox legend box for multi-series.
9. **Empty and zero states keep their shape.** A KPI tile with no data still occupies the tile and
   says "No data for this period" in the number slot (131). A first-run screen pairs an
   illustration with one outlined CTA and three example chips (130, 141). A results pane that is
   waiting says so in one centred grey line with a keyboard chip (139). Nothing screams.
10. **AI is a right-docked column, not a modal.** ~410–650 px, full height, preceded by a thin
    icon tab strip with rotated labels and a close X. Inside: centred mark + big question heading
    - italic tagline + composer card (violet ring, controls on the card's bottom row) + one muted
      disclaimer line + a swap-able chip slot.
11. **Reasoning is narrated, not blocked.** "Thought ▸" rows, single-line tool rows with green
    checks, a collapsible "Planning (4/5)" with orange check circles and "(in progress)". The
    composer's placeholder is the status line ("Thinking…"), and the send button becomes a stop
    square. No spinners over content.
12. **An answer ends in an artefact.** Every answer has an icon-only action row, and the promoted
    action is a right-aligned outlined button that turns the answer into a saved document
    ("Create notebook"). The document is a centred ~650 px column with drag/resizable chart
    cards.
13. **Micro-typography carries the metadata**: uppercase 10–11 px grey for group labels, chart
    footers and status lines; body 14 px; numbers comma-grouped and tabular.
14. **Colour discipline**: one orange for links/active tab/selection/CTA edge, blue for data,
    purple exclusively for AI surfaces, amber for badges and button edges, green for success, red
    for destructive — everything else is grey.

## 3. Where this changes our build (input to PHASE 5)

- Our `--surface` inset-panel pattern (124/141 style) is the right call for the app shell, but
  140/133 show that **not every pane gets a card wrapper** — settings sections and management
  lists sit on the canvas. Current screens wrap too much in Panels.
- The reference's "primary" is an outlined button with a hard bottom edge. Our default `Button`
  must match that, and `variant="solid"` stays rare.
- Our Data Grid needs: uppercase 11–12 px headers, 1 px separators, em-dash empties, kebab column,
  content-driven row height, a density toggle, and a **bulk bar that appears above the table with
  the count inside it** (we currently have neither the count placement nor the tint-on-select).
- Money tables are the one place we should deviate: our figures are right-aligned tabular
  `numeric` columns, which the reference never shows because it has no currency columns.
- Chart work must add value pills, dashed incomplete periods, uppercase period footers and the
  scrollable checkbox legend; our empty charts should be ghosted, not blank.
- The shell AI panel must become the docked column of 136/207 — icon tab strip, compact AI home,
  recent chats — wired to the live assistant, replacing the static placeholder.
- Quick start (128) is the model for our setup checklist: a floating right panel with a progress
  bar, uppercase sections, done rows struck through, locked rows with a padlock, and "Skip all".
- Onboarding (122/123/126) is a **centred card over a coloured canvas with a numbered stepper
  inside the card** and a footer pair (Skip / Next) — not a full-page form. Our accounts app
  wizard should adopt that shell.
