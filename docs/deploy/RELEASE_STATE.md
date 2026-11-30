# Release State (`chore/release-prep`)

## NOW
- **Branch:** `chore/release-prep` (from `feat/deploy-ready` @ `411e668b`)
- **Current Phase:** Phase D — Fresh clean-clone verification (`pnpm install --frozen-lockfile`, `typecheck`, `lint`, 3 builds with placeholder prod env, `gen-modules --check`, `qa-bundle-check`, `capture-bundle-budget`, Chromium Playwright).

## DONE
- [x] Setup + Phase A + Phase B (`4024c5f2`): Recon + secrets/history scan (`alter-audit-direct.mjs` found in history) + `.gitattributes`/`.editorconfig`.
- [x] Phase C.1 (`dfd160f1`): Hardened `.gitignore`, deleted stray `{`, `.tenancy-old.txt`, and 7 obsolete db scripts (`alter-audit-direct.mjs`, etc.).
- [x] Phase C.2 (`e55715a1`): `private: true` + `license: UNLICENSED` in all 17 manifests; added `README.md`, `docs/README.md`, `CHANGELOG.md`, `scripts/README.md`, `docs/STATE.md`.
- [x] Phase C.3: Fixed `?pgbouncer=true` defect across docs/templates, documented Supabase IPv4 session-mode pooler `:5432`, added `seedGstStates` to `db:seed:reference`, added non-`main` `ignoreCommand` skip across `vercel.json`s, verified `20/20` db tests + `db:seed:reference` + `sh` dry-run.

## DECISIONS
- **STOP BEFORE PHASE E PUSH** until owner rotates `postgres.ujonrnbwkpcfnqdshnty` on `aws-0-ap-southeast-2.pooler.supabase.com`.

## BLOCKERS
- **B-1:** Rotate `postgres.ujonrnbwkpcfnqdshnty` password on `aws-0-ap-southeast-2.pooler.supabase.com` before pushing.
- **B-2:** `gh` CLI absent, `vercel` CLI logged out, Vercel GitHub App not installed on `tanishq-xin/isp`.

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git log --oneline -6
```
