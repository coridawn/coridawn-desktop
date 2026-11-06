# Design Reconciliation: Single Design Law

> **Authority**: `docs/ui/DESIGN-CONTRACT.md` is the sole design law of Indisoftpro.

## 1. Superseded Rules and Documents

During the merge between `qa-hardening` and `final-overhaul`, all legacy styling references and contradicting docs were identified, archived, or rewritten:

1. **`docs/posthog-ui-spec.md` and `docs/posthog-ai-ui-spec.md`**:
   - Archived to `docs/archive/posthog-ui-spec.md` and `docs/archive/posthog-ai-ui-spec.md`.
   - Reason: Superseded by the Shopify Admin September 2026 redesign (Final Overhaul V3) documented in `docs/ui/DESIGN-CONTRACT.md`.
2. **`docs/ui/LAYERS.md`**:
   - Rewritten to align exactly with `docs/ui/DESIGN-CONTRACT.md`.
   - Updated L0 canvas from `#f3f4f0` (legacy PostHog grey) to `--nav-bg` `#0d1117` with `--frame-gutter: 6px`.
   - Updated L1 frame radius from 8px to 16px (`--radius-frame: 16px`).
   - Replaced legacy references to 3D button-edges with strict capsule primary CTA policy.
3. **Chunky Buttons & Legacy Tokens**:
   - Machine rule `M1.no-chunky-button-border` and `M1.no-legacy-tokens` in `scripts/ui-lint.ts` enforce the ban on `border-b-3`, `button-edge`, `button-border`, and obsolete PostHog tokens (`#eb9d2a`, `#f54e00`, `#f3f4f0`, `#dbded4`).
   - Every primary CTA is a black capsule button (`rounded-full bg-primary text-primary-foreground px-4 h-8 sm:h-9 hover:bg-primary/90 font-medium text-xs sm:text-sm`).
   - Exactly one primary CTA per screen/view.
4. **Typography**:
   - Inter Variable font exclusively across main app screens. Zero monospace in main app pages (`M1.no-font-mono`, `M2.no-mono-in-main`); monospace restricted to cryptographic IRN, HMAC keys, and JSON blocks via `<Code>` / `<CodeBlock>`.
5. **Component Libraries**:
   - Base UI primitives via `@coss/...`, styled with Polaris tokens.
   - Dual icon convention: Stroke icons via `Hugeicons` (`hugeicons-react`), filled/duotone icons via `Lucide` (`lucide-react`), consumed via `@indisoftpro/ui/components/ui/icons` as `Stroke.*` and `Fill.*`. Never mixed in a single component.

## 2. Verification

- `pnpm ui:lint` validates all M1 and M2 rules.
- ESLint and TypeScript checks pass across `packages/ui` and all consumer apps.
