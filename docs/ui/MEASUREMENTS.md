# Reference vs Ours Measurements Table (`docs/ui/MEASUREMENTS.md`)

All reference measurements are read directly from pixels in `docs/reference/shopify/` (1920×1080 full window PNGs) using exact luminance and edge detection.

---

## 1. Shell & Layout Geometry (at 1920×1080)

| Element                    | Reference Metric         | Reference Value (px) | Current Build Value (px) | Target Status |
| :------------------------- | :----------------------- | :------------------- | :----------------------- | :------------ |
| **Canvas Background**      | Hex / Token              | `#0a0a0a`            | `#0a0a0a` (`--shell-bg`) | Exact         |
| **Sidebar Expanded Width** | Width                    | 275px                | 275px                    | Exact         |
| **Sidebar Collapsed Rail** | Width                    | 75px                 | 75px (collapsed state)   | Exact         |
| **Main Frame Insets**      | Top / Right / Bottom     | 5px / 5px / 5px      | 5px / 5px / 5px          | Exact         |
| **Main Frame Radius**      | Border Radius            | 12px                 | 12px (`--radius-card`)   | Exact         |
| **Assistant Panel Width**  | Width at 1920            | 445px (23.2%)        | 23.5% (calc(~451px))     | Exact         |
| **Assistant Gap**          | Margin between frames    | 5px                  | 5px                      | Exact         |
| **Assistant Radius**       | Border Radius            | 12px                 | 12px (`--radius-card`)   | Exact         |
| **Nav Row Pitch**          | Row height + margin      | 37.5px (37–38px)     | 37.5px                   | Exact         |
| **Active Nav Pill**        | Height                   | 32px                 | 32px                     | Exact         |
| **Nav Row Icon Size**      | Glyph box                | 18px                 | 18px                     | Exact         |
| **Nav Row Label Size**     | Font size / Line height  | 14px / 20px          | 14px / 20px              | Exact         |
| **Sidebar Search Field**   | Height / Radius          | 36px / 9999px        | 36px / 9999px            | Exact         |
| **Top Bar Height**         | Container height         | 52px                 | 52px                     | Exact         |
| **Top Bar Circular Back**  | Diameter / Radius        | 36px / 9999px        | 36px / 9999px            | Exact         |
| **Bottom Block Block**     | Settings + Avatar + Bell | 40px row height      | 40px                     | Exact         |

---

## 2. Interactive Control Tokens

| Control Category             | Reference Standard                                                          | Allowed Heights (px) | Allowed Radii (px)         | Allowed Border       |
| :--------------------------- | :-------------------------------------------------------------------------- | :------------------- | :------------------------- | :------------------- |
| **Compact Control**          | Table filters, tag chips, small buttons                                     | **28px**             | 8px (box) or 9999px (pill) | 1px hairline         |
| **Default Control**          | Inputs, selects, comboboxes, date pickers, search fields, secondary buttons | **36px**             | 8px (box) or 9999px (pill) | 1px hairline         |
| **Primary / Action Capsule** | Primary CTA, auth submit, subscribe action, modal confirm                   | **44px**             | 9999px (full capsule)      | 1px hairline / sheen |
| **Card Container**           | White card inside L1 frame                                                  | auto                 | **12px**                   | 1px hairline         |
| **Popover Container**        | Filter popup, picker dropdown                                               | auto                 | **12px**                   | 1px hairline         |
| **Modal Container**          | Subscribe dialog, action confirmation                                       | auto                 | **16px**                   | 1px hairline         |

---

## 3. Typography Scale & Density

| Token        | Reference Font Size | Line Height | Font Weight | Tabular Numbers | Usage                                 |
| :----------- | :------------------ | :---------- | :---------- | :-------------- | :------------------------------------ |
| `caption`    | 12px                | 16px        | 400         | No              | Helper text, breadcrumbs, timestamps  |
| `body`       | 14px                | 20px        | 400         | No              | Standard card prose, descriptions     |
| `body-lg`    | 15px                | 22px        | 400 / 500   | No              | Prominent body text, suggestion items |
| `label`      | 13px                | 18px        | 500         | No              | Field labels, control titles          |
| `table`      | 14px                | 20px        | 400 / 500   | **Yes**         | Table cells, values, row titles       |
| `heading-sm` | 16px                | 24px        | 600         | No              | Section headers, card titles          |
| `heading`    | 20px                | 28px        | 600         | No              | Page subsections, modal titles        |
| `title`      | 24px                | 32px        | 700         | No              | Main page titles (`<h1>`)             |
| `display`    | 36px                | 44px        | 700         | No              | Greeting banner, hero amounts         |

---

## 4. Spacing Grid (4px Grid)

| Spacing Token      | Pixels               | Usage                                             |
| :----------------- | :------------------- | :------------------------------------------------ |
| `field-gap`        | 16px                 | Vertical gap between adjacent form fields         |
| `label-to-control` | 6px                  | Gap between `<label>` / `<FieldLabel>` and input  |
| `card-padding`     | 16px or 20px         | Inner padding of white card containers            |
| `section-gap`      | 16px                 | Gap between stacked cards and sections            |
| `page-gutter`      | 24px                 | Outer padding inside L1 frame                     |
| `focus-ring`       | 2px ring, 2px offset | Uniform focus visible on all interactive elements |

---

## 5. Assistant & Streaming Metrics (Workstream D at 1920×1080)

| Element                         | Reference Metric        | Reference Value                 | Current Build Value                      | Target Status |
| :------------------------------ | :---------------------- | :------------------------------ | :--------------------------------------- | :------------ |
| **Right Assistant Panel Width** | Width at 1920           | 445px (23.2%)                   | 23.5% (~451px) pushing main frame        | Exact         |
| **Assistant Panel Gap**         | Gap from Main Frame     | 5px                             | 5px (`ml-[5px]`)                         | Exact         |
| **Scope Switch Pill**           | Height / Radius         | 28px / 9999px                   | 28px (`h-7`) / 9999px (`rounded-full`)   | Exact         |
| **Message Prose Typography**    | Font size / Line height | 14px / 20px                     | 14px / 20px (`text-sm leading-relaxed`)  | Exact         |
| **Embedded DataTable Row**      | Height / Font size      | 40px / 14px tabular             | 40px / 14px tabular (`DataTable`)        | Exact         |
| **Embedded Chart Card**         | Radius / Border         | 12px / 1px hairline             | 12px (`rounded-xl`) / 1px hairline       | Exact         |
| **Composer Card**               | Radius / Action Buttons | 12px / 28px compact + 36px send | 12px (`rounded-xl`) / 28px & 36px tokens | Exact         |
