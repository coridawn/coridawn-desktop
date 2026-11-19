# Indi Assistant — Codebase, Latency & Model Audit (`Step 0`)

Date: 2026-11-17  
Branch: `indi-final`  
Scope: End-to-end audit of `Indi` across `@indisoftpro/ai`, `@indisoftpro/services`, `@indisoftpro/ui`, `@indisoftpro/app`, and live provider endpoints.

---

## 1. Existing Architecture Inventory

| Layer                                         | Current Files                                                                                                                                                                                                                                                                                                                                               | Current Role                                                                                                                                                                                                                           |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core AI library (`@indisoftpro/ai`)           | `packages/ai/src/agent-loop.ts`, `router.ts`, `models-config.ts`, `assistant.models.ts`, `adapters/vertex-ai.ts`, `adapters/gemini.ts`, `adapters/gemini-wire.ts`, `adapters/openai-compatible.ts`, `adapters/local-fallback.ts`, `sanitizer.ts`, `assistant.identity.ts`, `knowledge/app-atlas.ts`, `tools.ts`, `intent.ts`, `provider.ts`, `grounding.ts` | Custom provider router, hand-rolled fetch adapters, regex fast-paths, 5-step synchronous tool loop, disclosure regex scrubbing, static route atlas. **Does not use Vercel AI SDK (`ai`, `@ai-sdk/react`, `@ai-sdk/google-vertex`).**   |
| Services (`@indisoftpro/services`)            | `packages/services/src/ai/answer.ts`, `executor.ts`, `chat.ts`, `config.ts`, `learning.ts`, `reports.ts`, `companies.ts`, `glossary.ts`, `overlap.ts`, `portfolio.ts`                                                                                                                                                                                       | Executes 25+ Drizzle accounting/report/draft tools against Postgres via `withTenantTx`; stores chat threads in `ai_chat` / `ai_message` / `ai_tool_call`, config in `ai_config`, notes/feedback in `company_ai_notes` / `ai_feedback`. |
| UI Primitives (`@indisoftpro/ui`)             | `packages/ui/src/components/ai/{conversation,message,trace,prompt-input,suggestion,markdown,navigation-action-card,generative-report-card}.tsx`                                                                                                                                                                                                             | Custom hand-rolled chat primitives (`react-markdown` + `remark-gfm`, manual `MutationObserver` scroller, custom `PromptInput` without attachment pills or `@mention` picker).                                                          |
| App Duplicate Primitives (`@indisoftpro/app`) | `apps/app/src/components/ai-elements/{message,message-scroller,reasoning,suggestion,trace}.tsx`, `apps/app/src/components/assistant/streaming-text.tsx`                                                                                                                                                                                                     | Second parallel set of custom AI UI primitives used by `/assistant` and `answer-card.tsx`.                                                                                                                                             |
| App Integration & Routes                      | `apps/app/src/components/shell/ai-panel.tsx`, `ai-panel-context.tsx`, `apps/app/src/modules/ai/{assistant-screen,answer-card}.tsx`, `apps/app/src/app/api/assistant/stream/route.ts`, `apps/app/src/lib/ai-context.ts`, `apps/app/src/app/(shell)/assistant/actions.ts`                                                                                     | Manual `fetch("/api/assistant/stream")` SSE reader, `AnswerCard`, full-page `/assistant` workspace, server actions for chat history & bill draft scanning.                                                                             |
| Database Migrations (`packages/db`)           | `202610311500_lane-d-ai_chat-tables.sql`, `202611011000_lane-d-ai_hosted-usage.sql`, `202611031600_lane-d-ai_notes-and-feedback.sql`, `drizzle/0018_ai_notes_and_feedback.sql`                                                                                                                                                                              | Tenant-isolated RLS tables (`ai_chat`, `ai_message`, `ai_tool_call`, `ai_config`, `ai_glossary`, `ai_report`, `company_ai_notes`, `ai_feedback`).                                                                                      |

---

## 2. Empirical Provider & Model Findings (Live Probe on `indisoftpro-erp`)

Live HTTP requests executed on 2026-11-17 (without printing credentials):

### Google Cloud Vertex AI (`GOOGLE_VERTEX_PROJECT=indisoftpro-erp`)

- **OAuth2 Service Account RS256 Token Exchange**: **Succeeded** in `306 ms`.
- **Gemini 2.0 & 2.5 Publisher Models (`asia-south1`, `us-central1`, `global`, `asia-southeast1`, `us-east4`, `europe-west1`)**: All tested IDs (`gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.5-pro`, `gemini-2.0-flash`, `gemini-2.0-flash-001`, `gemini-2.0-flash-lite-001`, `gemini-1.5-flash`) returned **HTTP 404** (`Publisher model ... was not found or your project does not have access to it`).
- **Gemini 3 Publisher Models on `location=global`**:
  - **`gemini-3-flash-preview` (`global`, `v1` & `v1beta1`)**: **HTTP 200 OK**.
    - Streaming with `thinkingConfig: { thinkingBudget: 0 }`: **TTFT = 613 ms**, **total = 1,331 ms** (192 chars).
    - Streaming with `thinkingConfig: { thinkingLevel: "minimal" }`: TTFT = 1,373 ms, total = 2,046 ms.
    - Streaming with `thinkingConfig: { thinkingLevel: "low" }`: TTFT = 2,847 ms, total = 2,913 ms.
  - **`gemini-3.1-pro-preview` (`global`, `v1` & `v1beta1`)**: **HTTP 200 OK** (`1,840 ms` non-streamed probe).
