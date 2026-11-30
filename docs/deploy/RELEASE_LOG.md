# Release Log — Private Beta 0.1.0

## Owner Authorisation Scope (This Run Only)
- **Authorised:**
  - Non-force `git push` of branches and tags to `isp` (`https://github.com/tanishq-xin/isp.git`).
  - Opening a PR and merging into `main` with a merge commit once CI checks are green.
  - Vercel CLI/MCP actions in team `coridawn` (`team_5HKg4eqbLw0QIlKftpiNVXzm`): create/link `indisoftpro-web`, `indisoftpro-accounts`, `indisoftpro-app`; configure project settings, production env vars (non-secret defaults + CSPRNG-generated `BETTER_AUTH_SECRET` / `CRON_SECRET`), domains (`www.`, `accounts.`, `app.`); trigger production deployments; read build logs.
- **Explicitly Not Allowed:**
  - Force-push, history rewrite, deleting remote branches/tags, `reset --hard`, `clean -fd` outside ignored build output.
  - Any edit to `d:\indisoftpro` dirty WIP.
  - Connecting to, migrating, seeding, or querying any production/hosted database.
  - Touching Cloudflare, Hostinger, Supabase, Google, or Resend consoles/APIs.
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
