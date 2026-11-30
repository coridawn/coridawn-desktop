# Release Log — Private Beta 0.1.0 (`coridawn` / `LAYOUT = B`)

## Owner Authorisation Scope (This Run Only — Amended 2026-11-30 15:41 IST)
- **Authorised:**
  - Non-force `git push` of branches and tags (`main`, `v0.1.0-private-beta`) to `coridawn/coridawn-desktop` and `coridawn/coridawn-website` (`coridawn/coridawn-auth` untouched under `LAYOUT = B`); PRs and merge commits there.
  - `git filter-repo` / `git fast-export` / `git subtree split` **ONLY** inside throwaway temp clones (never on `D:\wt-capture` or `tanishq-xin/isp`).
  - Vercel CLI/MCP actions in team `coridawn` (`team_5HKg4eqbLw0QIlKftpiNVXzm`): create/configure `coridawn-website`, `coridawn-auth`, `coridawn-desktop`; production env vars + CSPRNG secrets in memory; custom domains (`www.coridawn.com`, `accounts.coridawn.com`, `app.coridawn.com`); read domain/deployment logs.
  - GitHub Actions workflow files calling Vercel CLI (`VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID*` by secret NAME only).
- **Explicitly Not Allowed:**
  - Pushing anything to `tanishq-xin/isp` or `tanishq-coridawn/*`; force-push anywhere; rewriting `D:\wt-capture` or original repo history; deleting remote branches/tags/repos; editing `d:\indisoftpro` dirty WIP; connecting to/migrating/seeding/querying any production DB; touching Cloudflare/Hostinger/Supabase/Google Workspace/Resend consoles; Vercel billing/plan/Marketplace/Analytics changes; enabling `prod_enabled` / statutory flags; printing or committing any secret value.

---

## Action Log

