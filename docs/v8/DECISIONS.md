# IndiSoftPro v8 Autonomous Decisions Log

1. **Git Strategy & Safety Guardrails (`§0`)**:
   - Branched `feat/v8-final-completion` cleanly off `0fad4501` (`pre-v8-checkpoint`).
   - `.env` and `.backups/` remain gitignored; zero secret values are ever printed in logs or committed to git.
   - Cashfree production keys supplied in prompt are NOT used against live endpoints and are NEVER committed; only sandbox/mock billing flows are tested in QA.
2. **AI Markdown Rendering Engine (`D-12`)**:
   - Installed `react-markdown` + `remark-gfm` in `@indisoftpro/ui` so `<MessageResponse>` renders GFM tables, lists, headings, code spans, and `kbd` elements natively with Polaris v2.0 tokens without CSS/Shiki bundle bloat.
3. **AI Provider Priority (`WS-C3 Amendment`)**:
   - Switched `DEFAULT_PROVIDER_ORDER` to `gemini` first (`GEMINI_API_KEY` + `GEMINI_MODEL`, defaulting to `gemini-2.5-flash` with `gemini-2.5-pro` deep analysis failover), followed by `nvidia` (`meta/llama-3.3-70b-instruct` -> `nvidia/llama-3.3-nemotron-super-49b-v1`), `openrouter` (`google/gemini-2.5-flash:free` -> `meta-llama/llama-3.3-70b-instruct:free`), `groq`, and deterministic local responder.
