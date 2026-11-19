# Gemini Integration Notes (`docs/ai/GEMINI-NOTES.md`)

## 1. Provider & Environment Contract (`D1`)

- **Provider**: Google Gemini API (`v1beta` REST & SSE endpoints). Server-side only; never imported or bundled into client code.
- **Environment Variable Names** (names only; never log or print values):
  - `GEMINI_API_KEY`: Server-side API key used for `models.list`, `generateContent`, `streamGenerateContent`, and `embedContent`.
  - `GEMINI_MODEL`: Primary model ID for accounting answers and function-calling plans (default: `gemini-2.5-flash`).
  - `GEMINI_FAST_MODEL`: Fast model ID for conversation titles and lightweight routing (default: `gemini-2.5-flash-lite`).
  - `GEMINI_EMBEDDING_MODEL`: Embedding model ID for knowledge-pack and business-note retrieval (default: `text-embedding-004`).
- **Boot Verification (`verifyGeminiModelsAtBoot`)**:
  - Calls `GET https://generativelanguage.googleapis.com/v1beta/models?key=<GEMINI_API_KEY>` when `GEMINI_API_KEY` is present.
  - Verifies that `GEMINI_MODEL`, `GEMINI_FAST_MODEL`, and `GEMINI_EMBEDDING_MODEL` exist in the returned model list.
  - Logs model **names only** (never the API key or response headers) and returns a clear verification status or error if any configured model ID is unknown.
- **Client Bundle Gate**:
  - `scripts/ui-lint.ts` and the closeout gate verify that `GEMINI_API_KEY` and `AIzaSy` key patterns never appear in `.next/static` client bundles.

## 2. Official Gemini API Capabilities Used

1. **Function Calling & Structured JSON Output (`generateContent`)**:
   - Endpoint: `POST /v1beta/models/{model}:generateContent`
   - Uses `generationConfig: { responseMimeType: "application/json", temperature: 0 }` and tool schemas (`TOOL_INPUTS` validated with Zod in `packages/ai/src/tools.ts`) so the model selects up to `MAX_TOOL_CALLS` (3) read/draft tools and never invents figures.
2. **Server-Sent Events Streaming (`streamGenerateContent` & `/api/assistant/stream`)**:
   - Endpoint: `POST /api/assistant/stream` streams structured SSE events (`status`, `step`, `token`, `block`, `done`, `error`) to the browser.
   - Client renders tokens via `requestAnimationFrame` batching with smooth fade-in (`prefers-reduced-motion` renders instantaneously without animation).
3. **Embeddings & Retrieval (`embedContent` with Postgres FTS + Trigram Fallback)**:
   - When `GEMINI_API_KEY` is configured and owner consent is active, `POST /v1beta/models/{embeddingModel}:embedContent` computes embeddings.
   - **Database Retrieval Mode Recorded**: Local/CI Postgres uses **Postgres full-text search (`to_tsvector('english', ...)` / `plainto_tsquery`) + keyword token scoring** as the primary deterministic fallback because `pgvector` is not installed on all local Postgres instances. Both `company_ai_notes` and `docs/ai/knowledge/` use relevance-ranked retrieval (top-K snippets only, never bulk-injected).
4. **Multimodal Vision Bill Extraction (`extractBillDraft`)**:
   - Accepts an attached image/PDF (`inlineData: { mimeType, data }`) and extracts vendor name, bill number, date, line items, and tax amounts into a **draft purchase entry** (`create_draft_entry`). Never posts automatically.

## 3. Safety, Tenancy & Accounting Guardrails (`D1`–`D5`)

- **Owner Consent & Atomic Daily Quota**:
  - Stored in `ai_config` (`hosted_enabled`, `consent_at`, `consent_by`, `hosted_daily_cap`, `hosted_daily_count`, `hosted_daily_date` in `Asia/Kolkata` timezone).
  - `reserveHostedCall` increments atomically in SQL (`UPDATE ai_config ... WHERE hosted_daily_count < hosted_daily_cap`).
- **Digit Guard (`D4`)**:
  - Every numeric figure in an assistant response must originate from a tool result (`Fact`) of the same turn or from the user's message.
  - `hasStrayDigits` / `guardAnswerDigits` in `packages/ai/src/guard.ts` blocks any unverified model number and falls back to the deterministic slot template (`TOOL_TEMPLATES`) with a visible verification note.
- **Draft-Only Rule (`D3`)**:
  - Tools (`create_draft_entry`, `prepare_reminder_draft`, `draft_entry`) only ever create `draft` vouchers or reminder drafts. No tool can post, cancel, delete, or send external messages.
  - Viewer role (`role === "viewer"`) is refused before any draft tool executes.
- **Scope Validation (`D2`)**:
  - `"company"` ("This business", default) vs `"all"` ("All my businesses").
  - Validated server-side via `listUserCompanies(session.userId)`. In `"all"` mode, every tool result is labelled by business name, nothing is summed across businesses unless explicitly requested, and drafts are only ever created in the active business.
