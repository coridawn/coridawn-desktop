# IndiSoftPro v8 — Morning Owner Handoff

- **Branch**: `feat/v8-final-completion` (branched from `0fad4501`, baseline tag `pre-v8-checkpoint`, release candidate tag `v1.0.0-rc1`)
- **Push / Production Status**: All commits and tag `v1.0.0-rc1` remain **local only** on `feat/v8-final-completion` (neither pushed nor merged to `main`, per `AGENTS.md`). No production database or production secret was modified or touched.

## 1. What Shipped (Commits Since `pre-v8-checkpoint`)

| Commit                | Scope                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `da2ce96c`            | Initialized `docs/v8/*` tracking ledger & GFM Markdown support in `@indisoftpro/ui`                                                                                                                                                                                                                                                                                                                   |
| `045139cc`            | Overhauled **Indi** co-pilot (`D-12..D-16`), streaming Markdown, and AI Elements UI                                                                                                                                                                                                                                                                                                                   |
| `2ec50b37`            | Resolved `D-01..D-11` core accounting/UI issues, accessibility labels, and `.gitignore` GCP key rules                                                                                                                                                                                                                                                                                                 |
| `8305bf7f`            | Implemented 4-tier cloud AI failover (`vertex -> gemini Flash -> nvidia -> openrouter -> local`)                                                                                                                                                                                                                                                                                                      |
| `f17d0308`            | **Batch B (`WS-A`, `WS-B`, `WS-C`)**: DB posted-voucher immutability triggers, Books Health + FY closing, RBAC + TOTP 2FA + hash-chained audit verification/CSV export, statutory `.xls` exports, 160-question assistant eval suite                                                                                                                                                                   |
| `241ac744`            | **Batch C (`WS-D`, `WS-E`)**: `@indisoftpro/importers` (Tally XML, Busy, Excel/CSV, formula sanitization, Tally XML export), `/import` Hub + `/imports` redirect, GSTR-1/3B JSON exports, OFX bank parser                                                                                                                                                                                             |
| `b5715cc8`            | **Batch D (`WS-F`..`WS-J`)**: QStash dual-key rotation, free Mailto/Gmail/`wa.me` queue, graceful Redis cache bypass, 100k Postgres benchmark (`docs/v8/PERF.md`), High Contrast/Reduced Motion/Compact Density appearance settings, async `Ctrl+K` `/api/search`, Notifications link, DPDP export/erasure actions, Quote/Challan/GRN conversion, OWASP ASVS L2 doc (`docs/v8/SECURITY.md`)           |
| `bcef787c`            | **Batch E**: Draft-then-post Tally/Busy voucher commit order for immutability triggers (`commit.ts`), `importers` ESLint config, `/import` mobile layout fix, `streamTurn`/`runAgentLoop` failover, QA DB migration & docs                                                                                                                                                                            |
| `HEAD` (`v1.0.0-rc1`) | **Final Remediation Pass**: Vertex AI `global` (`aiplatform.googleapis.com`) & regional routing + 404 matrix/caching, NIM `410` + `/models` live auto-discovery (`HTTP 200`), AI Studio Flash-only IDs, OpenRouter `:free` chain, **0** serious/critical Axe violations across all live `(shell)` routes (`STATUS-MATRIX.md`), ReUI multi-sort + `e2e/data-table.spec.ts` passing (`18/18` E2E specs) |

## 2. Verified Gate Results (Latest Post-Edit Runs)

