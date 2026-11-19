# Indi Assistant — Setup & Operations Guide (`Step 1`)

## 1. Environment Variables (Names Only)

Never commit `.env`, `.env.local`, or GCP service-account `*.json` files. Configure only these variables in `.env`:

| Variable                    | Purpose                                                  | Recommended Value / Notes                                                                                                                       |
| --------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_VERTEX_PROJECT`     | GCP Project ID with Vertex AI enabled                    | Your GCP project ID (e.g., `indisoftpro-erp`)                                                                                                   |
| `GOOGLE_VERTEX_LOCATION`    | Regional location for embeddings & Vertex defaults       | `asia-south1` (Mumbai) for low-latency India embeddings; text generation uses `global` when Gemini 3 preview models are only published globally |
| `GOOGLE_CLIENT_EMAIL`       | GCP Service Account email (`roles/aiplatform.user`)      | From GCP IAM service account JSON                                                                                                               |
| `GOOGLE_PRIVATE_KEY`        | RSA private key (`\n`-escaped in `.env`)                 | Service account private key (never print or commit)                                                                                             |
| `INDI_MODEL_FAST`           | Default fast streaming & tool model                      | `gemini-3-flash-preview`                                                                                                                        |
| `INDI_MODEL_SMART`          | Deep reasoning / complex financial analysis model        | `gemini-3.1-pro-preview`                                                                                                                        |
| `INDI_MODEL_FALLBACK`       | Low-latency cloud fallback when Vertex fails or >4s TTFT | `nvidia/nemotron-3.5-bolt-e4b`                                                                                                                  |
| `INDI_EMBEDDING_MODEL`      | Vertex embedding model for help index & hybrid RAG       | `text-embedding-005`                                                                                                                            |
| `NVIDIA_API_KEY`            | Fallback OpenAI-compatible inference key (free tier)     | From build.nvidia.com                                                                                                                           |
| `INDI_VERTEX_CACHE_ENABLED` | Enable explicit `cachedContents` attempt when permitted  | `false` (enable `true` after granting `aiplatform.endpoints.predict`)                                                                           |

> Note: `GEMINI_API_KEY` is optional and **not** required when Vertex AI is configured.

---

## 2. Verify Health with `pnpm indi:doctor`

Run the diagnostic CLI before deploying or debugging assistant issues:

```powershell
# Windows (Node v25+ corporate/system CA trust)
$env:NODE_OPTIONS='--use-system-ca'
pnpm indi:doctor
```

What `pnpm indi:doctor` checks (without printing secrets):

1. Required env var presence (`GOOGLE_VERTEX_PROJECT`, `GOOGLE_CLIENT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `NVIDIA_API_KEY`).
2. RS256 OAuth2 token acquisition latency for Vertex AI.
3. Live streaming probe on `INDI_MODEL_FAST` (measures TTFT ms and total ms).
4. Live reachability of `INDI_MODEL_SMART` and `INDI_EMBEDDING_MODEL` (`asia-south1`).
5. Live reachability & latency of `INDI_MODEL_FALLBACK` (NVIDIA NIM).
6. Local PostgreSQL connection (`DATABASE_URL`) and AI table readiness (`ai_chat`, `ai_message`, `ai_feedback`, `ai_config`).
7. Help documentation index (`content/help/*.md` count & route verification).

---

## 3. Optional GCP Permissions for Context Caching & Live Voice

Currently, project `indisoftpro-erp` permits `gemini-3-flash-preview`, `gemini-3.1-pro-preview` on `global`, and `text-embedding-005` / `gemini-embedding-001` in `asia-south1`. To unlock additional Vertex features in GCP Console:

1. Ensure the service account includes `aiplatform.endpoints.predict` and `aiplatform.cachedContents.create` (`roles/aiplatform.user`) if enabling `INDI_VERTEX_CACHE_ENABLED=true`.
2. In Vertex AI **Model Garden**, accept/enable regional `gemini-2.5-flash` in `asia-south1` if regional data residency inside Mumbai is required for chat inference.
3. For bidirectional low-latency Live Audio WebSocket (`LlmBidiService/BidiGenerateContent`), verify Model Garden access for `gemini-live-2.5-flash` / `gemini-2.0-flash-live-preview-04-09`. Until enabled on the project, Indi uses Web Speech API real-time dictation + server Gemini audio transcription + natural SpeechSynthesis voice replies.
