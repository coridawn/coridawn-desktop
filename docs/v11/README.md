# Indisoftpro v11 — Accountant Review Release Notes

Branch: `v11-accountant-review` (local only — not pushed).

## 1. Migrations Added (Applied to Dev & QA DBs)

| Migration                                           | Scope   | Summary                                                                                                                                                                                                                                                                           |
| --------------------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `202611200030_v11_phase1-godown-integrity.sql`      | Phase 1 | `company.multi_godown_enabled`, `company.constitution_other`, optimistic `version` columns, `goods_receipt_note.idempotency_key`, `grn_line.purchase_order_id`, `grn_purchase_order` (RLS enabled + forced), NULL godown backfills.                                               |
| `202611200100_v11_phase2-ledger-classification.sql` | Phase 2 | `account.ledger_kind` (`general` \| `customer` \| `supplier`), recursive backfill fixing `OWNER_CAP` (`is_party = false`, `ledger_kind = 'general'`), `is_system = true` on reserved system accounts.                                                                             |
| `202611200120_v11_phase4-credit-due-date.sql`       | Phase 4 | `purchase_order.credit_days`, `voucher.credit_days`, `voucher.due_date`, `voucher.due_date_source`, `bill_allocation.credit_days`, legacy sales/purchase due-date backfill (`due_date_source = 'migrated'`).                                                                      |
| `202611200135_v11_phase6-po-release-strategy.sql`   | Phase 6 | `po_release_strategy`, `po_release_strategy_version`, `purchase_order_revision`, `purchase_order_approval`, `purchase_order_approval_event` (all with `ENABLE + FORCE ROW LEVEL SECURITY`), `purchase_order.release_strategy_version_id`, `purchase_order.current_approval_step`. |

### Rollback Guidance

All v11 migrations are additive (new columns with safe defaults + new RLS-protected tables). Existing posted vouchers and stock ledger entries are never mutated destructively. For legacy companies with mis-assigned `Main Location` stock movements prior to v11, run:

```powershell
# Dry-run report (default — makes no writes)
pnpm tsx scripts/v11-godown-reconcile.ts --company-id <uuid>

# Apply audited corrective stock transfers
pnpm tsx scripts/v11-godown-reconcile.ts --company-id <uuid> --apply
```

## 2. GSTIN Auto-Fetch Environment Variables (Names Only)

The GSTIN lookup provider (`packages/services/src/gst/gstin-lookup.ts` and `POST /api/gstin/lookup`) reads:

- `GSTIN_PROVIDER` (preferred) or `INDI_GSTIN_PROVIDER` (`auto` | `mock` | `sandbox` | `manual`)
- `SANDBOX_API_KEY`, `SANDBOX_API_SECRET` (for live Sandbox.co.in GSP)
- `GSP_BASE_URL`, `GSP_CLIENT_ID`, `GSP_CLIENT_SECRET` (for legacy GSP adapter)

When `GSTIN_PROVIDER=mock`, deterministic mock fixtures (including `06AAJCT1081G1ZF` → `DEV ENTERPRISES PRIVATE LIMITED`, Haryana, Private Limited Company, Active) are returned without hitting external networks.

## 3. PO Approval Workflow State Machine

```mermaid
stateDiagram-v2
    [*] --> draft
    draft --> approved: Auto-approved (slab <= ₹5,000 or strategy disabled)
    draft --> pending_approval: Submitted (pinned to active strategy version)
    pending_approval --> pending_approval: Approver approves step k (k < N)
    pending_approval --> approved: Final approver approves step N
    pending_approval --> returned: Approver returns with mandatory reason
    returned --> pending_approval: Maker edits & resubmits
    pending_approval --> cancelled: Approver cancels PO
    approved --> partially_received: Partial GRN posted
    approved --> fully_received: Full GRN posted
    partially_received --> fully_received: Final GRN posted
```

## 4. Verification Suite

```powershell
pnpm --filter @indisoftpro/services exec vitest run \
  src/__tests__/v11-godown-integrity.test.ts \
  src/__tests__/v11-ledger-classification.test.ts \
  src/__tests__/v11-constitution-gstin.test.ts \
  src/__tests__/v11-credit-due-date.test.ts \
  src/__tests__/v11-voucher-visibility.test.ts \
  src/__tests__/v11-po-release-strategy.test.ts \
  src/__tests__/procurement-po-grn.test.ts
```
