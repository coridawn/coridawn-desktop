# AI Providers Reference (`docs/ai/PROVIDERS.md`)

This document records the official endpoints, authentication headers, rate-limit structures, tool-calling formats, and boot-time discovery rules for all supported AI providers in Indisoftpro (`packages/ai`).

---

## 1. Provider Matrix & Official Endpoints

| Provider ID  | Display Name          | Tier Classification                                      | List-Models Endpoint (`GET`)                              | Chat / Streaming Endpoint (`POST`)                                                                                      | Auth Header / Param                                                                  | Tool-Calling Format                                                                                                                                  |
| :----------- | :-------------------- | :------------------------------------------------------- | :-------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gemini`     | Google Gemini         | `free` (AI Studio Free Tier) / `paid` (Pay-as-you-go)    | `https://generativelanguage.googleapis.com/v1beta/models` | `https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse` (or `:generateContent`) | `x-goog-api-key: <GEMINI_API_KEY>` (never log URL query keys)                        | Gemini `tools: [{ functionDeclarations: [...] }]`, `toolConfig: { functionCallingConfig: { mode: "AUTO" } }`, returns `functionCall: { name, args }` |
| `nvidia`     | NVIDIA NIM API        | `free` (Build.nvidia.com Free Endpoint credits) / `paid` | `https://integrate.api.nvidia.com/v1/models`              | `https://integrate.api.nvidia.com/v1/chat/completions`                                                                  | `Authorization: Bearer <NVIDIA_API_KEY>`                                             | OpenAI-compatible `tools: [{ type: "function", function: { name, description, parameters } }]`, `tool_choice: "auto"`, SSE `delta.tool_calls`        |
| `openrouter` | OpenRouter            | `free` (`:free` & `openrouter/free` models) / `paid`     | `https://openrouter.ai/api/v1/models`                     | `https://openrouter.ai/api/v1/chat/completions`                                                                         | `Authorization: Bearer <OPENROUTER_API_KEY>`, `HTTP-Referer`, `X-Title: Indisoftpro` | OpenAI-compatible `tools: [{ type: "function", function: { name, description, parameters } }]`, `tool_choice: "auto"`                                |
| `groq`       | Groq Cloud            | `free` (Developer Free Tier)                             | `https://api.groq.com/openai/v1/models`                   | `https://api.groq.com/openai/v1/chat/completions`                                                                       | `Authorization: Bearer <GROQ_API_KEY>`                                               | OpenAI-compatible `tools` & `tool_choice: "auto"`                                                                                                    |
| `cerebras`   | Cerebras Inference    | `free` (Developer Tier)                                  | `https://api.cerebras.ai/v1/models`                       | `https://api.cerebras.ai/v1/chat/completions`                                                                           | `Authorization: Bearer <CEREBRAS_API_KEY>`                                           | OpenAI-compatible `tools` & `tool_choice: "auto"`                                                                                                    |
| `mistral`    | Mistral La Plateforme | `free` (Experiment Tier) / `paid`                        | `https://api.mistral.ai/v1/models`                        | `https://api.mistral.ai/v1/chat/completions`                                                                            | `Authorization: Bearer <MISTRAL_API_KEY>`                                            | OpenAI-compatible `tools` & `tool_choice: "auto"`                                                                                                    |

---

## 2. Boot Discovery & Tool-Calling Self-Test (P1)