| Gate                        | Command                                                                                                                                                        | Result                                                                                                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck                   | `pnpm typecheck`                                                                                                                                               | **14/14 packages passed (`0` errors)**                                                                                                                                                                                |
| ESLint                      | `pnpm lint`                                                                                                                                                    | **13/13 packages passed (`0` errors)**                                                                                                                                                                                |
| UI Static Lint              | `pnpm ui:lint --static-only`                                                                                                                                   | **0 findings**                                                                                                                                                                                                        |
| AI Unit & Provider Suite    | `pnpm --filter @indisoftpro/ai test`                                                                                                                           | **4 files / 87 tests passed**                                                                                                                                                                                         |
| Services Full Suite         | `pnpm --filter @indisoftpro/services test`                                                                                                                     | **50 files / 539 tests passed** (`160/160` assistant evals)                                                                                                                                                           |
| Production Build            | `pnpm build` (`accounts` + `app`)                                                                                                                              | **2/2 apps built cleanly**                                                                                                                                                                                            |
| Bundle Secret Scan          | `pnpm qa:bundle-check`                                                                                                                                         | **`PASS`** (no QA session route or secret marker in either production bundle)                                                                                                                                         |
| Playwright E2E Suite        | `playwright test e2e/smoke.spec.ts e2e/assistant.spec.ts e2e/data-table.spec.ts e2e/voucher-entry.spec.ts e2e/qa/jobs.spec.ts e2e/qa/security-headers.spec.ts` | **18/18 passed** (live `Indi Cloud` streaming drawer & full-page assistant verified in screenshots)                                                                                                                   |
| Signed-In Route Crawl & Axe | `e2e/qa/crawl-signed-in.spec.ts` -> `docs/v8/STATUS-MATRIX.md`                                                                                                 | **46 routes × 3 viewports (138 checks)**: `0` page errors, `0` horizontal overflow, **0 serious/critical Axe violations across all live `(shell)` application routes** (`[module]` 404 + `/dev/ui` showcase excluded) |

## 3. Live Provider & External Services Matrix (`docs/v8/BLOCKED.md` & `docs/v8/COST-LEDGER.md`)

1. **Google Cloud Vertex AI (`GOOGLE_VERTEX_*`)**: RS256 OAuth2 token exchange succeeds against `indisoftpro-erp`; `VertexAiAdapter` probes `https://aiplatform.googleapis.com/v1/...` (`global`) and regional hosts (`us-central1-aiplatform.googleapis.com`). Live requests currently return HTTP `404` (`Publisher model ... was not found or your project does not have access to it` — see `docs/v8/evidence/vertex-ai-probe.log`). **Owner action**: click "Enable/Agree" once in GCP Vertex AI Studio Model Garden to activate Tier 1.
2. **Google AI Studio (`GEMINI_API_KEY`)**: Enforces Flash-only IDs (`gemini-2.5-flash`, `gemini-2.5-flash-lite`, `gemini-2.0-flash`), avoiding `gemini-flash-latest` and `-pro`; live key currently returns HTTP `402` (credits depleted) and immediately trips circuit breaker.
3. **NVIDIA NIM (`NVIDIA_API_KEY`)**: **Verified live (`HTTP 200`, `1124 ms`)** — retired slugs return HTTP `410` and `OpenAiCompatibleAdapter` automatically discovers live NIM catalog models (`GET /models` -> `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning`), powering live `Indi Cloud` responses in production build & Playwright (`docs/v8/evidence/ai-providers-probe.log`).
4. **OpenRouter (`OPENROUTER_API_KEY`) + Local Engine**: Configured free chain (`openrouter/free`, `meta-llama/llama-3.3-70b-instruct:free`, `google/gemma-3-27b-it:free`, returned HTTP `404` in probe) + deterministic SQL/`Decimal` `LocalFallbackAdapter` (`$0`, always succeeds).
5. **Resend (`RESEND_API_KEY`) / Upstash Redis (`UPSTASH_REDIS_REST_*`) / Cashfree (`CASHFREE_*`) / Tally Desktop**: Gated cleanly with zero-cost fallbacks (`wa.me`/Gmail/`mailto:`, direct Postgres reads, sandbox billing tests, mock Tally bridge).

## 4. Owner Push & Release Commands (Local Repo Only)

Verify clean secret diff, apply DB migrations per `docs/v8/PROD-MIGRATION.md`, then push branch + tag:

```bash
git checkout feat/v8-final-completion
git diff --stat pre-v8-checkpoint..HEAD
git push -u origin feat/v8-final-completion
git push origin v1.0.0-rc1
```

Merge into `main` once CI passes:

```bash
git checkout main
git merge --no-ff feat/v8-final-completion
git push origin main
```

Rollback baseline (unchanged): `pre-v8-checkpoint` (`0fad4501`).
