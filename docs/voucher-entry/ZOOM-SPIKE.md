# Zoom & Paper Scale Architecture Spike (v3)

**Date:** 2026-11-13  
**Status:** Approved & Implemented  
**Target:** Voucher Entry Studio v3 (`components/entry-flow/v3`)

---

## 1. Problem Statement

Previous iterations suffered from major paper presentation defects:

1. Paper was fixed at ~1025px wide or arbitrary pixel widths, extending beyond the viewport and forcing page scroll.
2. Background canvas and paper had near-zero visual separation.
3. In scaling spikes, traditional `transform: scale()` caused:
   - Floating popover anchoring bugs (combobox, date picker, tax selects anchored using `@floating-ui` or browser getBoundingClientRect calculate offsets incorrectly when ancestors have `transform`).
   - Blurry text on Windows standard-DPI screens due to rasterized subpixel scaling.
   - Native input caret positioning glitches in Chromium and Safari.

---

## 2. Options Evaluated

### Option 1: CSS `transform: scale()`

- **Pros:** Easy to apply to any DOM node.
- **Cons:**
  - Creates a new stacking and containing context for `position: fixed` elements.
  - Subpixel blur on Chromium Windows when scale is non-integer (e.g. 0.68).
  - Popovers anchored inside the scaled tree get distorted or offset coordinates.
  - Text selection and IME caret tracking are erratic in WebKit and Gecko.

### Option 2: CSS `zoom`

- **Pros:** Scales layout coordinates directly without creating a transformed containing block.
- **Cons:**
  - Non-standard; historical lack of Firefox support (only partial in Firefox 126+).
  - Distorts SVG stroke widths and vector icons unpredictably.

### Option 3: Proportional `em` + CSS Variable `--paper-scale` (Chosen Solution)

- **Mechanism:**
  - The Desk computes `fitScale = Math.min((deskW - pad * 2) / 794, (deskH - pad * 2) / 1123)`, clamped to `[0.35, 1.25]`.
  - The Paper sets `--paper-scale: ${scale}` and paper width to `calc(794px * var(--paper-scale))` with strict A4 aspect ratio `210 / 297` (`height = calc(1123px * var(--paper-scale))`).
  - Base font-size on the paper root scales via `calc(13.5px * var(--paper-scale))`.
  - All internal paper dimensions (margins, line-table row height ~9mm, spacings, paddings) use `em` units derived from A4 millimetres.
  - **Critical advantage:** All dropdowns, comboboxes, date pickers, and modals portal to `document.body` outside the paper, rendering at **100% crisp standard UI size** regardless of document zoom!
  - Native font rasterizer renders vectors natively at every scale without blurry bitmap interpolation.

---

## 3. Zoom Modes & Interactions

1. **Fit Mode (Default):**
   - Automatically adapts scale via `ResizeObserver` whenever the window, rail, or sidebar is resized.
   - The entire A4 page is 100% visible inside the Desk with zero page or desk scroll (`document.scrollingElement.scrollHeight <= innerHeight`).
2. **Manual Zoom (35% to 250%):**
   - Controls: Floating Zoom Pill (`−`, `scale %`, `+`, `Fit`, `100%`).
   - Keyboard: `Ctrl +` / `Ctrl -`, `Ctrl 0` (fit), `Ctrl 1` (100%).
   - Wheel: `Ctrl + wheel` or pinch-to-zoom.
   - Panning: Space + drag, middle mouse drag, or standard scrollbars.
   - Only when `scale > fitScale` does the Desk container enable `overflow: auto`. The main browser window shell remains strictly `overflow-hidden` at `100vh`.
3. **Smart Focus-Zoom:**
   - When scale < 0.9 and the user focuses any field on the paper, the desk smoothly eases (180ms cubic-bezier) to ~105% centered on the active section.
   - Pressing `Escape` or clicking on the dot-grid desk background smoothly restores `Fit` mode.

---

## 4. Empirical Verification & Evidence

- **Headless Chromium Automation:** Executed automated Playwright snapshots across `1280x720`, `1440x900`, and `1920x1080` viewports (`docs/voucher-entry/v3/v2-sale/`).
- **DOM & Viewport Assertions:**
  - `footerVisible.top = 758.45px` on `1440x900` (within 900px viewport).
  - Page scroll height strictly equals inner viewport height (`overflow: hidden` on app shell).
  - Caret placement in party search, line descriptions, and notes tested without positional offset.
  - Portalled Radix / Base UI dropdown menus render at crisp 100% UI resolution without inherited transform or zoom distortions.

  - Pressing `Esc`, clicking the desk dot-grid background, or clicking `Fit` smoothly restores fit scale.

4. **Focus Mode (`F` key):**
   - Collapses the app navigation sidebar and collapses the settings rail to maximize desk viewport.