1. **No Hardcoded Memory-Only Model IDs**:
   - All preferred model candidates per role (`strong`, `fast`, `vision`, `embedding`) live in the editable configuration file [`docs/ai/models.config.ts`](file:///D:/wt-ui/docs/ai/models.config.ts).
   - At server boot (or first request), `discoverProviderModels()` calls each enabled provider's `list-models` endpoint (`GET /v1beta/models` or `GET /v1/models`) with a `3,500ms` timeout.
   - It intersects the provider's live returned model list with the ordered role candidates in `docs/ai/models.config.ts` and records the selected model IDs per role (`strong`, `fast`, `vision`, `embedding`).
2. **One-Call Tool-Calling Self-Test**:
   - After selecting the `strong` model for a provider, the boot check runs a lightweight 1-turn tool-calling probe (`ping_books_status` tool) to verify the model emits a valid structured tool call.
   - If a model fails the tool-calling self-test, it is marked `toolCallingVerified: false` in the provider health registry and the router advances to the next candidate or next provider in `AI_PROVIDER_ORDER`.
   - When running in an offline or firewall-restricted sandbox (such as CI or local Playwright runs without outbound internet), network errors on `list-models` are caught cleanly, recorded in the health status (`lastError`), and handled by the local tool-augmented synthesiser so the user is never stranded.

---

## 3. Router, Rate Limits, Circuit Breaker & Fallback (P2 & P3)

1. **Provider Order (`AI_PROVIDER_ORDER`)**:
   - Default order: `gemini,nvidia,openrouter,groq,cerebras,mistral`.
   - Providers without a configured API key in `process.env` are automatically marked `disabled` (never throwing).
2. **Rate-Limit & Circuit Breaker**:
   - On HTTP `429` or `5xx`, the router parses `Retry-After` / `x-ratelimit-reset` headers, applies exponential backoff (`1s -> 2s -> 4s`), increments the provider's failure counter, and trips a `60s` circuit breaker after 2 consecutive failures.
   - Automatic fallback happens mid-turn whenever safe:
     - **Before any tool has executed**, or
     - **After a tool step has completed** (using the cached tool outputs from the current turn so tools are never executed twice).
   - When a fallback changes model quality tier, the envelope carries a calm notice: `"Using a backup model"`.
3. **Call Minimisation & Caching (P3)**:
   - One tool loop per turn with parallel tool execution (`Promise.all`).
   - Tool results are cached per turn and for `60 seconds` per `(companyId, toolName, normalizedInput)`.
   - Conversation titles and follow-up suggestion chips use the `fast` model role.

---

## 4. Data Protection, PII Masking & Free-Tier Consent (P4)

1. **Row Capping**:
   - Every tool output sent to an external model is summarised and capped at **top 50 rows** plus exact computed totals and `{ truncated: true, totalRows }` metadata.
2. **Deterministic Token Masking (`maskSensitiveData` / `unmaskSensitiveData`)**:
   - Before any prompt or tool output leaves the server to an external provider, regex + context matchers replace:
     - **GSTIN** (`\b\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]\b`) → `[[GSTIN_1]]`
     - **PAN** (`\b[A-Z]{5}\d{4}[A-Z]\b`) → `[[PAN_1]]`
     - **Phone** (`(?:\+91[\s-]?)?[6-9]\d{9}\b`) → `[[PHONE_1]]`
     - **Email** (`\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b`) → `[[EMAIL_1]]`
     - **Bank Account / IFSC** (`\b[A-Z]{4}0[A-Z0-9]{6}\b` or 9–18 digit account numbers) → `[[BANK_1]]`
   - When the owner enables `"Mask party & item names"` in `/settings/assistant`, party and item names from the books are also replaced with `[[PARTY_1]]`, `[[ITEM_1]]` before calling the provider and re-hydrated locally in the streamed tokens and final prose.
3. **Free-Tier Consent & `AI_REQUIRE_PAID_FOR_PRODUCTION`**:
   - Each provider in `docs/ai/models.config.ts` declares `tier: "free" | "paid"`.
   - Free-tier providers are only called after the business owner has accepted the consent notice in `/settings/assistant` (or the inline consent banner), which explicitly names the configured providers (`Google Gemini`, `NVIDIA NIM`, `OpenRouter`) and states that free tiers may use prompts to improve their models. Consent is recorded with `consent_at`, `consent_by`, and an audit log entry.
   - Setting `AI_REQUIRE_PAID_FOR_PRODUCTION=true` in `NODE_ENV=production` causes the router to refuse any provider with `tier === "free"`.
   - Every assistant turn logs `{ provider, model, latencyMs, promptTokens, completionTokens }` (never prompt or reply content copies).
