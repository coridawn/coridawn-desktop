# IndiSoftPro v8 — Morning Owner Handoff

- **Branch**: `feat/v8-final-completion` (branched from `0fad4501`, checkpoint tag `pre-v8-checkpoint`)
- **Push / Production Status**: All commits remain **local only** on `feat/v8-final-completion` (neither pushed nor merged to `main`, per repo rules). No production database or production key was modified or touched.

## 1. What Shipped (Commits Since `pre-v8-checkpoint`)

| Commit | Scope |
|---|---|
| `da2ce96c` | Initialized `docs/v8/*` tracking ledger & GFM Markdown support in `@indisoftpro/ui` |
| `045139cc` | Overhauled **Indi** co-pilot (`D-12..D-16`), streaming Markdown, and AI Elements UI |
| `2ec50b37` | Resolved `D-01..D-11` core accounting/UI issues, accessibility labels, and `.gitignore` GCP key rules |
| `8305bf7f` | Implemented 4-tier cloud AI failover (`vertex -> gemini Flash -> nvidia -> openrouter -> local`) |
| `f17d0308` | **Batch B (`WS-A`, `WS-B`, `WS-C`)**: DB posted-voucher immutability triggers, Books Health + FY closing, RBAC + TOTP 2FA + hash-chained audit verification/CSV export, statutory `.xls` exports, 160-question assistant eval suite |
| `241ac744` | **Batch C (`WS-D`, `WS-E`)**: `@indisoftpro/importers` (Tally XML, Busy, Excel/CSV, formula sanitization, Tally XML export), `/import` Hub + `/imports` redirect, GSTR-1/3B JSON exports, OFX bank parser |
| `b5715cc8` | **Batch D (`WS-F`..`WS-J`)**: QStash dual-key rotation, free Mailto/Gmail/`wa.me` queue, graceful Redis cache bypass, 100k Postgres benchmark (`docs/v8/PERF.md`), High Contrast/Reduced Motion/Compact Density appearance settings, async `Ctrl+K` `/api/search`, Notifications link, DPDP export/erasure actions, Quote/Challan/GRN conversion, OWASP ASVS L2 doc (`docs/v8/SECURITY.md`) |
| *(final commit on HEAD)* | **Batch E**: Draft-then-post Tally/Busy voucher commit order for immutability triggers (`commit.ts`), `importers` ESLint config, `/import` mobile layout fix, `streamTurn`/`runAgentLoop` fast failover & circuit breaker wiring, QA DB migration & verification docs (`docs/v8/*`) |

## 2. Verified Gate Results (Latest Post-Edit Runs)

- **Static & Security Gates**:
  - `pnpm typecheck`: **14/14** packages passed (`0` errors).
  - `pnpm lint`: **13/13** packages passed (`0` errors).
  - `pnpm ui:lint --static-only`: **0 findings**.
  - `pnpm --filter @indisoftpro/app build` & `pnpm --filter @indisoftpro/accounts build`: both compiled cleanly.
  - `pnpm qa:bundle-check`: **`PASS`** (no QA session route or secret marker in either production bundle).
- **Package Unit & Integration Tests**:
  - `@indisoftpro/kernel`: **9 files / 59 tests passed** (`--exclude src/__tests__/migration-dump-replay.test.ts` per package script; includes immutability trigger, FY closing, 200-voucher migration tie-out, and 500 random postings).
  - `@indisoftpro/ai`: **4 files / 85 tests passed** (includes `streamTurn` failover regression test).
  - `@indisoftpro/tax`: **2 files / 18 tests passed**.
  - `@indisoftpro/importers`: **1 file / 3 tests passed**.
  - `@indisoftpro/i18n`: **1 file / 50 tests passed**.
  - `@indisoftpro/identicon`: **1 file / 10 tests passed**.
  - `@indisoftpro/services`: **9 targeted AI/Batch D/E files / 195 tests passed** after final `answer.ts` edit (full **50 files / 539 tests** also passed cleanly earlier in Batch E prior to adding the 7-line circuit-breaker callback wiring in `answer.ts`).
- **Playwright E2E (`@indisoftpro/app`)**:
  - Targeted Batch E suite (`e2e/smoke.spec.ts`, `e2e/assistant.spec.ts`, `e2e/voucher-entry.spec.ts`, `e2e/qa/jobs.spec.ts`, `e2e/qa/security-headers.spec.ts`): **16/16 passed (2.2m)**.
  - Signed-in full crawl (`e2e/qa/crawl-signed-in.spec.ts` -> `docs/v8/STATUS-MATRIX.md`): **46 routes × 3 viewports (`138` checks)** completed with **0 runtime page errors** and **0 horizontal overflow**. (`10` sample-UUID placeholder dynamic routes return expected `404`; `30` app shell routes share `1` serious Axe finding `label-content-name-mismatch` on the shell toggle — see `docs/v8/STATUS-MATRIX.md`.)
- **Performance & Books Integrity**:
  - 100k-line PostgreSQL benchmark (`docs/v8/PERF.md`): Trial Balance `p95 = 113.35 ms`, Monthly Trend `p95 = 108.68 ms`, Paginated Register `p95 = 9.66 ms`.
  - Books consistency (`scripts/verify-books.ts`): `Demo Traders Pvt Ltd` `PASS` (`152` vouchers, `Dr = Cr = 1753812.89`, `0.00` drift). One pre-existing seeded test company (`Reports Consistency Traders`) retains an intentional `300.00` opening-balance test variance.

## 3. GATED / External Dependencies (`docs/v8/BLOCKED.md` & `docs/v8/COST-LEDGER.md`)

1. **Google Cloud Vertex AI (`GOOGLE_VERTEX_*`)**: RS256 OAuth2 token exchange works live, but `gemini-2.5-flash` / `gemini-2.5-pro` returned HTTP `404` (`Publisher model ... not found`) in project `indisoftpro-erp`. Enable Gemini 2.5 in GCP Vertex Model Garden to activate Tier 1.
2. **Google AI Studio (`GEMINI_API_KEY`)**: Returns HTTP `402` (`prepayment credits are depleted`).
3. **NVIDIA NIM (`NVIDIA_API_KEY`) & OpenRouter (`OPENROUTER_API_KEY`)**: Live probe returned HTTP `410` on NVIDIA default model and HTTP `429` rate limit on OpenRouter free tier; `AiProviderRouter` + `runAgentLoop` automatically fail over to the deterministic SQL/Decimal `LocalFallbackAdapter` so Indi never breaks for users.
4. **Resend Email (`RESEND_API_KEY`) & Upstash Redis (`UPSTASH_REDIS_REST_*`)**: Unconfigured in `.env`; email degrades to free `wa.me` / `mailto:` / Gmail / BYO SMTP and Redis bypasses cleanly to PostgreSQL.
5. **Cashfree (`CASHFREE_*`) & Live Tally Desktop**: Kept strictly in sandbox/mock mode (`$0` real charges).

## 4. Next Commands for Owner Review & Push

Inspect the branch diff, apply migrations in target DBs (`docs/v8/PROD-MIGRATION.md`), push, and merge when satisfied:

```bash
git checkout feat/v8-final-completion
git diff --stat pre-v8-checkpoint..HEAD
git push -u origin feat/v8-final-completion
```

Then either open a PR from `feat/v8-final-completion` -> `main` or fast-forward merge locally once CI passes:

```bash
git checkout main
git merge --no-ff feat/v8-final-completion
git push origin main
```

Rollback baseline (unchanged): `pre-v8-checkpoint` (`0fad4501`). See `docs/v8/PROD-MIGRATION.md` for DB migration and trigger rollback steps.
