# Reference screenshots — what each shows, its twin, and measured values

Source folder: `docs/reference/shopify/` (created 2026-11-03 by numbering the files that were already in `docs/reference/`; the folder did not exist before). All full-window images are 1920x1080 unless noted. Every value below was read from the pixels with `scratch/measure-ref*.mjs` (sharp, luminance transitions), not from memory.

> Brand rule: we copy layout, spacing, density and behaviour only. Our own name, mark, icons, colours and words. No reference name, logo, assistant name, illustrations or copy text appear in product code or UI. Illustrations become a soft rounded tile with one of our icons.

## 1. Image inventory

| # | File | Original file | What it shows | Our twin |
|---|---|---|---|---|
| 01 | `01-onboarding-choices.png` | `1bb36567…png` | Onboarding step: dark gradient page, logo top-left, Skip pill top-right, centred heading + subline, circular back button left of a white card, multi-select pill chips (selected = black with check, others = light grey with plus), black capsule Continue | `/onboarding` (accounts) and `/sign-in` card layout |
| 02 | `02-assistant-fullpage-working.png` | `6a59b6a1…png` | Assistant expanded to the full frame: title top-left, three round icon buttons (new, collapse, close) top-right, user bubble right, answer text, chart card in "Working on it…" state with spinner, copy/up/down actions, composer pinned bottom with plus and mic | `/assistant/[chatId]` |
| 03 | `03-add-product-panel-popover.png` | `8d86bc02…png` | Add product form with assistant panel open as a separate frame on the right; Price card with `+ Compare-at` / `+ Cost per item` / `+ Unit price` chips and a "Charge tax" dark toggle; inventory and shipping cards with dark toggles; select popover with check on the right and footer actions "Add new package" / "Manage packages"; right rail: status, Category/Type/Vendor property rows, Collections and Tags with `(+) Add …` chips. Sidebar shows expanded sub-items under Products | `/items/new`, `/items/[id]`, `/vouchers/new?type=sales` |
| 04 | `04-add-product-category-popover.png` | `d48f2c4e…png` | Same page scrolled up: media drop zone, large "Add product title" field, rich-text description card, "Add options" row, category popover with search field and chevron rows | `/items/new` |
| 05 | `05-home-suggestions.png` | `0779070b…png` (and identical `…(1).png`) | Home with composer focused: two-line centred greeting (company name underlined), composer card with Recents, plus, mic; arrow-prefixed suggestion list (first row hovered with grey fill); setup cards below | `/` |
| 06 | `06-home-setup-cards.png` | `23c17788…png` | Home unfocused: greeting, composer, 3-column setup card grid (image area on top, title, two-line help, white pill action button bottom-left), second row of cards | `/` |
| 07 | `07-plans-collapsed.png` | `401b1e45…png` | Plans page with the sidebar collapsed to an icon rail; top bar with circular back + breadcrumb; four plan cards (title, trial chip, price, black capsule CTA, hairline-separated feature rows); compare table header | `/dev/ui` plans fixture only (billing stays behind `BILLING_ENABLED=false`) |
| 08 | `08-popover-add-row.png` | `9ab4d130…png` (622x283 crop) | Property pill "None ⌃⌄" opening a popover: search field with clear button, "No results", footer row `(+) Add "Laptop"` | Pickers (PillSelect / Combobox) |
| 09 | `09-subscribe-modal.png` | `f86a6726…png` | Full-height two-pane modal over a dimmed shell: dark left pane with trial chip, big heading, two-line offer, outline "See plans first"; light right pane with payment method segmented control, input, black capsule subscribe, renewal fine print | `/dev/ui` subscribe fixture only |
| 10 | `10-order-detail-assistant-collapsed.png` | `Collapsed_Sidebar.webp` (2408x1539 marketing render) | Order detail with collapsed rail and assistant panel open: header icon cluster (print, edit, more) + prev/next, title + status chips, stacked cards, payment summary with bold Total, right rail customer/address/risk/tags/timeline with "Leave a comment"; assistant panel with to-do card, "Thought for 1 sec", "Working on it" | Detail pages: `/vouchers/[id]`, `/parties/[id]`, `/items/[id]` |
| 11 | `11-order-detail.png` | `fcc7d0d4…png` (1800x762 marketing render) | Same order detail with the expanded sidebar and a floating composer at the bottom of the frame | Detail pages |
| 12 | `12-collapsed-sidebar.png` | same file as 10 | Kept as the collapsed-rail twin (there are 11 unique reference images, not 12) | Collapsed shell |
| before-01 | `before-01-dev-ui.png` | owner upload | Our `/dev/ui` on V3: sidebar labels, logo, Notifications/Settings invisible on the dark canvas; Ghost/Link buttons and inactive tab invisible; "PostHog twins" subtitle; banned "vouchers"; malformed KPI/progress strip with "Series 1..5"; dev status bar | — (defects FD-01, 02, 06, 07, 08) |
| before-02 | `before-02-sign-in.png` | owner upload | Our `/sign-in` on V3: logo text nearly invisible on dark; buttons 22px high, not capsule-height; "1 Issue" Next dev overlay | — (defects FD-04, 05) |

## 2. Measurements (confirmed or corrected from pixels)

