# Repository Split Plan (Mid-Run Course Correction — `LAYOUT = B`)

**Decision:** **`LAYOUT = B` confirmed workable and adopted.**  
**Base archive:** `D:\wt-capture` (`chore/release-prep`, derived from `feat/deploy-ready` @ `411e668b`) — left unrewritten.

---

## 1. `apps/web` Presence Verification (Phase S1.1)

- Verified via `git ls-tree --name-only 411e668b apps/` on `feat/deploy-ready` and `chore/release-prep`:
  `apps/accounts`, `apps/app`, `apps/tally-bridge`, `apps/web` (Note: `d:\coridawn` dirty WIP has a different tree and was not touched).
- `apps/web` comprises 18 tracked files (18.4 KB total): marketing landing page (`/`), legal/trust pages (`/privacy`, `/terms`, `/security`, `/contact`), `robots.ts`, `/api/health`, `src/proxy.ts`, `.well-known/security.txt`, and Next/ESLint/Vercel configs.

---

## 2. Transitive App Dependency Graph (Phase S1.2)

| Application                            | Direct Workspace Deps                                                          | Transitive Workspace Deps                             | Tracked Size / Files | Test / Build Entrypoints                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------- | -------------------- | ------------------------------------------------------------------------- |
| `apps/app` (`@coridawn/app`)           | All 13 workspace packages                                                      | All 13 workspace packages                             | 770 files / 8,292 KB | `pnpm typecheck`, `lint`, `build`, `test:e2e`, `test:e2e:cross-subdomain` |
| `apps/accounts` (`@coridawn/accounts`) | `auth`, `config`, `db`, `i18n`, `identicon`, `kernel`, `services`, `tax`, `ui` | **12 of 13** (all except `importers`, via `services`) | 90 files / 425 KB    | `pnpm typecheck`, `lint`, `build`, `vitest run` (`16` tests)              |
| `apps/web` (`@coridawn/web`)           | `config`, `ui`                                                                 | `config`, `i18n`, `ui` (3 packages)                   | 18 files / 18.4 KB   | `pnpm typecheck`, `lint`, `build`                                         |
| `apps/tally-bridge`                    | None (Go module)                                                               | None                                                  | 9 files / 73.6 KB    | `go test ./...` (`go` absent on local machine; checked in CI)             |

---

## 3. Package Inventory Table (`packages/*` -> Consumers -> Size -> Churn)

| Package                | Direct Consumers (Apps & Packages)                                 | Transitive App Consumers | Files | Size (KB) | Churn / Coupling Role                                         |
| ---------------------- | ------------------------------------------------------------------ | ------------------------ | ----- | --------: | ------------------------------------------------------------- |
| `@coridawn/ai`         | `app`, `services`                                                  | `app`, `accounts`        | 49    |     452.0 | High — AI gateway, copilot brain, embeddings                  |
| `@coridawn/auth`       | `app`, `accounts`                                                  | `app`, `accounts`        | 22    |     118.6 | Medium — Better Auth config, session/CSRF/entitlements        |
| `@coridawn/config`     | All 3 apps + all 12 sibling packages                               | `app`, `accounts`, `web` | 26    |      84.0 | Medium — `urls.ts`, `env.ts`, `http.ts`, ESLint/tsconfig      |
| `@coridawn/contracts`  | `app`, `services`, `tax`, `validation`                             | `app`, `accounts`        | 27    |     245.2 | High — shared API & form DTOs                                 |
| `@coridawn/db`         | `app`, `accounts`, `auth`, `kernel`, `services`                    | `app`, `accounts`        | 147   |   1,143.4 | Very High — Drizzle schema, 73 migrations, tenant RLS helpers |
| `@coridawn/i18n`       | `app`, `accounts`, `ui`                                            | `app`, `accounts`, `web` | 10    |      40.7 | Low — locale dictionaries (`en`, `hi`, etc.)                  |
| `@coridawn/identicon`  | `app`, `accounts`                                                  | `app`, `accounts`        | 7     |      15.2 | Low — company SVG avatar generator                            |
| `@coridawn/importers`  | `app`                                                              | `app`                    | 17    |     291.0 | Medium — Tally/Excel/CSV ingestion                            |
| `@coridawn/kernel`     | `app`, `accounts`, `importers`, `services`                         | `app`, `accounts`        | 26    |     475.6 | Medium — single-writer double-entry posting engine            |
| `@coridawn/services`   | `app`, `accounts`, `importers`                                     | `app`, `accounts`        | 297   |   4,067.9 | Very High — onboarding, GST, billing, capture, notifications  |
| `@coridawn/tax`        | `app`, `accounts`, `importers`, `kernel`, `services`, `validation` | `app`, `accounts`        | 16    |      68.7 | High — GST/TDS/TCS statutory rules & rates                    |
| `@coridawn/ui`         | `app`, `accounts`, `web`                                           | `app`, `accounts`, `web` | 187   |   1,584.3 | Medium — ReUI/Base UI primitives & `globals.css`              |
| `@coridawn/validation` | `app`, `services`                                                  | `app`, `accounts`        | 16    |      66.3 | Medium — GSTIN/PAN/HSN/bill validators                        |

