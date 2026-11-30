# Release State (`chore/release-prep`)

## NOW
- **Branch:** `chore/release-prep` (from `feat/deploy-ready` @ `411e668b`)
- **Current Phase:** Phase C.3 — Docs/DB review fixes (`?pgbouncer=true` removal, Supabase session-mode pooler `:5432`, `db:seed:reference` global vs company masters clarification, `ignoreCommand` non-main skip).

## DONE
- [x] Setup + Phase A (`4024c5f2` base) & Phase B (`.gitattributes`/`.editorconfig` `4024c5f2`): secrets/history scan found leaked Supabase credential in `packages/db/src/alter-audit-direct.mjs` (already on `isp/main`).
- [x] Phase C.1 (`dfd160f1`): Hardened `.gitignore`, removed stray `{`, `.tenancy-old.txt`, and 7 unreferenced `packages/db/src` scripts (`alter-audit-direct.mjs` etc.).
- [x] Phase C.2: Set `"private": true` + `"license": "UNLICENSED"` in all 17 `package.json` manifests; added `README.md`, `docs/README.md`, `CHANGELOG.md`, `scripts/README.md`, updated `docs/STATE.md`.

## DECISIONS
- **STOP BEFORE PHASE E PUSH** until owner rotates the `ujonrnbwkpcfnqdshnty` Supabase DB password leaked in earlier `isp/main` history.

## BLOCKERS
- **B-1:** Rotate `postgres.ujonrnbwkpcfnqdshnty` password on `aws-0-ap-southeast-2.pooler.supabase.com`.
- **B-2:** `gh` CLI absent, `vercel` CLI logged out, Vercel GitHub App not installed on `tanishq-xin/isp`.

## RESUME
```powershell
Set-Location D:\wt-capture
git branch --show-current
git log --oneline -5
```
