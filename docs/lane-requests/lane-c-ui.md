# Lane C (UI / Mobile / Desktop) — Cross-Lane Requests

Logged per parallel-safety rules so non-owned files (`packages/db/migrations/**`, `packages/kernel/**`, `packages/ai/**`, `packages/connectors/**`, `docs/BACKLOG.md`, `docs/STATE.md`) remain untouched in Lane C.

## 1. Server-Side Workspace Mode Persistence (Coordinator / Lane A)

- **Context:** `P3-01` currently persists `workspaceMode` (`"founder" | "ca_pro"`) in `localStorage` (`coridawn_workspace_mode_v1`) and `document.documentElement.dataset.workspaceMode`.
- **Request:** Add optional `workspaceMode: z.enum(["founder", "ca_pro"]).default("founder")` to `apps/app/src/lib/shell-preferences.ts` cookie schema and user profile table so SSR renders the exact mode with zero client flash.

## 2. Adaptive Post-Scan Action Preferences (Lane B / DB)

- **Context:** `P8-04` renders the instant post-scan action sheet in `apps/app/src/components/mobile/mobile-scanner-sheet.tsx` with 5 static ranked actions.
- **Request:** Expose a lightweight GET/POST endpoint backed by `user_action_preferences` (`tenant_id`, `user_id`, `role`, `context_route`, `action_key`, `frequency`, `last_used_at`) so post-scan actions rank dynamically by user habit.

## 3. Idempotent Offline Outbox Flush Endpoint & Realtime Sync (Lane A / Lane B)

- **Context:** `P8-04` queues offline scans/actions locally with deterministic `idempotencyKey` values in `apps/app/src/components/mobile/offline-outbox.ts`.
- **Request:** Provide an idempotent `/api/capture/outbox` ingestion route and RLS-scoped Supabase Realtime channel (`capture:tenant:{tenantId}`) so phone scans appear on desktop in `<200ms` and offline mutations replay safely without duplicates.

## 4. Shared Team DataGrid Presets Table (Lane A / DB)

- **Context:** `P8-01` added `useSavedGridPresets` in `packages/ui/src/components/data-grid/hooks/useSavedGridPresets.ts` merging team presets with tenant-scoped `localStorage` personal views.
- **Request:** Add a `saved_grid_views` tenant table (with `FORCE RLS`) to persist shared team views across devices.

## 5. Desktop Tally Connector Routing (Lane E / Connectors)

- **Context:** `P8-03` exposes `pingLocalTally` and `sendLocalTallyXml` in `apps/desktop-tauri/src/bridge.ts` targeting loopback `localhost:9000` only.
- **Request:** In `P9-01`, detect `isTauriDesktopRuntime()` and route TallyPrime XML traffic through `sendLocalTallyXml` first, falling back to `Coridawn-Bridge.exe` for browser-only users.
