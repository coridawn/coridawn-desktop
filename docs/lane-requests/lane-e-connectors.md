# Lane E (`feat/connectors-foundation`) — Coordinator Integration Request

No files outside Lane E ownership were modified (`packages/kernel/**`, `packages/db/migrations/**`, `packages/ui/**`, `docs/BACKLOG.md`, `docs/STATE.md` untouched).

## 1. Requested Additive DB Migration (Coordinator assigns next sequential number)

Please add these tenant-isolated tables with `ENABLE` + `FORCE ROW LEVEL SECURITY` (non-`BYPASSRLS` app role policies matching `company_id = current_setting('app.current_company_id', true)::uuid`):

1. **`connector_connection`**
   - `id uuid primary key default gen_random_uuid()`
   - `company_id uuid not null references company(id) on delete cascade`
   - `kind text not null` (`tally_prime`, `whatsapp_cloud`, `meta_commerce`, `slack`, `teams`, `telegram`, `google_workspace`, `microsoft_365`, `shopify`, `ondc`, `webhook_outbound`)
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
   - `idempotency_key text not null unique`
   - `entity_hint text not null`
   - `payload jsonb not null`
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

## 2. Wiring Required After Migration

- In `apps/app/src/app/api/webhooks/whatsapp/route.ts`, map `phone_number_id` → `company_id` via `connector_connection`, persist idempotently into `connector_webhook_event`, and enqueue each `StagedDraftEnvelope` into `ai_staged_changes` (strictly draft-only, never auto-posting).
- In `apps/app/package.json`, add `"@coridawn/connectors": "workspace:*"` when merging Lane E so Next.js resolves the new workspace package cleanly.
