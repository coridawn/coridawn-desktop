# Indisoftpro

AI-first accounting, inventory, GST, and management accounting platform for Indian small and mid-sized businesses.

## Quick Start

```powershell
pnpm install
pnpm db:migrate
pnpm dev
```

## Showcase Demo Companies

Indisoftpro includes deterministic, service-seeded demo companies for product walkthroughs, accountant reviews, and QA:

- **Aranya Crafts & Gifting Private Limited** (`aranya-crafts`) — Full-featured 20-month manufacturing & gifting showcase with GST, e-Invoicing, e-Way bills, bank reconciliation, cost & profit centres, allocation cycles, budgets, and PO release approvals.
- **Sharma Tiffin & Catering (Demo)** (`sharma-tiffin`) — Simple Mode composition-GST starter company.

See [docs/demo/README.md](docs/demo/README.md) for setup, personas, and walkthrough instructions.

### Demo CLI Commands

```powershell
pnpm demo:seed -- --company=all
pnpm demo:rebuild -- --company=all
pnpm demo:verify -- --company=showcase
pnpm demo:reset -- --company=all --yes
pnpm demo:guide-check
```
