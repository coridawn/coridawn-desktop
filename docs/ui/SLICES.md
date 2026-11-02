# Final Overhaul V3 — Slices Ledger (`docs/ui/SLICES.md`)

Each slice represents a small, numbered, verified, and committed unit of work (under ~300 changed lines), strictly following Process Rules `P1`–`P10` and the Anti-Slop Checklist.

---

## Slice S0.1: Production Audit & Defect Catalogue (`AUDIT-2.md`)
- **Phase**: Phase 0 (Audit)
- **Goal**: Perform a complete signed-in audit across every route at 1440x900 and 390x844 on a production build. Catalog pass/fail for `R-01` through `R-11`. Determine root cause of the "1 Issue" Next dev overlay (`R-09`).
- **Files Modified/Created**:
  - `docs/ui/AUDIT-2.md`
  - `docs/ui/SLICES.md`
  - `docs/ui/RESUME-UI.md`
- **Acceptance Criteria**:
  - Production servers started with isolated QA database on port 54341.
  - Signed in via QA session harness.
  - Every route evaluated against `R-01`..`R-11`.
  - Root cause of `R-09` documented with fix path.

---

## Slice S0.2: Opening Stock Valuation & Debit Convention Analysis
- **Phase**: Phase 0 (Audit)
- **Goal**: Query database for negative opening values (`R-06`). Find where sign flips (import mapper from Tally debit-negative convention or valuation logic). If in packages/kernel or importer, log in `docs/ui/REQUESTS-TO-QA.md` with failing test; otherwise fix in UI layer.
- **Files Modified/Created**:
  - `docs/ui/AUDIT-2.md`
  - `docs/ui/REQUESTS-TO-QA.md`
- **Acceptance Criteria**:
  - Exact SQL query and results documented in `AUDIT-2.md`.
  - Root cause identified.
  - Confirmed: stock opening VALUE can never display negative.

---

## Slice S1.1: Token Extraction and Shopify Reference Mapping
- **Phase**: Phase 1 (Design System Swap to Shopify Tokens)
- **Goal**: Extract Shopify custom properties from reference stylesheet `docs/ui/main-72252a018601.css` into `docs/ui/SHOPIFY-TOKENS.md` grouped by semantic categories (surface, border, text, interactive, critical, warning, success, info, ai, shadows, radii, spacing, z-index, motion). Cross-check against the 10 critical measurements in the owner's screenshots (`docs/reference/`).
- **Files Modified/Created**:
  - `scripts/extract-ui-tokens.mjs`
  - `docs/ui/SHOPIFY-TOKENS.md`
- **Acceptance Criteria**:
  - 692 custom properties extracted and categorized.
  - 10 pixel cross-checks documented with exact token assignments.
  - Zero PostHog tokens referenced as target values.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Frame radius 16px, Nav #0d1117, button #101010 capsule confirmed? YES
  - 4. Verification script executes cleanly? YES

---

## Slice S1.2: Semantic Tokens in globals.css & Remove PostHog Tokens
- **Phase**: Phase 1 (Design System Swap to Shopify Tokens)
- **Goal**: Update `packages/ui/src/styles/globals.css` with semantic tokens (`--nav-bg: #0d1117`, `--frame-bg: #ffffff`, `--radius-frame: 16px`, `--interactive-primary: #101010`). Purge PostHog tokens (`#eb9d2a`, `#f54e00`, `#f3f4f0`, `#dbded4`, 3px borders). Move `docs/posthog-ui-spec.md` to `docs/archive/`. Update `pnpm ui:lint` M1 rule to block old tokens.
- **Files Modified/Created**:
  - `packages/ui/src/styles/globals.css`
  - `packages/ui/src/components/ui/button.tsx`
  - `scripts/ui-lint.ts`
  - `scripts/ui-harness.ts`
  - `apps/app/src/modules/settings/ai-settings.tsx`
  - `docs/archive/posthog-ui-spec.md`
  - `docs/archive/posthog-ai-ui-spec.md`
- **Acceptance Criteria**:
  - All Shopify semantic tokens defined in `:root` and `.dark`.
  - Zero legacy PostHog tokens or chunky button borders in active code.
  - `docs/posthog-ui-spec.md` and `docs/posthog-ai-ui-spec.md` archived.
  - `pnpm ui:lint --static-only` passes with 0 findings.
  - Typecheck passes across `@indisoftpro/ui` and `@indisoftpro/app`.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Frame radius 16px, Nav #0d1117, button #101010 capsule confirmed? YES
  - 4. M1 lint rule catches legacy tokens and passes cleanly? YES
  - 5. Typecheck passes with 0 errors? YES

---

## Slice S1.3: 3-Layer Visual Architecture Documentation
- **Phase**: Phase 1 (Design System Swap to Shopify Tokens)
- **Goal**: Write `docs/ui/LAYERS-V3.md` defining the Shopify 3-layer architecture (L0 Canvas, L1 Inset Frame, L2 Surfaces/Cards), with screen mappings to reference screenshots and container rules.
- **Files Modified/Created**:
  - `docs/ui/LAYERS-V3.md`
- **Acceptance Criteria**:
  - Clear visual hierarchy rules matching Shopify redesign (L0 `#0d1117`, L1 16px radius frame, L2 12px cards).
  - Explicit prohibitions against card nesting, dashed borders, grey header bands, and monospace.
  - Complete twin mapping table for O1, H1, H2, P1, P2, P3, S1, C1, B1, B2.
- **Anti-Slop Checklist**:
  - 1. Uses extracted Polaris/Shopify tokens exclusively? YES
  - 2. No arbitrary hex or px in components? YES
  - 3. Frame radius 16px, Nav #0d1117, button #101010 capsule confirmed? YES
  - 4. Container rules clearly prohibit card nesting and dashed borders? YES
  - 5. Twin mapping covers all 10 screenshot references? YES

---

## Slice S1.4: Typography Scale & Status Chips
- **Phase**: Phase 1 (Design System Swap to Shopify Tokens)
- **Goal**: Inter Variable typography scale (20/28 page title, 16/24 section, 14/20 body, 13/18 compact/table, 12/16 caption/chips, 11/14 badge/keycap), tabular-nums for numbers, Shopify pill status chips.
- **Files Modified/Created**:
  - `packages/ui/src/styles/globals.css`
  - `packages/ui/src/components/ui/badge.tsx` (or status chip)
- **Acceptance Criteria**:
  - Typography scale strictly matching tokens.
  - Status badges styled as Polaris capsules.


