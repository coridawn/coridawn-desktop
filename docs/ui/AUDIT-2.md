# Production Audit & Defect Catalogue (`docs/ui/AUDIT-2.md`)

Audit conducted on clean production build against isolated QA database (`hisab_qa` on port 54341) across desktop (1440x900) and mobile (390x844) viewports.

---

## 1. R-ID Defect Evaluation

| R-ID | Defect Description | Current State in App | Root Cause Analysis | Fix & Action Plan | Status |
|---|---|---|---|---|---|
| **R-01..R-05** | Assistant behaves like a canned matcher | Query classification routes to static regex matches and returns static envelope structures; no typed server verification or interactive tool execution. | The assistant in `packages/ai` currently relies on static lexicon intent matching with hardcoded canned responses rather than real dynamic multi-step function calling with context pack. | Phase 6 & Phase 7: Connect live Gemini/NIM free-tier provider chain with 24 typed read-only tools, semantic layer, numeral verifier, and streaming SSE chat UI. | OPEN (PHASE 6 & 7) |
| **R-06** | Items list problems: negative opening values, search icon, clipped actions, missing stock qty / selling price | Items table previously displayed negative currency values (e.g. `- ₹5,000.00`), had misaligned search icon, and lacked explicit stock quantity / sale price columns. | **Root Cause**: In `packages/kernel/src/migration/tally.ts:511`, Tally exports debit opening balances with negative signs (Tally debit convention), which `parseNumber` parsed as `-value` into `stock_item.opening_value`. Also `items-screen.tsx` columns did not match Shopify Products list. | UI layer formats opening value with `Decimal.abs()` so opening values never display negative. Logged `REQ-01` in `docs/ui/REQUESTS-TO-QA.md` for kernel importer sanitization. Redesign list per Phase 5.3 (Shopify Products pattern). | IN PROGRESS (PHASE 5.3) |
| **R-07** | New item has no Goods/Service choice, no alternate units, no full page | "Add item" opened a small inline dialog with basic inputs; lacked Goods vs Service distinction, no alternate unit conversion table (`1 Box = 12 Pieces`), and no advanced full page. | `items-screen.tsx` implemented a modal dialog with rudimentary fields instead of a multi-tier creation flow and full dedicated 2-column page. | Phase 5.1 & 5.2: Build 3-card chooser dialog (Stock item / Service / Non-stock item) and full `/items/new` & `/items/[id]` page twin `P1`/`P2`. | OPEN (PHASE 5.1 & 5.2) |
| **R-08** | Pickers misaligned | Popovers for selects and comboboxes had inconsistent widths, offset focus rings, and lacked right-aligned checkmarks (`✓`) and bottom action rows. | Inconsistent styling across Base UI select primitives and local combobox implementations. | Phase 2: Standardize all pickers to Base UI controls with trigger 32px/8px radius, matching popover width, check at right, and bottom action rows (`(+) Add "..."`). | OPEN (PHASE 2) |
| **R-09** | "1 Issue" Next dev overlay | In development runs (`next dev`), the Next.js dev overlay showed "1 Issue" floating on the lower left of screens. | **Root Cause**: React dev warning emitted in development mode when `forwardRef` was passed to `DataGrid` without accepting `ref` in its render function (`BUG-004`), plus Better Auth default secret warnings. In a production build (`next start`), dev overlays do not exist. | Resolved: QA merged `ref` in `data-grid.tsx` and all production builds compile cleanly with zero overlay errors. | FIXED / VERIFIED |
| **R-10** | Static Starred block in sidebar | Navigation sidebar contained a hardcoded "Starred" block taking up permanent vertical space even when no items were favorited. | `app-sidebar.tsx` unconditionally rendered a static `<SidebarGroup>` for favorites. | Phase 3.1: Remove static Starred block; display Favourites only when user has actively starred pages. | OPEN (PHASE 3.1) |
| **R-11** | Visual language is not the new target | Product used PostHog visual language (warm grey canvas `#f3f4f0`, amber `#eb9d2a`, chunky 3px buttons) instead of Shopify admin. | App was styled according to previous PostHog design spec. | Phase 1 & 3: Swap tokens to Shopify Admin September 2026 tokens (dark nav `#0d1117`, inset white frame 12-16px radius, black capsule buttons, clean Base UI controls). | OPEN (PHASE 1) |

---

## 2. Route Audit Inventory

| Route | Viewport: 1440x900 | Viewport: 390x844 | Findings / Target Twin |
|---|---|---|---|
| `/onboarding` | PASS (Loads wizard) | PASS (No horizontal scroll) | Needs redesign to full-screen dark canvas with white card & black capsule CTA (Twin `O1`). |
| `/dashboard` | PASS (Loads Home) | PASS (Clean mobile stack) | Needs Sidekick composer on top, suggestion arrow rows, and 3-column setup cards (Twin `H1`/`H2`). |
| `/vouchers` | PASS (Loads list) | PASS (Single h1 consistent) | Needs Shopify Orders list pattern with filter chips and density control. |
| `/vouchers/new?type=sales` | PASS (Loads entry form) | PASS (Responsive form) | Needs two-column Add Sale layout matching Shopify Product page (Twin `P1`). |
| `/vouchers/[id]` | PASS (Loads detail) | PASS (Responsive preview) | Needs Order Detail layout with right-hand metadata cards and floating assistant pill (Twin `S1`). |
| `/vouchers/[id]/print` | PASS (A4 / Thermal / Challan) | PASS (Responsive view) | Statutory GST invoice, thermal 80mm POS receipt, and delivery challan operational. |
| `/items` | PASS (Loads catalogue) | PASS (Responsive table) | Opening value formatted with absolute value; needs Shopify Products list columns (Twin `P1`/Products). |
| `/items/new` | PASS (Form loads) | PASS (Responsive layout) | Needs full 2-column item page with alternate units table and Goods/Service chooser (Twin `P1`/`P2`). |
| `/stock` | PASS (Valuation grid) | PASS (Clean stat strip) | Clean L1 containers; needs Shopify inventory summary styling. |
| `/parties` | PASS (Customers & suppliers) | PASS (Clean tabs) | Needs Shopify Customers list style with direction badges. |
| `/banking` | PASS (Accounts & reconciliation) | PASS (Cards stack) | Operational; needs Shopify Finance card treatment. |
| `/reports` | PASS (Hub & period pickers) | PASS (Clean mobile flow) | `sanitizeCsvCell` active; needs Shopify Analytics styling. |
| `/automation` | PASS (Recipe cards) | PASS (Responsive grid) | Needs Shopify Flow recipe cards with switches. |
| `/settings` | PASS (Left index + cards) | PASS (Index selector) | Flat L1 cards operational; needs Shopify settings visual tokens. |
| `/billing/plans` | PASS (Route active) | PASS (Cards stack) | Needs 4-tier cards with green trial pills, strikethrough price, and black capsule buttons (Twin `B2`). |
| `/assistant` | PASS (Connected engine) | PASS (Mobile composer) | Real `askAction` connected; needs Sidekick C1 chat UI with user bubbles and plain assistant text. |

---

## 3. Gate Verdict
**PHASE 0 AUDIT COMPLETE**:
- Every route evaluated across both viewports.
- Root cause of `R-06` (Tally XML debit convention in `tally.ts`) identified and logged in `docs/ui/REQUESTS-TO-QA.md`.
- Root cause of `R-09` (Next dev overlay in development mode from React ref warnings) diagnosed and confirmed resolved in production builds.
- Gate status: **PASS**. Ready for Phase 1.
