# Lane E (`feat/connectors-foundation`) — Coordinator Integration Request

No Coordinator-owned paths were modified (`packages/kernel/**`, `packages/db/migrations/**`, `packages/ui/**`, `docs/BACKLOG.md`, `docs/STATE.md`, `apps/app/package.json` untouched).

## 1. Requested Additive DB Migration (Coordinator assigns next sequential number)

Please add these tenant-isolated tables with `ENABLE` + `FORCE ROW LEVEL SECURITY` (non-`BYPASSRLS` app role policies matching `company_id = current_setting('app.current_company_id', true)::uuid`):

1. **`connector_connection`**
   - `id uuid primary key default gen_random_uuid()`
   - `company_id uuid not null references company(id) on delete cascade`
   - `kind text not null` (`tally_prime`, `whatsapp_cloud`, `meta_commerce`, `slack`, `teams`, `telegram`, `discord`, `google_workspace`, `microsoft_365`, `shopify`, `woocommerce`, `ondc`, `webhook_outbound`)
   - `status text not null default 'disconnected'`
   - `direction text not null default 'pull'`
   - `config jsonb not null default '{}'::jsonb` (no raw secrets; secret references or KMS-encrypted blobs only)
   - `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()`
   - Index: `(company_id, kind)`

2. **`connector_webhook_event`**
   - `id uuid primary key default gen_random_uuid()`
   - `company_id uuid not null references company(id) on delete cascade`
   - `source_connector text not null`
   - `external_event_id text not null`
   - `idempotency_key text not null unique` (e.g., `whatsapp:<phone_number_id>:<message_id>`)
   - `entity_hint text not null`
   - `payload jsonb not null`
   - `media_object_key text` (optional GCS `asia-south1` object key for WhatsApp / email bill media)
   - `status text not null default 'received'` (`received` | `staged` | `ignored` | `failed`)
   - `staged_change_id uuid` (optional FK to `ai_staged_changes.id` once finalized)
   - `received_at timestamptz not null default now()`
   - Index: `(company_id, source_connector, received_at desc)`

3. **`connector_sync_log`**
   - `id uuid primary key default gen_random_uuid()`
   - `company_id uuid not null references company(id) on delete cascade`
   - `connection_id uuid not null references connector_connection(id) on delete cascade`
   - `direction text not null`
   - `transport text` (`native_local_xml` | `bridge_v2_relay` | `api`)
   - `pulled_count integer not null default 0`
   - `pushed_count integer not null default 0`
   - `conflict_count integer not null default 0`
   - `parity_report jsonb`
   - `started_at timestamptz not null default now()`, `completed_at timestamptz`
   - Index: `(company_id, connection_id, started_at desc)`

4. **`erp_migration_batch`** *(Wave 2 — P9-02)*
   - `id uuid primary key default gen_random_uuid()`
   - `company_id uuid not null references company(id) on delete cascade`
   - `source text not null` (`busy` | `vyapaar` | `marg` | `zoho_books` | `tally_prime`)
   - `status text not null default 'staged'` (`staged` | `verified` | `applied` | `rolled_back`)
   - `totals jsonb not null default '{}'::jsonb` (`totalDebit`, `totalCredit`, `totalStockValue`)
   - `parity_report jsonb`
   - `warnings jsonb not null default '[]'::jsonb`
   - `created_at timestamptz not null default now()`
   - Index: `(company_id, source, created_at desc)`

5. **`connector_approval_callback`** *(Wave 2 — P9-05)*
   - `id uuid primary key default gen_random_uuid()`
   - `company_id uuid not null references company(id) on delete cascade`
   - `platform text not null` (`slack` | `teams` | `telegram` | `discord`)
   - `approval_id text not null`
   - `action text not null` (`approve` | `reject`)
   - `actor_external_id text not null`
   - `idempotency_key text not null unique`
   - `received_at timestamptz not null default now()`
   - Index: `(company_id, approval_id)`

6. **`outbound_webhook_subscription` & `outbound_webhook_delivery`** *(Wave 2 — P9-06)*
   - `outbound_webhook_subscription`: `id`, `company_id`, `target_url`, `event_types jsonb`, `secret_ref text` (KMS/secret ref only), `is_active boolean`, `created_at`
   - `outbound_webhook_delivery`: `id`, `company_id`, `subscription_id`, `delivery_id text unique`, `event_type text`, `attempt integer`, `next_retry_at timestamptz`, `http_status integer`, `status text`, `created_at`
   - Indexes: `(company_id, is_active)` and `(company_id, status, next_retry_at)`

## 2. Wiring Required After Migration

- Pass a `WhatsAppWebhookStorageAdapter` into `createWhatsAppWebhookPostHandler(adapter)` (in `apps/app/src/features/integrations/whatsapp-webhook.ts`) from `apps/app/src/app/api/webhooks/whatsapp/route.ts` to map `phone_number_id` → `company_id`, persist idempotently into `connector_webhook_event`, upload media descriptors to GCS `asia-south1`, and stage drafts into `ai_staged_changes`.
- Similarly inject adapters into `createMetaCommerceWebhookPostHandler` (`meta-commerce-webhook.ts`) and `createChatApprovalsPostHandler` (`chat-approvals-webhook.ts`). All `route.ts` files strictly export HTTP verbs (`GET`/`POST`) and `dynamic` only.
- In `apps/app/package.json`, add `"@coridawn/connectors": "workspace:*"` when merging Lane E.