- **Vertex AI Embeddings (`asia-south1` Mumbai)**:
  - `text-embedding-005`: **HTTP 200 OK** (`353 ms`).
  - `gemini-embedding-001`: **HTTP 200 OK** (`294 ms`).
  - `text-embedding-004`: **HTTP 200 OK** (`567 ms`).

### Google AI Studio (`GEMINI_API_KEY`)

- `gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.0-flash`: **HTTP 402** (_"Your prepayment credits are depleted."_). Completely non-viable until funded; removed from primary runtime path.

### NVIDIA NIM (`NVIDIA_API_KEY`, fallback)

- `GET /v1/models`: **HTTP 200** (32 models listed).
- Legacy configured models in `models-config.ts`: `meta/llama-3.3-70b-instruct` (**HTTP 410 Gone**), `meta/llama-3.1-8b-instruct` (**HTTP 410 Gone**), `qwen/qwen2.5-72b-instruct` (**HTTP 404**).
- Active working models verified live:
  - `nvidia/nemotron-3.5-bolt-e4b`: **HTTP 200**, **TTFT = 363 ms**, **total = 499 ms** (non-reasoning fast model).
  - `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`: **HTTP 200** (`585 ms`), slow reasoning model emitting `reasoning_content`.

---

## 3. Root Causes of Reported Defects

### A. Why Indi is Slow (~10 seconds, even on simple turns)

1. **Broken Provider Cascade Before First Healthy Call**: `AiProviderRouter` tries `vertex` first with `gemini-2.5-flash` / `gemini-2.0-flash-001` across 3 locations (`global`, `us-central1`, `us-central1`) — every call fails with HTTP 404 until the 6s budget exhausts (`vertex-ai.ts:216`). Next, `gemini` fails with HTTP 402. Next, `nvidia` fails HTTP 410/404 across candidate slugs, runs `GET /models`, and falls back to `nemotron-3-nano-omni-30b-a3b-reasoning` which thinks in `reasoning_content` for several seconds before emitting the first visible `content` token.
2. **Blocking Sequential Server Setup**: `askForTenant()` (`apps/app/src/lib/ai-context.ts:98`) awaits `ensureBootModelCheck()` (which probes the depleted AI Studio key), then sequentially queries `configStore.get()`, `configStore.reserveHostedCall()`, and `stream/route.ts` awaits `chats.get()`/`chats.create()` before even starting the model.
3. **High-Latency Reasoning Defaults & Uncached Mega-Prompt**: `buildSystemPrompt()` embeds full company metadata + entire `APP_ROUTE_ATLAS` + all 30+ JSON tool schemas on every call without Vertex context caching or thinking budget caps.
4. **Simulated Delay on Non-Streamed Replies**: `stream/route.ts:174-182` replays non-streamed text word-by-word with `await sleep(15)` per whitespace/word token.
5. **Narrow Fast-Path Coverage**: Only strict regex greetings/model-inquiries bypass the LLM; common navigation commands, capability queries, and help queries trigger multi-second LLM calls.

### B. Why Replies Cut Off Mid-Sentence / Garble Markdown

1. **Total-Request Timeout Treated as Provider Timeout**: `packages/services/src/ai/answer.ts:263` sets `perProviderTimeoutMs: 8_000`, which `composeTimeoutSignal` attaches as a hard `AbortSignal.timeout(8_000)` covering the **entire SSE stream duration**. Any turn whose model thinking + streaming exceeds 8 seconds aborts cleanly mid-sentence (for example, truncating item 3 of a numbered list).
2. **No `finishReason === "length"` Continuation or Warning**: `gemini-wire.ts` / `openai-compatible.ts` yield `{ type: "finish", reason: "length" }`, but `agent-loop.ts` ignores `reason === "length"` and returns incomplete prose.
3. **Chunk-Level Markdown & Spacing Corruption**: Running regex replacements (`sanitizeModelDisclosure`, `stripUuidsFromDelta`) independently per partial SSE chunk rather than buffered markdown / Streamdown rendering produces missing inter-token spaces (`"Here'syour sales summary forFY 2026-27"`) and unparsed inline `###` / `---` / broken pipe tables (visible in QA screenshots).

### C. Why Raw Chain-of-Thought / Internal Reasoning Leaks

