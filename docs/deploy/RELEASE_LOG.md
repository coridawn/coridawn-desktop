# Release Log — Private Beta 0.1.0

## Owner Authorisation Scope (This Run Only — Amended 2026-11-30 15:41 IST)
- **Authorised (Original + Amendment):**
  - Non-force `git push` of branches and tags (`main`, `v0.1.0-private-beta`) to the `coridawn` GitHub organization repos (`coridawn-desktop`, `coridawn-website`; `coridawn-auth` untouched under LAYOUT B); PRs and merge commits there.
  - `git filter-repo` or `git subtree split` **ONLY** inside throwaway clones in a temp dir (never on `D:\wt-capture` or `tanishq-xin/isp`, which remain unrewritten as the archive).
  - Vercel CLI/MCP actions in team `coridawn` (`team_5HKg4eqbLw0QIlKftpiNVXzm`): create/link `coridawn-website`, `coridawn-auth`, `coridawn-desktop`; configure project settings, production env vars (non-secret defaults + CSPRNG-generated secrets in memory), domains (`www.coridawn.com`, `accounts.coridawn.com`, `app.coridawn.com`); trigger production deployments; read build logs.
  - GitHub Actions workflow files in the split repos calling Vercel CLI (referencing `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` by secret NAME only).
- **Explicitly Not Allowed:**
  - Pushing anything to `tanishq-xin/isp` or `tanishq-coridawn/*` (leave untouched; no deletes).
  - Force-push anywhere, history rewrite of the original repo/`D:\wt-capture`, deleting remote branches/tags/repos.
  - Changing GitHub org/account settings if `gh` lacks auth/plan (document in `OWNER_NEXT_STEPS.md`).
  - Any edit to `d:\indisoftpro` dirty WIP.
  - Connecting to, migrating, seeding, or querying any production/hosted database.
  - Touching Cloudflare, Hostinger, Supabase, Google Workspace, or Resend consoles/APIs.
  - Vercel plan/billing changes, Marketplace integrations, Storage/KV/Blob, Analytics, or Speed Insights.
  - Enabling `prod_enabled` / statutory live flags, hosted AI, or demo companies.
  - Printing, logging, or committing any secret value (names only).

## Action Log

| Timestamp (IST) | Phase | Action / Command | Result |
|---|---|---|---|
| 2026-11-30 14:56 | Setup | `git checkout -b chore/release-prep 411e668b` | PASS — branched cleanly off `feat/deploy-ready` |
| 2026-11-30 14:57 | Phase A | Git recon: `git remote -v`, `git ls-remote --heads isp`, `git merge-base --is-ancestor feat/workhub isp/main` | PASS — remote is `isp`; `isp/main` @ `c660b4f6`; `feat/workhub` (`4697ceea`) already in `isp/main`; `gh` CLI not installed |
| 2026-11-30 14:58 | Phase A | Vercel recon: `vercel --version`, `vercel whoami`, MCP `get_auth_user`, `list_projects`, `git_namespaces`, `search_repo` | CLI `68.0.0` logged out; MCP authenticated as `tanishq-solanki` (Hobby, team `coridawn`, `0` projects, GitHub integration not installed) |
| 2026-11-30 15:02 | Phase B | Secrets scan (tracked + history), local-only refs, Linux binary/case audit, size audit, LF normalization | **SECRET FOUND IN HISTORY:** `packages/db/src/alter-audit-direct.mjs` contains hardcoded hosted Supabase pooler credential (`postgres.ujonrnbwkpcfnqdshnty` @ `aws-0-ap-southeast-2.pooler.supabase.com:6543`) already present on `isp/main` (`520b6900`). **Will stop before Phase E push** until owner rotates it. All other checks clean: 0 local-only refs, 0 case mismatches, Linux x64 binaries in lockfile, `.gitattributes`/`.editorconfig` added. |
| 2026-11-30 15:05 | Phase C.1 | `?pgbouncer=true` Postgres 17 check | **CONFIRMED DEFECT:** `postgres.js` + Postgres 17 failed with `unrecognized configuration parameter "pgbouncer"`; removing from `.env.production.example` and docs in C.3. |
| 2026-11-30 15:05 | Phase C.1 | Removed stray/unreferenced files (`{`, `.tenancy-old.txt`, `packages/db/src/{alter-audit-direct.mjs,alter-audit.mjs,alter-audit.ts,run-fix.js,run-fix.ts,run-migration.ts,run-raw-fix.js}`) and hardened `.gitignore` | PASS — removed stray file `{`, obsolete `.tenancy-old.txt` duplicate, and 7 unreferenced migration-0000/0004 fix scripts (including leaked credential file `alter-audit-direct.mjs`). |

## Deletions Register (Phase C)

| Path | Reason |
|---|---|
| `{` | Stray empty file accidentally created at repo root during earlier WIP |
| `.tenancy-old.txt` | Obsolete early draft of `packages/db/src/__tests__/tenancy.test.ts` |
| `packages/db/src/alter-audit-direct.mjs` | Unreferenced one-off `0004` hotfix script containing hardcoded Supabase pooler credential (owner must rotate password) |
| `packages/db/src/alter-audit.mjs` | Unreferenced one-off `0004` hotfix script (superseded by Drizzle migrations `0004`) |
| `packages/db/src/alter-audit.ts` | Unreferenced one-off `0004` hotfix script (superseded by Drizzle migrations `0004`) |
| `packages/db/src/run-fix.js` | Unreferenced one-off `0004` hotfix runner |
| `packages/db/src/run-fix.ts` | Unreferenced one-off `0004` hotfix runner |
| `packages/db/src/run-migration.ts` | Unreferenced one-off `0000` initial migration runner (superseded by `drizzle-kit migrate`) |
| `packages/db/src/run-raw-fix.js` | Unreferenced one-off raw fix runner |

| 2026-11-30 15:06 | Phase C.2 | Updated all 17 `package.json` (`private: true`, `license: UNLICENSED`), wrote `README.md`, `docs/README.md`, `CHANGELOG.md`, `scripts/README.md`, updated `docs/STATE.md` | PASS — verified all documented scripts exist in root `package.json` and removed stale `demo:reset` reference |
| 2026-11-30 15:08 | Phase C.3 | Removed `?pgbouncer=true` across `.env.production.example`/docs, documented IPv4 session-mode pooler (`:5432`), added `seedGstStates` (`gst_state`) to `db:seed:reference`, updated `ignoreCommand` in 3 `vercel.json`s to skip non-`main` branches | PASS — `@indisoftpro/db` tests `20/20`, `pnpm db:seed:reference` (`gst_state=40`, `hsn_sac_master=39`, `0` company/user rows changed), POSIX `sh` `ignoreCommand` dry-run (`0` skip non-main, `1` build main) |
