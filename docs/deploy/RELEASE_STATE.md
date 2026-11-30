# Release State (`chore/release-prep`)

## DECISIONS
- **[2026-11-30 15:41 IST — MID-RUN COURSE CORRECTION: GITHUB ORG REPOS (`LAYOUT = B`)]**
  - **LAYOUT = B** (active):
    - `coridawn-desktop` (`https://github.com/coridawn/coridawn-desktop.git`): full product monorepo (`apps/app`, `apps/accounts`, `apps/tally-bridge`, all `packages/*`, `scripts/`, `docs/`, `content/`, CI).
    - `coridawn-website` (`https://github.com/coridawn/coridawn-website.git`): `apps/web` standalone (repo root, own `pnpm-lock.yaml`, CI & Vercel CLI workflow).
    - `coridawn-auth` (`https://github.com/coridawn/coridawn-auth.git`): left untouched and empty (reserved / can be archived).
  - `tanishq-xin/isp`, `tanishq-coridawn/*`, and `d:\indisoftpro` dirty WIP left 100% untouched.
- **[2026-11-30 18:22 IST — USER DIRECTIVE]** Skipped remaining long-running `coridawn-desktop` `test`/`build`/Playwright re-run in `D:\temp-verify-desktop` to complete deliverables and hand over exact push + console steps.

## NOW
- **Branch:** `chore/release-prep` in `D:\wt-capture` (clean archive; ready for final deliverables commit).
- **Status:** Stopped before Phase S3 `git push` because `git ls-remote` to `https://github.com/coridawn/*.git` returned `remote: Repository not found` from this workstation (local Windows Git Credential Manager uses `tanishq-xin`, which lacks access to private `coridawn/*` org repos; `gh` CLI not installed; no SSH keys in `~/.ssh`).

## DONE
- [x] Setup + Phase A + Phase B (`4024c5f2`): Recon + secrets/history scan (`alter-audit-direct.mjs` found in history) + `.gitattributes`/`.editorconfig`.
- [x] Phase C (`dfd160f1`, `e55715a1`, `77141603`): Hardened `.gitignore`, deleted 9 stray/obsolete scripts (`alter-audit-direct.mjs` etc.), `private: true`/`UNLICENSED` in all 17 manifests, fixed `?pgbouncer=true` defect, added `seedGstStates` to `db:seed:reference`, fixed POSIX `ignoreCommand` across `vercel.json`s.
- [x] Phase S1 (`49d5de63`): Confirmed `apps/web` (`18` files, `18.4 KB`), mapped transitive workspace graph (`apps/accounts` uses 12/13 packages -> confirms `LAYOUT = B`), wrote `docs/deploy/SPLIT_PLAN.md`, `docs/ECOSYSTEM.md`, `docs/deploy/OWNER_NEXT_STEPS.md`, `SECURITY.md`, `.github/CODEOWNERS`, `.github/dependabot.yml`, `.nvmrc`, CI & temporary Vercel CLI deploy workflows, and CI turbo concurrency fix (`f83ac9d5`).
- [x] Phase S2 (`coridawn-website` — FULL PASS): `git fast-export` preserved `172` commits (`173` total), moved `apps/web/*` to repo root, regenerated `pnpm-lock.yaml`, `0` secrets across all `173` commits, clean-clone `install` / `typecheck` / `lint` (0 errors) / `test` (`57/57` `@indisoftpro/config`) / `build` (placeholder prod env) ALL PASSED. Temp dirs removed.
- [x] Phase S2 (`coridawn-desktop` — PARTIAL PASS, remainder skipped per user directive): `git fast-export` stripped `alter-audit-direct.mjs` across `781` commits (`0` leaked credential matches, `0` real secrets), removed `apps/web`, regenerated `pnpm-lock.yaml`, clean-clone `install` / `typecheck` (15/15) / `lint` (15/15, 0 errors) / `qa:up` / `db:migrate` (73 lane migrations) / `qa-seed` PASSED. Remaining `pnpm test`, placeholder prod builds, bundle checks, and Playwright skipped per user directive; temp dirs & container cleaned up.
- [x] Phase F (Vercel Hobby, team `coridawn` `team_5HKg4eqbLw0QIlKftpiNVXzm`): Verified GitHub org integration unavailable (`git_namespaces: []`, `search_repo: []`); created `coridawn-website` (`prj_yuuDvJtM7ZVA5AKQ1ubclIxLi2AN`), `coridawn-auth` (`prj_i18JVlJWDPW1e43fguCIqvHn5AXO`), `coridawn-desktop` (`prj_ic9z9OC6xpAeC6p6WWIh9jkmZnBK`) with Node `22.x`, region `bom1`, preview deployments disabled, production env defaults (`ROOT_DOMAIN=coridawn.com`, `COOKIE_DOMAIN=.coridawn.com`, `PROD_ENABLED=false`, shared `BETTER_AUTH_SECRET`, `CRON_SECRET`, `JOB_RUNNER_SECRET`), and attached domains `www.coridawn.com`, `accounts.coridawn.com`, `app.coridawn.com` with exact CNAME targets captured.

## BLOCKERS
- **B-1 (Git Auth for S3 Push):** Authenticate Git on this machine as a `coridawn` org member (`Repository not found` via cached `tanishq-xin` GCM), then run the Pre-Step push in `docs/deploy/OWNER_NEXT_STEPS.md`.
- **B-2 (Security Rotation):** Rotate `postgres.ujonrnbwkpcfnqdshnty` password (`aws-0-ap-southeast-2.pooler.supabase.com`) in Supabase (exposed in `tanishq-xin/isp` git history).

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git log --oneline -8
```