| Item | Brief said | Measured | Verdict |
|---|---|---|---|
| Canvas colour | near-black | `rgb(10,10,10)` in shell; onboarding page `rgb(2,9,10)` top → `rgb(7,16,17)` centre (subtle teal-black radial) | confirmed |
| Sidebar width (expanded) | 275 | frame starts at x=275 (05, 03, 02) | confirmed |
| Sidebar width (collapsed) | ~75 | frame starts at x=75 (07) | confirmed |
| Frame inset top / right / bottom | ~5 | top y=5, right edge x=1915, bottom y=1075 → 5/5/5 | confirmed |
| Frame radius | ~12 | corner offset 15→0 over 15 rows → **~16px** | **corrected to 16** |
| Accent glow | soft glow rising from bottom | bottom of sidebar `rgb(78,106,14)` at y=1060, pure canvas by y≈850 → glow ≈ 230px tall | confirmed (we use our own accent token, not their green) |
| Nav row pitch | ~37.5 | Home 144, Orders 181, Products 219, Customers 256 → 37.3–37.5 | confirmed |
| Active nav pill | rounded dark-grey | `rgb(37,37,37)`, x 22→266 (244 wide), y 203→235 (**32px tall**), fully rounded ends | confirmed, height 32 inside 37.5 pitch |
| Nav label colour | — | idle label ≈ `rgb(195,195,195)`, sub-item ≈ `rgb(141,141,141)`, group label ≈ `rgb(166,166,166)` (all ≥ 7:1 on `#0a0a0a`) | measured |
| Icon / label size | ~18 / ~15 | icon glyph ≈ 18px box; label cap height consistent with 15px | confirmed |
| Search pill | pill with Ctrl K | x 18→258 (240 wide), y 72→108 (**36px**), fill `rgb(60,60,60)` with lighter hairline, "Ctrl K" right-aligned inside | confirmed |
| Collapsible groups | "Sales channels >", "Apps >" | small grey labels at y=492 / 620 with chevron, items below | confirmed |
| Bottom block | Settings, avatar + bell, plan block, white capsule | Settings y=896, company row y=934 with bell at right, hairline, "Trial ends…" y=995, white capsule button y 1023→1060 (**37px**) | confirmed |
| Top bar | circular back, icon, breadcrumb, right cluster | back circle ≈ 36px (x 94→131 in 07); breadcrumb at y=38; cluster (print/edit/more + up/down) on detail pages (10/11) | confirmed |
| Assistant panel | separate frame ~445, gap 5 | main frame ends x=1465, panel x 1470→1915 → **gap 5, width 445 (23.2% of 1920)** | confirmed |
| Panel header | title + new/expand/close | three ~36px round buttons at top-right, title left | confirmed |
| Composer | plus + mic at bottom | home composer card x 707→1484 (777 wide), y 283→415 (132 tall), Recents + plus + mic right; panel composer same pattern | confirmed |
| Card radius | ~12 | setup cards ~16; plan cards offset 17→2 over 19 rows → **~20px** | **corrected: cards 16, large marketing cards 20** |
| Card shadow | almost none | 1px hairline + very soft 1–2px shadow under setup/plan cards | confirmed |
| Chips | rounded pill with leading plus | onboarding chip y 282→324 (**42px**), unselected `rgb(241,244,245)`, selected `rgb(11,19,20)` with check; form chips (`+ SKU`) ≈ 32px hairline pills | confirmed |
| Toggles | dark pills | black track ≈ 40x20 with white knob (on), light track when off | confirmed |
| Popover | search, results, "+ Add …" row | confirmed in 08 (search + clear, "No results", `(+) Add "Laptop"`) and 03 (footer actions) | confirmed |
| Primary button | black capsule 44–48, sheen | Continue y 483→531 (**48px**), Try Basic y 321→369 (**48px**), dark with a lighter horizontal sheen in the middle | confirmed: 48px |
| Secondary | white pill with hairline | setup-card actions ("Add product") ≈ 36px white pill, hairline | confirmed |
| Circular back (onboarding) | — | x 580→635 (**55px**), fill `rgb(40,49,51)` | measured |
| Skip pill | — | x 1796→1885 (89 wide), ≈ 55px tall, fill `rgb(40,49,51)` | measured |
| Onboarding card | centred white card | x 650→1270 (**620 wide**), y 247→561, radius ≈ 20 | measured |
| Detail page layout | two columns + rail | main column ≈ 860px + rail ≈ 380px at the frame width in 10/11; title with chips; summary card label/middle/amount rows; bold Total row separated by hairline | confirmed |
| Home | centred two-line greeting, composer, suggestions, 3-col grid | greeting lines at y≈187/229 (~36px type); suggestions 50px pitch with arrow icons; grid 3 × ~376px cards with ~20px gaps | confirmed |

## 3. Tokens these numbers become (implemented in FS-1)

| Token | Value | From |
|---|---|---|
| `--shell-bg` | `#0a0a0a` | canvas |
| `--shell-text` | `#c3c3c3` → raised to `#d4d4d4` for AA headroom | nav labels |
| `--shell-text-muted` | `#a6a6a6` | group labels |
| `--shell-active-bg` | `#252525` | active pill |
| `--shell-search-bg` | `#2a2a2a` + `--shell-hairline` `#3c3c3c` | search pill |
| `--shell-glow` | our accent at low alpha, ~230px from bottom | glow |
| `--frame-bg` / `--frame-text` | `#ffffff` / `#1a1a1a` | frame |
| `--sidebar-w` / `--sidebar-w-collapsed` | 275px / 75px | widths |
| `--frame-inset` | 5px | inset |
| `--radius-frame` | 16px | frame corner |
| `--radius-card` | 16px (marketing/plan cards 20px) | cards |
| `--nav-row-h` / `--nav-pill-h` | 37.5px / 32px | nav |
| `--btn-primary-h` | 48px | Continue / Try |
| `--panel-w` | 23.2% (min 360, max 520) | assistant panel |