---

## 4. Layout Rationale (`LAYOUT = B` Confirmed)

- **`coridawn-desktop`** (`apps/app` + `apps/accounts` + `apps/tally-bridge` + all `packages/*` + `scripts/` + `docs/` + `content/`): retains one shared Drizzle migration stream, one Better Auth module, one `packages/services` & `packages/kernel`, and zero cross-repo package drift. Because `apps/accounts` already consumes 12 of 13 workspace packages transitively, `LAYOUT = A` would force high-churn multi-package vendoring and constant cross-repo lockstep PRs.
- **`coridawn-website`** (standalone extracted from `apps/web` + minimal `@coridawn/config`, `@coridawn/ui`, `@coridawn/i18n` workspace at repo root): keeps marketing/legal deployments fast, clean, and isolated with Next.js app directly at repository root (`Root Directory = ""` on Vercel).
- Under `LAYOUT = B`, no separate auth GitHub repo is used; Vercel project `coridawn-auth` deploys `apps/accounts` directly from `coridawn/coridawn-desktop`.

---

## 5. Cross-App Contract Checklist (`accounts` <-> `app`)

Both `coridawn-auth` (`apps/accounts`) and `coridawn-desktop` (`apps/app`) deploy from `coridawn-desktop` under `LAYOUT = B`, and MUST share identical production values for:

1. **`BETTER_AUTH_SECRET`**: `>= 32`-character CSPRNG secret (`openssl rand -hex 32`), identical across both Vercel projects.
2. **`ROOT_DOMAIN` / `COOKIE_DOMAIN`**: `ROOT_DOMAIN=coridawn.com`, `COOKIE_DOMAIN=.coridawn.com` (leading dot normalized identically by `packages/auth/src/config.ts`).
3. **Cookie prefix & name**: `advanced.cookiePrefix: "coridawn"` in `packages/auth/src/auth.ts` -> cookie `indisoftpro.session_token` (`HttpOnly`, `Secure`, `SameSite=Lax` in production).
4. **Session shape**: `Session = typeof auth.$Infer.Session`, `cookieCache.enabled = false`, `additionalFields.activeCompanyId`, DB-backed `rateLimit`.
5. **Origin allowlist & Email**: identical `WWW_URL`, `ACCOUNTS_URL`, `APP_URL`, `AUTH_FROM_EMAIL` (on verified Resend subdomain, e.g. `auth@send.coridawn.com`), `RESEND_API_KEY`, `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
6. **Database schema & migrations**: live strictly in `coridawn-desktop` (`packages/db/drizzle` + `packages/db/migrations`); migrations run before deploying `coridawn-auth` or `coridawn-desktop`.

---

## 6. Lingering Legacy Domain Audit (`coridawn` / old spellings)

- Production source scan across `apps/`, `packages/`, `scripts/`: **0** hardcoded `indisoftpro.com`, `indisoftpro.in`, `indisoftpro.app`, `cordawn.in`, or `coridawn.in` runtime defaults.
- `packages/config/src/urls.ts` falls back to `example.test` when `ROOT_DOMAIN` is unset (or `localhost` in dev) and requires `ROOT_DOMAIN=coridawn.com` in production.
- Intentional non-domain identifier kept: `cookiePrefix: "coridawn"` in `packages/auth/src/auth.ts`.
- Historical test strings (`packages/auth/src/__tests__/auth-security.test.ts`, `packages/config/src/__tests__/env.test.ts`, `packages/services/src/__tests__/{communication,rbac-totp,voucher-reminders}.test.ts`) and archival planning docs under `docs/` still reference example `coridawn.*` strings cleanly without affecting runtime behavior.
