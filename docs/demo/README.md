# Indisoftpro Showcase Demo Companies

Two deterministic, service-seeded demo companies designed for live product walkthroughs, accountant reviews, and automated verification:

1. **Showcase Company (`--company=showcase`)**: **Aranya Crafts & Gifting Private Limited** (`aranya-crafts`)
   - Full-featured manufacturing + trading + retail + corporate gifting business in Gurugram, Haryana (`06`).
   - 8 RBAC personas, 5 godowns, 10 stock groups, 123 items (serial/batch/BOM/services), 45 customers + 20 suppliers, 13 profit centres, 31 cost centres, 4 SKFs, 2 monthly allocation cycles, Original + Revised budgets, 4-slab PO release strategy, 20 months of transactions (660+ vouchers, Prior FY closed & period-locked), bank reconciliation, mock e-Invoice/e-Way, GSTR-2B reconciliation, and per-persona Starred favorites.
2. **Starter Companion (`--company=starter`)**: **Sharma Tiffin & Catering (Demo)** (`sharma-tiffin`)
   - Proprietorship composition-GST starter workspace with Simple Mode defaults, CPC disabled, 15 items, 15 parties, and ~40 current-FY transactions.

## Quick Commands

```powershell
pnpm demo:seed -- --as-of=2026-11-21
pnpm demo:rebuild -- --company=showcase --as-of=2026-11-21
pnpm demo:verify -- --company=showcase --as-of=2026-11-21
pnpm demo:guide-check
pnpm demo:credentials
pnpm demo:remove -- --company=all
```

## Documentation Index

- [DEMO-GUIDE.md](./DEMO-GUIDE.md) — Presenter script & click-by-click walkthroughs
- [DATA-DICTIONARY.md](./DATA-DICTIONARY.md) — Personas, masters, CoA, CPC tree, and PO slabs
- [GOLDEN-NUMBERS.md](./GOLDEN-NUMBERS.md) — Exact verified financial & operational invariants
- [INDI-PROMPTS.md](./INDI-PROMPTS.md) — 15 curated Indi AI prompts with expected tools
- [CA-REVIEW.md](./CA-REVIEW.md) — Statutory & GST rate verification notes (`AI-verified` / `CA-review pending`)
- [KNOWN-LIMITS.md](./KNOWN-LIMITS.md) — Intentional sandbox boundaries and non-goals
- [../../demo/import-pack/README.md](../../demo/import-pack/README.md) — 9 bulk-import test files (each with 1 intentional error row)
