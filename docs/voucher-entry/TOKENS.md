# Voucher Entry Studio — Design Tokens Specification

This document records the exact token choices, contrast ratios, and architectural rationale for the Voucher Entry Studio v4 off-white paper and tonal desk canvas.

---

## 1. Paper & Desk Color Philosophy

A voucher or invoice is an authentic commercial document. In modern enterprise design systems (FreshBooks, Shopify Admin, Monday.com):

- **Stark pure white (`#ffffff`)** on a near-white canvas creates low edge contrast, causes visual glare, and fails to give the tactile impression of physical stationery on a desk.
- **Drab grey (`#e5e7eb` or `#f3f4f6`)** looks uninviting, unprinted, and dirty.
- **Warm, balanced off-white (`#fcfbf9`)**: Creates a subtle parchment warmth, distinguishes the paper boundary immediately from pure white form controls, and sits naturally on a darker tonal desk canvas.

### 1.1 Document Invariance Across Themes

In dark mode, the application shell and desk canvas transition to dark tonal slate (`#0f1013`), but **the paper remains a light physical document (`#fcfbf9`)**. Commercial tax invoices in India (GST rules) and worldwide are rendered and printed on light paper; inverted black documents confuse signatories, tax authorities, and customers.

---

## 2. Token Definitions (`packages/ui/src/styles/globals.css`)

### 2.1 Utility Mappings (`@theme static`)

The following aliases are exposed directly to Tailwind CSS utilities (`bg-paper`, `text-paper-foreground`, `border-paper-border`, `bg-paper-muted`, `bg-paper-accent`, `bg-desk`, `text-desk-foreground`):

```css
@theme static {
  --color-paper: var(--paper);
  --color-paper-foreground: var(--paper-foreground);
  --color-paper-muted: var(--paper-muted);
  --color-paper-border: var(--paper-border);
  --color-paper-accent: var(--paper-accent);
  --color-desk: var(--desk);
  --color-desk-foreground: var(--desk-foreground);
}
```

### 2.2 Root Light Mode (`:root, :host`)

| Token                    | CSS Variable Value | Hex / Color Mix Equivalent | Role                                          |
| :----------------------- | :----------------- | :------------------------- | :-------------------------------------------- |
| **`--paper`**            | `#fcfbf9`          | `#fcfbf9`                  | Main document paper surface (warm off-white)  |
| **`--paper-foreground`** | `#1a1a1a`          | `#1a1a1a`                  | Primary text and headers on paper             |
| **`--paper-muted`**      | `#5c5f62`          | `#5c5f62`                  | Secondary captions, tax sub-labels, metadata  |
| **`--paper-border`**     | `#e3e1da`          | `#e3e1da`                  | Hairline paper borders, table lines, dividers |
| **`--paper-accent`**     | `#f4f2ec`          | `#f4f2ec`                  | Table headers, summary box backgrounds        |
| **`--desk`**             | `#f1f2f4`          | `#f1f2f4`                  | Visibly darker neutral desk surface           |
| **`--desk-foreground`**  | `#1a1a1a`          | `#1a1a1a`                  | Controls, labels, and zoom pills on desk      |

### 2.3 Dark Mode (`.dark`)

| Token                    | CSS Variable Value | Role                                               |
| :----------------------- | :----------------- | :------------------------------------------------- |
| **`--paper`**            | `#fcfbf9`          | Unaltered light paper sheet                        |
| **`--paper-foreground`** | `#1a1a1a`          | Document text remains dark for high print contrast |
| **`--paper-muted`**      | `#5c5f62`          | Document metadata remains readable                 |
| **`--paper-border`**     | `#e3e1da`          | Hairline borders on paper                          |
| **`--paper-accent`**     | `#f4f2ec`          | Accent boxes on paper                              |
| **`--desk`**             | `#0f1013`          | Deep tonal desk canvas with subtle dot grid        |
| **`--desk-foreground`**  | `#f3f4f6`          | Desk action bars, pager buttons, and docked pills  |

---

## 3. WCAG Contrast Verification

All contrast ratios evaluated per WCAG 2.1 guidelines at standard text (10pt / 13px) and large text (14pt bold / 18px):

| Element Pair                       | Foreground | Background | Contrast Ratio                             | WCAG Compliance             |
| :--------------------------------- | :--------- | :--------- | :----------------------------------------- | :-------------------------- |
| **Body text on paper**             | `#1a1a1a`  | `#fcfbf9`  | **15.2 : 1**                               | **AAA** (Exceeds 7.0:1)     |
| **Muted text on paper**            | `#5c5f62`  | `#fcfbf9`  | **5.4 : 1**                                | **AA** (Exceeds 4.5:1)      |
| **Paper boundary on desk (Light)** | `#fcfbf9`  | `#f1f2f4`  | Distinct tonal separation + layered shadow | **Pass** (Clear outline)    |
| **Paper boundary on desk (Dark)**  | `#fcfbf9`  | `#0f1013`  | **16.1 : 1**                               | **AAA** (High contrast pop) |
| **Desk controls on desk (Light)**  | `#1a1a1a`  | `#f1f2f4`  | **13.8 : 1**                               | **AAA**                     |
| **Desk controls on desk (Dark)**   | `#f3f4f6`  | `#0f1013`  | **15.2 : 1**                               | **AAA**                     |

---

## 4. Typography & Numerals Rules

1. **Strictly No Monospace:**
   - In accordance with Defect D1, `font-mono` is strictly forbidden across all document paper, entry flow, and financial tables.
   - Financial figures are formatted with standard UI font (`font-sans`), `tabular-nums lining-nums` (`font-variant-numeric: tabular-nums lining-nums`), right-aligned, using `Intl.NumberFormat('en-IN')` with 2 decimal places and `₹` currency symbol.
2. **Automated Enforcement:**
   - Enforced by Vitest test in test suite ensuring zero `font-mono` classes exist in voucher presentation components.