| Timestamp (IST) | Phase | Action / Command | Result |
|---|---|---|---|
| 2026-11-30 14:56 | Setup | `git checkout -b chore/release-prep 411e668b` | PASS — branched cleanly off `feat/deploy-ready` in `D:\wt-capture` |
| 2026-11-30 14:57 | Phase A | Git & Vercel recon (`git remote -v`, `list_projects`, `search_repo`) | PASS — `isp` remote (`c660b4f6`), Vercel team `coridawn` (`0` projects, GitHub App not installed) |
| 2026-11-30 15:02 | Phase B | Secrets/history scan, local-refs, Linux binaries, case check, LF normalization (`4024c5f2`) | **SECRET FOUND IN `tanishq-xin/isp` HISTORY:** `packages/db/src/alter-audit-direct.mjs` (`0d4a8286`, `postgres.ujonrnbwkpcfnqdshnty`). All other checks clean (0 local-only refs, 0 case mismatches). |
| 2026-11-30 15:05–15:08 | Phase C | `.gitignore` hardening, deleted 9 stray/obsolete files incl. `alter-audit-direct.mjs` (`dfd160f1`), 17 `package.json` `private`/`UNLICENSED` + docs (`e55715a1`), removed `?pgbouncer=true` + fixed `db:seed:reference` + `ignoreCommand` (`77141603`) | PASS — `@indisoftpro/db` `20/20`, `db:seed:reference` (`gst_state=40`, `hsn_sac_master=39`) |
| 2026-11-30 15:36–15:41 | Phase D | Clean-clone check in `D:\temp-release-check` (`task-2949`, dir & volume cleaned) | Partial PASS: `install`, `typecheck` (16/16), `lint` (15/15, 0 errors), `qa:up`, `db:migrate` (73 lane migrations), `qa-seed` PASS; `tenancy.test.ts:117` timed out (`20000ms`) under 13-way CPU load. Superseded by Phase S2 per Mid-Run Amendment. |
| 2026-11-30 15:42–15:53 | Phase S1 | Verified `apps/web` (`18` files, `18.4 KB`), built transitive dep graph, checked `coridawn/*` remotes (`git ls-remote`), committed `SPLIT_PLAN.md`, `ECOSYSTEM.md`, `OWNER_NEXT_STEPS.md`, `SECURITY.md`, `CODEOWNERS`, `dependabot.yml`, `.nvmrc`, CI & Vercel CLI workflows (`49d5de63`, CI turbo fix `f83ac9d5`) | S1 PASS (`LAYOUT = B` confirmed); **`git ls-remote https://github.com/coridawn/*.git` -> `Repository not found`** (cached Windows GCM `tanishq-xin` lacks org access; `gh` absent; no SSH keys). |
| 2026-11-30 15:48–15:50 | Phase F | Vercel MCP (`team_5HKg4eqbLw0QIlKftpiNVXzm`): tested `git_namespaces(github)` (`[]`), `search_repo` (`[]`), created `coridawn-website` (`prj_yuuDvJtM7ZVA5AKQ1ubclIxLi2AN`), `coridawn-auth` (`prj_i18JVlJWDPW1e43fguCIqvHn5AXO`), `coridawn-desktop` (`prj_ic9z9OC6xpAeC6p6WWIh9jkmZnBK`), set Node `22.x` + `bom1` + `previewDeploymentsDisabled: true`, set prod env vars + CSPRNG secrets (`BETTER_AUTH_SECRET` shared, `CRON_SECRET`, `JOB_RUNNER_SECRET`), attached `www.coridawn.com`, `accounts.coridawn.com`, `app.coridawn.com` | PASS — Exact CNAME targets captured: `www` -> `ee23613ce57bbede.vercel-dns-017.com`, `accounts` -> `fb5d22d168c9e918.vercel-dns-017.com`, `app` -> `508b6cd73d04c155.vercel-dns-017.com`. |
| 2026-11-30 16:23–16:31 | Phase S2 (`website`) | Temp split (`D:\temp-split-website`) via `git fast-export` (`172` commits preserved -> `173` w/ standalone root commit), moved `apps/web/*` to root, regenerated `pnpm-lock.yaml`, `0` secrets across `173` commits, clean-clone (`D:\temp-verify-website`) verification, temp dirs deleted | **FULL PASS** — `install` (47.2s), `typecheck` (84.2s), `lint` (44.7s, 0 errors), `test` (`57/57` `@indisoftpro/config`), `build` (`37.3s`, placeholder prod env). |
| 2026-11-30 16:50–18:22 | Phase S2 (`desktop`) | Temp split (`D:\temp-split-desktop`) via `git fast-export -- . :(exclude)packages/db/src/alter-audit-direct.mjs` (`781` commits), `git rm -rf apps/web`, regenerated `pnpm-lock.yaml`, `0` leaked DB cred matches & `0` real secrets across `781` commits; clean-clone (`D:\temp-verify-desktop`) `install`, `typecheck` (15/15), `lint` (15/15, 0 errors), `qa:up`, `db:migrate` (73 lane migrations), `qa-seed`; remainder skipped per user directive, temp dirs & container cleaned up | Partial PASS (`test`, placeholder builds, bundle checks, Playwright **NOT RUN / SKIPPED** per user directive). |
| 2026-11-30 18:23 | Phase S3 | Final `git ls-remote` check on `coridawn-desktop.git` & `coridawn-website.git` | **BLOCKED (`NOT RUN`)** — `remote: Repository not found` from local GCM (`tanishq-xin`). |

---

## Deletions Register (Phase C)

| Path | Reason |
|---|---|
| `{` | Stray empty file accidentally created at repo root during earlier WIP |
| `.tenancy-old.txt` | Obsolete early draft of `packages/db/src/__tests__/tenancy.test.ts` |
| `packages/db/src/alter-audit-direct.mjs` | Unreferenced one-off `0004` hotfix script containing hardcoded Supabase pooler credential |
| `packages/db/src/alter-audit.mjs` | Unreferenced one-off `0004` hotfix script (superseded by Drizzle `0004`) |
| `packages/db/src/alter-audit.ts` | Unreferenced one-off `0004` hotfix script (superseded by Drizzle `0004`) |
| `packages/db/src/run-fix.js` | Unreferenced one-off `0004` hotfix runner |
| `packages/db/src/run-fix.ts` | Unreferenced one-off `0004` hotfix runner |
| `packages/db/src/run-migration.ts` | Unreferenced one-off `0000` initial migration runner (superseded by `drizzle-kit migrate`) |
| `packages/db/src/run-raw-fix.js` | Unreferenced one-off raw fix runner |

---

## Gate Evidence Table