1. **Explicit `envelope.thought` Rendering**: `gemini-wire.ts` and `openai-compatible.ts` emit `thought-delta` / `reasoning_content` into `stepThought` -> `envelope.thought` -> `answer-card.tsx:726` -> `StreamingText` (`streaming-text.tsx:37-64`), rendering internal model scratchpad text inside the UI under `"Thought for 1s"`.
2. **Inline `<think>` Tags on Fallback Models**: Reasoning-enabled fallback models on NVIDIA or raw JSON tool leakage can appear in `delta.content` when reasoning is not explicitly disabled/stripped before streaming to the client.
3. **Unfriendly Step Labels & System Prompt Leakage Surface**: When provider metadata or fallback steps show raw labels, internal execution details become visible instead of concise human-readable `Task` / `Tool` progress indicators.

### D. UI, Grounding, Voice, Attachments & Security Gaps

1. **Hand-Rolled Split UI Components**: `@indisoftpro/ui/components/ai` and `apps/app/src/components/ai-elements` duplicate custom components instead of unified official `shadcn/ui` AI Elements (`Conversation`, `Message`, `MessageResponse` / Streamdown, `PromptInput`, `Reasoning` kept non-CoT/collapsed or clean `Task`, `Tool`, `Sources`, `Confirmation`, `SpeechInput`, `Persona`, `Suggestion`, `Attachments`).
2. **Fake Voice Button**: `ai-panel.tsx:862` wires `onVoiceClick` to `() => void submit("Show this month's sales")`.
3. **No Help Knowledge Base (`/content/help/*.md`)**: Answers rely purely on LLM memory plus a thin route atlas (`app-atlas.ts`), causing inaccurate UI instructions and stale routes (e.g., `/automations` in `answer-card.tsx:808` vs actual `/automation` route in `apps/app/src/app/(shell)/automation/page.tsx`, `/books/accounts` vs `/accounts`).
4. **Missing `@mention` Picker & General Chat File Attachments**: Only supplier-bill drag/drop auto-scan exists; users cannot attach arbitrary CSV/XLSX/PDF/images to discuss in chat or `@mention` parties/items/vouchers/reports.
5. **No Per-Tenant Monthly Token Budget Enforcement / TTFT Observability**: Only a flat 20-calls/day counter exists in `ai_config`, with zero TTFT/total latency telemetry or `Ctrl+Shift+D` debug overlay.

---

## 4. Target Architecture Summary (Steps 1–8)

1. **AI SDK + Live Vertex Provider (`Step 1`)**: Adopt Vercel AI SDK (`ai`, `@ai-sdk/react`, `@ai-sdk/google-vertex`, `@ai-sdk/openai-compatible`), configure `INDI_MODEL_FAST=gemini-3-flash-preview` (with `thinkingBudget: 0`), `INDI_MODEL_SMART=gemini-3.1-pro-preview` (Vertex `location=global`), `INDI_MODEL_FALLBACK=nvidia/nemotron-3.5-bolt-e4b` (or verified fast NIM model) triggered automatically at 4s TTFT timeout or provider error, Vertex `text-embedding-005` (`asia-south1`) for help embeddings, context caching, per-tenant RPM & monthly token budget, and `pnpm indi:doctor`.
2. **Sub-800ms Speed Path (`Step 2`)**: `< 10 ms` zero-LLM Intent Router sharing the Ctrl+K route registry, parallel retrieval + auth/context resolution, compact `< 1,500`-token system prompt, parallel read tools (max 5 steps), TTFT/total timing + `Ctrl+Shift+D` debug overlay.
3. **Grounded `/content/help/*.md` KB (`Step 3`)**: Comprehensive Markdown help docs audited 1:1 against real routes & button labels in `apps/app`, hybrid BM25 + Vertex embedding retrieval `< 50 ms`, clickable source chips + `"Open <screen>"` action card, CI route/label verifier `pnpm help:verify`.
4. **Official AI Elements UI (`Step 4`)**: Install/integrate `shadcn/ui` AI Elements components styled strictly with `@indisoftpro/ui` tokens & Hugeicons/Lucide rules (`AGENTS.md` + ReUI), unified across `AiPanel` and `/assistant`.
5. **Real Voice (`Step 5`)**: Web Speech API (`en-IN`, `hi-IN`) dictation + Gemini audio transcription fallback + Gemini Live API exploration/implementation (or honest TTS + dictation fallback documented if Live API is gated on `indisoftpro-erp`).
6. **Attachments, `@mention` & Confirmation Writes (`Step 6`)**: Tenant-scoped attachments (up to 10 MB, PDF/img/CSV/XLSX), `@mention` entity picker, read tools + draft-only `Confirmation` write cards.
7. **Hardening & Persistence (`Step 7`)**: Drizzle schema + RLS migration (`ai_usage_ledger`, `ai_attachment`, updated `ai_feedback`), prompt-injection sanitization, PAN/GSTIN/bank log redaction.
8. **Verification & Benchmark (`Step 8`)**: Unit tests, Playwright E2E suite, and 30-question live benchmark (`docs/indi-benchmark.md`).
