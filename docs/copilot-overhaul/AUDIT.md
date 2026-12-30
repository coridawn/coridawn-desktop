# Copilot & Stock Group Fixes — Technical Audit (Phase 0)

**Date:** 2026-11-26  
**Branch:** `fix/production-readiness` (parallel-isolated from `D:\wt-gamify` on `feat/gamification`)

---

## 1. Stock Group Unfiltered Table Root-Cause Diagnosis

### Observed Symptom

When switching `Inventory -> Stock groups` to **Table** view without any search query, newly created, edited, or beyond-top-10 stock groups are missing from the visible table, whereas typing the group name into the search box immediately makes the record appear.

### Exact Code Root Causes

1. **Silent 10-Row Pagination Truncation in `apps/app/src/modules/stock/masters-workspace.tsx`:**
   - Lines 832–862 initialize `unitTable`, `groupTable`, `categoryTable`, `godownTable`, and `batchTable` with `features: dataGridFeatures` (`packages/ui/src/components/reui/data-grid/data-grid.tsx`).
   - `dataGridFeatures` includes TanStack Table's `rowPaginationFeature`, whose default `pagination.pageSize` is `10`.
   - `masters-workspace.tsx` lines 1042–1223 wrap each grid inside `<DataGrid>` + `<DataGridScrollArea><DataGridTable /></DataGridScrollArea>` **without** rendering `<DataGridPagination />` and **without** setting a larger `initialState.pagination.pageSize`.
   - Result: Unfiltered lists > 10 rows are silently truncated at row 10 with zero pagination controls or total-count indicator. When a search filter is typed (`filteredGroups` shrinks to ≤ 10 rows), rows beyond index 9 collapse into page 1 and suddenly become visible. (Sibling tabs `units`, `categories`, `godowns`, and `batches` share the exact same defect.)
   - Additionally, changing `search` or switching view tabs without resetting `pagination.pageIndex` to `0` can strand users on empty pages if they were previously on page 2+.
2. **Missing Next.js Route Revalidation in `apps/app/src/app/(shell)/items/actions.ts`:**
   - `saveStockGroupAction`, `deleteStockGroupAction`, `saveStockCategoryAction`, `deleteStockCategoryAction`, `saveGodownAction`, `deleteGodownAction`, `saveUnitAction`, `deleteUnitAction`, and `saveItemAction` do not call `revalidatePath` after successful writes, relying exclusively on client `router.refresh()`. Adding `revalidatePath` on `/c/[companySlug]/inventory/*` and `/items` layouts keeps RSC caches coherent across client navigation.
3. **Database Service Verification (`packages/services/src/stock/masters.ts` lines 3135–3160):**
   - `listStockGroups(scope)` queries `WHERE gr.company_id = ${scope.companyId}::uuid` with no `parent_id IS NULL` filter and no `LIMIT`, ordered by `COALESCE(gr.depth, 1) ASC, gr.parent_name NULLS FIRST, gr.name ASC`. Thus DB queries already return all root and nested child groups; truncation happened in the UI table layer.

---

## 2. Coridawn Copilot Failure Autopsy

### Component Inventory

- Prompt Builder & Core AI SDK wrapper: `packages/ai/src/sdk/{prompt.ts, chat-stream.ts, provider.ts, intent-router.ts, redaction.ts}`
- Tool Execution & Portfolio Layer: `packages/services/src/ai/{sdk-tools.ts, portfolio.ts, executor.ts, companies.ts, chat.ts}`
- API Routes: `apps/app/src/app/api/assistant/{chat, transcribe, feedback, attachments, mentions, stream}/route.ts`
- Copilot UI: `apps/app/src/components/shell/{ai-panel.tsx, ai-panel-context.tsx}` and `apps/app/src/components/assistant/{indi-workspace.tsx, indi-message-parts.tsx, live-dom-context.ts}`

### Diagnosed Failure Modes

1. **Empty-Company Hallucination & Grounding Gaps (`packages/ai/src/sdk/prompt.ts`):**
   - `CompactPromptInput` injects company name and GSTIN, plus active DOM snippet, but does **not** pass an authoritative server-queried entity snapshot (`parties`, `items`, `stockGroups`, `vouchers` counts) or user's authorized companies list. When a workspace has `0` parties/items/vouchers, Gemini can fall back to generic illustrative company/item examples unless explicitly told the workspace counts are zero.
   - `feat/gamification` adds an optional `personaToneBlock?: string | null` appended strictly after `CORE RULES`. This hook MUST be preserved verbatim so parallel merges stay conflict-free.
2. **Raw Tool Slug Leakage & Broken Suggestion Clicks (`packages/ai/src/sdk/chat-stream.ts`, `packages/services/src/ai/sdk-tools.ts`, `indi-message-parts.tsx`):**
   - When `ask_clarifying_question` or model output emits tool identifiers (`draft_invoice`, `create_item_draft`, `stage_draft_item`), option payloads or streamed text can echo raw snake_case slugs back into chat bubbles instead of natural human replies.
3. **Missing Multi-Company & Settings/Inventory Hierarchy Tools (`packages/services/src/ai/sdk-tools.ts`):**
   - `sdk-tools.ts` has single-company tools (`get_sales`, `get_receivables`, etc.) but lacks `search_stock_groups`, `read_company_settings`, `list_my_companies`, `get_cross_company_summary`, `compare_my_companies`, `manage_todo_plan`, structured `stage_draft_*` workspace change producers, and `verify_committed_changes`.
   - `portfolioOverview` in `portfolio.ts` aggregates companies sequentially via `listUserCompanies`, so Copilot tools must enforce explicit `membership` checks per requested `companyId` with `withTenantTx`.
4. **Sidekick UI/UX Gaps (`indi-workspace.tsx`, `indi-message-parts.tsx`, `ai-panel.tsx`):**
   - Conversation viewport always auto-sticks to bottom; sending a user turn does **not** scroll the user's message to the top of the panel with reading space below.
   - Streaming Markdown renders raw deltas without incremental gradient mask-in smoothing (`mask-image` sweep) or block buffering for partial `**`/`###` tokens.
   - Clarification questions render inline inside the scroll stream instead of docking cleanly directly above the composer with keyboard (`1`–`9`) shortcuts and custom input.
   - No pinned collapsible **To-dos** card at top of chat panel, no staged **Workspace changes** preview/review mode (`Start review` -> semantic preview frame -> `Save` -> auto-verification turn), no Web Audio DSP noise-suppression chain in voice mode, and feedback lacks actionable reason chips + inspectable preference memory (`ai_message_feedback`, `ai_user_preference_memory`, `ai_eval_candidate`).

---

## 3. Shared-File Overlap & Risk Notes

Tracked live in `docs/copilot-overhaul/SHARED-EDITS.md`. Key rule: **never** touch `packages/gamification/**`, `docs/gamification/**`, gamification migrations, `/swipe`, `app-frame.tsx`, `frame-header.tsx`, `home-view.tsx`, or `settings/[[...section]]/page.tsx`.
