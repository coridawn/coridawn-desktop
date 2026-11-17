# Indi Assistant — Model Selection & Benchmark Report (`Step 1`)

Date: 2026-11-17  
Project: `indisoftpro-erp` (Google Cloud Vertex AI + NVIDIA NIM Failover)  
SDK Stack: Vercel AI SDK (`ai`, `@ai-sdk/google-vertex`, `@ai-sdk/openai-compatible`, `@ai-sdk/react`)

---

## 1. Regional & Publisher Availability Probe (Live Results on `indisoftpro-erp`)

All candidate publisher models were probed live across `asia-south1` (Mumbai), `global`, `us-central1`, `asia-southeast1`, `us-east4`, and `europe-west1`:

| Provider / Endpoint | Model ID | Region | Live Status | Observed Timing | Tool Calling | Notes |
|---|---|---|---|---|---|---|
| Google Cloud Vertex AI (`v1beta1` / `v1`) | **`gemini-3-flash-preview`** | `global` | **HTTP 200 OK** | **TTFT 613–842 ms**, **Total 1,029–1,331 ms** | Verified (200) | Lowest latency model accessible on `indisoftpro-erp`; zero reasoning output when configured with `thinkingBudget: 0` / `thinkingLevel: "minimal"` + `includeThoughts: false`. |
| Google Cloud Vertex AI (`v1beta1` / `v1`) | **`gemini-3.1-pro-preview`** | `global` | **HTTP 200 OK** | 1,840 ms (non-stream probe) | Supported | Available for multi-step financial analysis, complex P&L reconciliation, and multi-file extraction. |
| Google Cloud Vertex AI (`v1`) | `gemini-2.5-flash` / `2.5-flash-lite` / `2.5-pro` / `2.0-flash-001` | `asia-south1`, `us-central1`, `global`, `asia-southeast1`, `us-east4`, `europe-west1` | **HTTP 404** | — | — | Not enabled/accessible on project `indisoftpro-erp` (`Publisher model ... was not found or your project does not have access to it`). |
| Google Cloud Vertex AI (`v1`) | **`text-embedding-005`** | `asia-south1` (Mumbai) | **HTTP 200 OK** | **353 ms** (768 dims) | N/A | Lowest-latency regional embedding endpoint inside India. |
| Google Cloud Vertex AI (`v1`) | `gemini-embedding-001` | `asia-south1` (Mumbai) | **HTTP 200 OK** | 294 ms | N/A | Viable alternative embedding model in `asia-south1`. |
| Google AI Studio | `gemini-2.5-flash` / `2.0-flash` | `generativelanguage.googleapis.com` | **HTTP 402** | — | — | Prepayment credits depleted (`GEMINI_API_KEY` disabled as primary runtime). |
| NVIDIA NIM | **`nvidia/nemotron-3.5-bolt-e4b`** | Cloud API | **HTTP 200 OK** | **TTFT 341–363 ms**, **Total 452–499 ms** | Verified (200) | Fast non-reasoning OpenAI-compatible fallback model with clean tool call emission. |
| NVIDIA NIM | `nvidia/nemotron-3.5-lightning-30b-a3b` | Cloud API | **HTTP 200 OK** | 805 ms (tool probe) | Verified (200) | Strong secondary NIM model. |
| NVIDIA NIM | `meta/llama-3.3-70b-instruct` / `llama-3.1-8b-instruct` / `qwen2.5-72b` | Cloud API | **HTTP 410 / 404** | — | — | Retired on NVIDIA NIM; removed from candidate lists. |

---

## 2. Billing, Credits & Pricing Assessment

- **Google Cloud `$300` Free Trial Credits**: Active billing credits on project `indisoftpro-erp` fund Vertex AI (`aiplatform.googleapis.com`) publisher inference (`gemini-3-flash-preview`, `gemini-3.1-pro-preview`) and `text-embedding-005` usage without per-token out-of-pocket spend while trial credits remain active. Standard Vertex preview/Flash pricing applies once trial credits expire (Flash models are priced in the low sub-dollar per-1M token tier, whereas Pro models carry higher per-1M rates — see current Google Cloud Vertex AI pricing schedule before scaling production traffic).
- **Context Caching**:
  - Explicit `cachedContents` creation on `location=global` currently returns **HTTP 403** (`Permission 'aiplatform.endpoints.predict' denied` on this service account). Therefore, Indi **does not fail** on `403`: the system prompt prefix is kept compact (`< 1,500` tokens) and stable so Gemini implicit prefix caching applies automatically, and optional explicit cache registration degrades gracefully when permissions are restricted.
- **NVIDIA NIM Free Tier**: Zero-cost developer tier used exclusively as automatic failover (`INDI_MODEL_FALLBACK`) if Vertex AI exceeds a `4,000 ms` TTFT budget or returns `429` / `5xx` / auth errors.

---

## 3. Final Production Model Assignments

| Role | Env Override | Selected Model | Provider / Location | Reasoning Policy |
|---|---|---|---|---|
| Zero-LLM Fast Path | N/A | Deterministic Intent Router | In-process (`< 10 ms`) | None (regex + fuzzy route registry + cached help lookup) |
| **Fast (`INDI_MODEL_FAST`)** | `INDI_MODEL_FAST` | **`gemini-3-flash-preview`** | Vertex AI (`global`) | `thinkingBudget: 0` / `includeThoughts: false` — never emits internal thoughts |
| **Smart (`INDI_MODEL_SMART`)** | `INDI_MODEL_SMART` | **`gemini-3.1-pro-preview`** | Vertex AI (`global`) | `includeThoughts: false`, server-side structured reasoning stripped |
| **Fallback (`INDI_MODEL_FALLBACK`)** | `INDI_MODEL_FALLBACK` | **`nvidia/nemotron-3.5-bolt-e4b`** | NVIDIA NIM (`@ai-sdk/openai-compatible`) | No CoT tags (`<think>...</think>` sanitized defensively) |
| **Embeddings (`INDI_EMBEDDING_MODEL`)** | `INDI_EMBEDDING_MODEL` | **`text-embedding-005`** | Vertex AI (`asia-south1`) | Build-time & short-TTL query vector retrieval |

---

## 4. Routing, Quotas & Guardrails

1. **TTFT Failover SLA**: Primary `streamText` call uses a `4,000 ms` Time-To-First-Byte abort timer before first visible chunk (`TTFT <= 4s`). Once streaming begins cleanly, the full response is allowed up to `45,000 ms` so multi-item lists and financial tables never truncate mid-sentence.
2. **Per-Tenant Limits (Default Config)**:
   - Interactive burst protection: **20 requests / minute** per company tenant.
   - Monthly fair-use budget: **1,500,000 tokens / month** per tenant (configurable via `ai_config`, gracefully falls back to deterministic local route/report/help answers when exceeded rather than crashing).
3. **Zero Prompt / CoT Leakage**: `includeThoughts: false`, no reasoning-delta stream forwarding to chat prose, and explicit disclosure/PII (`PAN`, `GSTIN`, bank account numbers) redaction on server logs.