| Check | Command | Result |
|---|---|---|
| `coridawn-website` split & history secret scan | `git fast-export ... \| git fast-import`, `git grep` across 173 commits | **PASS** (172 preserved + 1 root commit, `0` secrets) |
| `coridawn-website` clean-clone install/typecheck/lint/test/build | `pnpm install --frozen-lockfile`, `typecheck`, `lint`, `test`, `build` (placeholder prod env) in `D:\temp-verify-website` | **PASS** (`57/57` `@indisoftpro/config` tests, `0` lint errors, Next.js prod build exit 0) |
| `coridawn-desktop` split & history secret scan | `git fast-export -- . :(exclude)packages/db/src/alter-audit-direct.mjs`, `git grep` across 781 commits | **PASS** (`0` leaked DB cred matches, `0` real secrets; `copilot-atlas.test.ts` mock fixture only) |
| `coridawn-desktop` clean-clone install/typecheck/lint/migrate/seed | `pnpm install --frozen-lockfile`, `turbo run typecheck --concurrency=2`, `turbo run lint --concurrency=2`, `qa:up`, `db:migrate`, `qa-seed` in `D:\temp-verify-desktop` | **PASS** (`15/15` typecheck, `15/15` lint w/ `0` errors, 73 lane migrations) |
| `coridawn-desktop` unit tests, placeholder prod builds, bundle checks, Playwright (`smoke`, `route-crawl`, `capture-e2e`, `cross-subdomain`) | `turbo run test`, `build` (`accounts`/`app`), `gen-modules --check`, `qa:bundle-check`, `capture-bundle-budget`, Playwright | **NOT RUN** (skipped per user directive `"SKIP THE STUPID TESTS"` after `qa-seed`) |
| `apps/tally-bridge` Go tests | `go test ./...` | **NOT RUN** (`go` binary not installed locally; runs in CI) |
| Phase S3 (`coridawn/*` `git push main` + `v0.1.0-private-beta`, `gh` ruleset/secret scanning) | `git ls-remote https://github.com/coridawn/*.git` | **BLOCKED / NOT RUN** (`Repository not found` via cached `tanishq-xin` GCM; `gh` CLI absent) |
| Phase F Vercel projects, env vars & domains | Vercel MCP `create_project`, `update_project`, `create_project_env`, `add_project_domain`, `get_domain_config` | **PASS** (3 projects, Node 22, `bom1`, prod env vars, 3 domains attached) |
| Phase F live Vercel deploy & `smoke-live.mjs` | GitHub Actions CLI deploy + `node scripts/smoke-live.mjs --root coridawn.com` | **NOT RUN** (waiting on Phase S3 push, GitHub repo secrets, owner DB/OAuth/Resend env, and Cloudflare DNS) |

---

## Confirmation Block

- **No force-push performed:** Confirmed (`0` force-pushes; `0` pushes to `tanishq-xin/isp` or `coridawn/*`).
- **Original repo history untouched:** Confirmed (`D:\wt-capture` and `tanishq-xin/isp` history unrewritten; all `fast-export` filtering ran strictly in temp dirs, now deleted).
- **No secret printed or committed:** Confirmed (all secrets omitted from git, docs, logs, and chat; `alter-audit-direct.mjs` deleted from `HEAD` and stripped from `coridawn-desktop` split history; owner rotation required).
- **No production DB touched:** Confirmed (only local isolated Docker `hisab_qa` used and stopped).
- **`d:\indisoftpro` dirty WIP untouched:** Confirmed (verified via `git -C d:\indisoftpro status --short`).
- **`PROD_ENABLED=false` everywhere:** Confirmed (`.env.production.example` and all Vercel production env configs set `PROD_ENABLED=false`, `EINVOICE_LIVE=OFF`, `EWAYBILL_LIVE=OFF`, `GST_FILING_LIVE=OFF`).
- **No extra Vercel resources created:** Confirmed (only `coridawn-website`, `coridawn-auth`, `coridawn-desktop` in team `coridawn`; no billing/plan/Marketplace/Analytics changes).
- **Banned-phrase / legacy domain defaults in production code:** `0` (`urls.ts` defaults to `example.test` unless `ROOT_DOMAIN` is configured; `cookiePrefix: "indisoftpro"` is intentional internal cookie name).
