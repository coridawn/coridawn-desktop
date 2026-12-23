# Coridawn Autonomous Build State

- **Active Integration Branch:** `main` (current integration branch: `feat/integrate-pass1-connectors-ai`, ready to merge green)
- **Last Completed Task:** Integration Pass 1 — Lane E (`feat/connectors-foundation`) + Lane B (`feat/ai-capture-foundation`) merged, 10 new RLS tables migrated, Drizzle draft-only webhook adapters wired, all 10 verification gates GREEN
- **Next Queued Task:** Integration Pass 2 (remaining foundation lanes A/C/D/F), plus `P0-01` security advisories PR
- **Blocked / Needs Human:** None
- **CA/CMA Sign-Off Pending:** See `docs/ca-signoff.md`

## Integration Pass 1 Verification Scorecard (`feat/integrate-pass1-connectors-ai`)

| Gate | Status | Verified Result |
| --- | --- | --- |
| `pnpm typecheck` | PASS (`0`) | 17/17 packages |
| `pnpm lint` | PASS (`0`) | 16/16 packages (0 errors); `check-colors` OK (1,472 files, 0 violations); `check-privacy` OK (461 files, 0 violations) |
| `pnpm verify:schema-drift` | PASS (`0`) | 234 SQL tables vs 234 Drizzle TS tables, 0 divergences |
| `pnpm verify:rls` | PASS (`0`) | 234 tables, 11 views, 12 `SECURITY DEFINER` functions, 0 violations |
| `pnpm verify:invariants` | PASS (`0`) | 18/18 tests across 4 files |
| `pnpm test:audit` | PASS (`0`) | 32/32 passed (`kernel` 8/8, `tax` 3/3, `services` 21/21, 0 skipped) |
| `pnpm exec turbo run test --concurrency=2` | PASS (`0`) | 15/15 packages (`@coridawn/connectors`: 3/3 files, 32/32 tests; `@coridawn/ai`: 16/16 files, 171/171 tests; `@coridawn/db`: 5/5 files, 20/20 RLS tests) |
| `pnpm build` | PASS (`0`) | `@coridawn/accounts` + `@coridawn/app` built cleanly (2/2) |
| `node scripts/gen-modules.mjs --check` | PASS (`0`) | 6 modules up to date |
| `pnpm qa:bundle-check` | PASS (`0`) | No QA session route or secret marker in either production bundle |

## Pass 1 Schema & Adapter Summary

- **Migration:** `packages/db/migrations/202612232340_pass1_connectors-and-ai-capture.sql` (104 known lane migrations)
- **Lane E tables (`packages/db/src/schema/connectors.ts`):** `connector_connection`, `connector_webhook_event`, `connector_sync_log`, `erp_migration_batch`, `connector_approval_callback`, `outbound_webhook_subscription`, `outbound_webhook_delivery`
- **Lane B tables (`packages/db/src/schema/ai-capture.ts`):** `user_action_preferences`, `ai_credit_ledger`, `erp_playbook_rule` (with `auto_post_allowed = false` CHECK constraint)
- **RLS Policy:** Every new table enforces `ENABLE` + `FORCE ROW LEVEL SECURITY` using `app.company_id` isolation, with grants to `app`, `indisoftpro_app`, and read-only `report_reader`.
- **Webhook Adapters:** `apps/app/src/features/integrations/webhook-storage-adapters.ts` wired into `whatsapp`, `meta-commerce`, and `chat-approvals` `route.ts` files (strictly draft-only into `ai_staged_changes`, deduplicated via `connector_webhook_event.idempotency_key`).
- **Privacy Fixture Fix:** Replaced 2 unapproved GSTIN literals in `packages/connectors/src/__tests__/wave2-connectors.test.ts` with `27SYNTH0000A1Z5` / `27SYNTH0000B1Z4`.
