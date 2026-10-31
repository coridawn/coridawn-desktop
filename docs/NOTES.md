# docs/NOTES.md — official library/API references consulted

Pinned versions and sources (accessed 27 Oct 2026):

- PostgreSQL 17 (docker `postgres:17-alpine`, matches `packages/db` target):
  - Row Security Policies incl. `FORCE ROW LEVEL SECURITY`, superuser/BYPASSRLS bypass: https://www.postgresql.org/docs/17/ddl-rowsecurity.html
  - `set_config(name, value, is_local)` / `current_setting(name, missing_ok)`: https://www.postgresql.org/docs/17/functions-admin.html
    - `is_local = true` applies only during the current transaction (SET LOCAL semantics); reset at commit/rollback. `current_setting(..., true)` returns NULL when missing.
- postgres.js 3.4.9 (`packages/db` dependency): https://github.com/porsager/postgres
  - `sql.begin()` runs the callback on a single checked-out connection for the transaction; tenant context must be set inside that same transaction.
- Better Auth 1.7.12:
  - Next.js integration (catch-all route, handler): https://better-auth.com/docs/integrations/next
  - basePath option: https://github.com/better-auth/better-auth/blob/next/docs/content/docs/reference/options.mdx
  - trustedOrigins (CSRF protection, open redirect prevention): https://github.com/better-auth/better-auth/blob/next/docs/content/docs/reference/security.mdx
  - Cross-subdomain cookies: https://github.com/better-auth/better-auth/blob/next/docs/content/docs/concepts/cookies.mdx
  - Email OTP plugin: https://better-auth.com/docs/plugins/email-otp
  - Organization plugin: https://better-auth.com/docs/plugins/organization
- Drizzle ORM 0.45.4 / drizzle-kit 0.30.1: https://orm.drizzle.team/
- Hugeicons React 1.1.10 / @hugeicons/core-free-icons:
  - React integration overview: https://hugeicons.com/docs/integrations/react/overview
  - Best practices (tree-shaking, named imports): https://hugeicons.com/docs/integrations/react/best-practices
  - @hugeicons/react package: https://www.npmjs.com/package/@hugeicons/react
  - @hugeicons/core-free-icons package: https://registry.npmjs.org/%40hugeicons%2Fcore-free-icons
  - License: MIT
- Phosphor Icons React 2.1.10 (@phosphor-icons/react):
  - React package: https://www.npmjs.com/package/@phosphor-icons/react
  - License: MIT (https://github.com/phosphor-icons/react/blob/master/LICENSE)
  - Weight options: regular, thin, light, bold, fill, duotone
- TallyPrime XML/HTTP Integration & Configuration (accessed 27 Oct 2026):
  - XML/HTTP server overview & XML Request/Response envelopes: https://help.tallysolutions.com/tally-prime/integration-tally-prime/xml-tally-prime/
  - Connectivity Client/Server configuration (default port 9000, F1 > Settings > Connectivity): https://help.tallysolutions.com/tally-prime/connectivity-tally-prime/tallyprime-as-client-and-server/
  - Export data to XML format (Alt+E > Masters/Transactions > XML Data Interchange): https://help.tallysolutions.com/tally-prime/data-management-tally-prime/export-data-tally-prime/
  - **TallyPrime XML API envelope formats (accessed 27 Oct 2026):**
    - List of Companies request: TYPE=Data + ID="List of Companies" in HEADER; inline TDL COLLECTION block in DESC; response contains `<CompanyName>` elements (community-confirmed, tdlexpert.com, accessed 2026-10-27).
    - Company Object export: TYPE=Object + SUBTYPE=Company + ID TYPE="Name" in HEADER; FETCHLIST in DESC; response: BODY > DATA > TALLYMESSAGE > COMPANY[@NAME] with typed field elements (tallysolutions.com + stackoverflow.com, accessed 2026-10-27).
    - Key Company object fields: NAME, MAILINGNAME, ADDRESS, STATENAME, BOOKSFROM (format "D-M-YYYY"), STARTINGFROM, GSTREGNUMBER, INCOMETAXNUMBER (PAN), BASECURRENCYNAME.
    - BOOKSFROM date format is "D-M-YYYY" (e.g. "1-4-2025"), NOT the old Tally ERP 9 YYYYMMDD format.
    - TallyPrime returns HTTP 200 with `<RESPONSE>Unknown Request, cannot be processed</RESPONSE>` for malformed or unrecognised requests (doRequest now detects this and returns a Go error).
    - GSTIN is stored under `GSTREGNUMBER`; in some companies it may be in the Tax Unit object (`SUBTYPE=Tax Unit`, `ID TYPE="Name"="Default Tax Unit"`), queried with SVCURRENTCOMPANY.
- TallyPrime migration contract (accessed 28 Oct 2026) — see `docs/import-tally.md` for the full mapping:
  - Sample XML (master + voucher tag hierarchy, collection export, Day Book, Trial Balance): https://help.tallysolutions.com/sample-xml/
  - Export Data (masters with ledger balances, dependent masters, transaction period): https://help.tallysolutions.com/export-data-in-tally/
  - 28 predefined groups and their primary/subgroup parent: https://help.tallysolutions.com/ledgers-and-groups-in-tallyprime/
  - Voucher types: https://help.tallysolutions.com/voucher-types-tally/
  - Cost centre allocation: https://help.tallysolutions.com/cost-centre-or-profit-centre-tally/
  - TallyPrime Official Shortcut Keys (F4 Contra, F5 Payment, F6 Receipt, F7 Journal, F8 Sales, F9 Purchase, Alt+F8 Delivery Note, Alt+F9 Receipt Note, Alt+F6/Ctrl+F8 Credit Note, Alt+F5/Ctrl+F9 Debit Note, Alt+F7 Stock Journal, Ctrl+F10 Memos, Ctrl+H Change Mode, Ctrl+L Optional, Ctrl+T Post-Dated, Ctrl+A Accept/Save; accessed 29 Oct 2026): https://help.tallysolutions.com/tally-prime/shortcut-keys-tally-prime/
- No new XML library was added: `packages/kernel/src/migration/xml.ts` is a purpose-built parser for Tally's
  well-formed export dialect (elements, attributes, CDATA, entity refs, self-closing tags) with its own tests. The Go
  bridge uses the standard library `encoding/xml`.

- GSTIN Specification & State Codes (CBIC / GSTN, accessed 27 Oct 2026):
  - GSTIN 15-character format specification & state code list (01-38, 97): https://www.gst.gov.in/ and https://cbic-gst.gov.in/
  - Luhn mod-36 checksum algorithm (alternating weights 1 and 2, quotient + remainder addition, mod 36 complement)
- GitHub identicons (accessed 28 Oct 2026):
  - Blog: https://github.blog/news-insights/company-news/identicons/ - 5x5 mirrored "pixel" sprites; hash-determined pattern and colour.
  - Algorithm reference: https://github.com/dgraham/identicon - MD5 of the seed; 15 nibbles (even = painted) fill the centre column then the two left columns; the last 28 bits are HHHSSLL (hue 0-4095 -> 0-360, saturation 65-s*20/255, lightness 75-l*20/255); background #f0f0f0; half-cell margin.
  - Reimplemented from scratch in `packages/identicon` (`@indisoftpro/identicon`): no third-party code, no runtime dependencies.
  - Verified against GitHub's production output: `identicons.github.com/jasonlong.png` corresponds to user id 6104; our sprite grid and colour (#83d6a7) match exactly.
  - Status: AI-verified (engineering check against the live reference PNG).
- Sharp 0.35.5 (accessed 27 Oct 2026):
  - Documentation: https://sharp.pixelplumbing.com/
  - Image resizing, metadata stripping (with `.toFormat('webp').strip()`), raster re-encoding to 512px.
  - License: Apache-2.0
- Accounting software formats spike (Busy, Vyapar, Zoho Books, QuickBooks) (accessed 27 Oct 2026):
  - Busy, Vyapar, Zoho Books, QuickBooks proprietary desktop database formats (e.g. Access MDB, encrypted SQLite, proprietary dat/qbw) are undocumented and unsupported for direct reading.
  - Supported interchange formats: Tally XML, Excel/CSV templates, ZIP archives.
  - Status for proprietary binary folder imports: UNRESOLVED.

## Decisions

### Better Auth organization plugin

**Decision: NOT adopted.** The Better Auth organization plugin creates its own tables (`organization`, `organizationMember`, `organizationRole`, optionally `team` and `teamMember`) which would create a parallel tenant model to our existing `company` and `membership` tables. This would introduce:

- Data duplication and synchronization complexity
- Conflicting source of truth for tenancy
- Migration overhead to maintain two systems
- Confusion in the codebase about which model to use

Our existing model (`company` + `membership` with role field) already serves the same purpose and is the source of truth for our domain. We will continue using our own model and build plan/entitlement logic on top of it.

### Wave 0 root dependencies

Three devDependencies were added to the root `package.json`, all already resolved elsewhere in the workspace so no new version entered the lockfile:

- `tsx@^4.23.15` — `scripts/seed-demo.ts` imports `packages/db`, `packages/kernel` and `packages/services` from TypeScript source. Node ESM cannot do that: it rejects directory imports (`./schema`) and does not strip types. tsx is the runner; it is not a build tool and nothing ships with it.
- `decimal.js@10.6.0` — the seed generates money as decimal strings. Pinned to the exact version `packages/kernel` already uses so one Decimal implementation is in play.
- `drizzle-orm@^0.45.4` — the seed needs `eq` for its lookups. Same version as `packages/db`.

Nothing else was added. `scripts/gate.mjs`, `scripts/gen-modules.mjs`, `scripts/env.mjs` and `packages/db/scripts/migrate-lanes.mjs` use only `node:` builtins.

### Environment: the pnpm shim on this machine

`C:\Users\offic\AppData\Roaming\.shim\pnpm.exe` is an nvm-windows shim that fails with "pnpm is not installed for this Node.js version. Run: corepack enable" because `NVM_SYMLINK` is empty and nvm retired `corepack.exe` in the shim directory. The real binary works:

```
export PATH="/c/Users/offic/AppData/Roaming/nvm/v25.9.0:$PATH"
```

Every `pnpm ...` in this repo (including the nested call inside `pnpm db:migrate`) needs that on PATH. Fixing it permanently means repairing nvm's symlink or running `corepack enable` under node v25.9.0 — a machine-level change, deliberately not made from inside the repo.

### Phase 0 dependencies

Three workspace links were added, no new package from npm:

- `apps/app` → `@indisoftpro/contracts` — the dashboard imports the `Period`, `Kpi`, `Observation`
  and `ReportScope` types instead of redeclaring them. Type-only, so it never reaches the client
  bundle.
- `apps/app` → `@indisoftpro/services` — `(shell)/dashboard/page.tsx` calls
  `createReportQueries()` through `src/lib/dashboard-data.ts`.
- `packages/services` → `@indisoftpro/kernel` (devDependency) — `dashboard-summary.test.ts` seeds
  its own company by posting vouchers, and posting is kernel-only. The kernel does not depend on
  services, so there is no cycle; it is a devDependency because no shipped code imports it.

### Phase 4 dependencies

- `packages/ai` → `zod@^4.6.7` — validates the plan JSON a model returns (`parsePlan`), so a
  hosted provider cannot smuggle an unknown tool or argument shape into the executor. Same
  major already resolved elsewhere in the workspace.
- `packages/services` → `@indisoftpro/ai` — the executor, answer pipeline, chat, report, overlap
  and portfolio services import the shared `ToolName`, `Fact`, `Source` and template types. No
  cycle: `packages/ai` depends on nothing in `packages/services`.

### Phase 5 dependencies

- `apps/app` → `qrcode` + `@types/qrcode` — renders the mock e-invoice QR payload as a data URL on the voucher detail page. Deterministic sandbox value; no network call.
- No new workspace package. Excel export is SpreadsheetML generated inline in `/gst/export`, so no spreadsheet dependency.
- `packages/db` changed after the Wave 0 marker as a bug fix: `PREDEFINED_LEDGERS_SEED` gained Input/Output Cess, and `202610311800_lane-e-gst_cess-ledgers.sql` backfills them for existing companies (announced in RESUME).

### Phase 6 dependencies and wiring

- `packages/services` → `read-excel-file@^9` — reads `.xlsx` statements into rows without a spreadsheet engine; CSV is parsed in-house (RFC 4180). No other new dependency.
- New env names (no values committed): `JOB_RUNNER_SECRET`, `JOB_RUNNER_URL`, `JOB_RUNNER_DATABASE_URL`, `QSTASH_TOKEN`, `QSTASH_URL`, `QSTASH_CURRENT_SIGNING_KEY`, `RESEND_API_KEY`, `REMINDER_FROM_EMAIL`.
- `apps/app/scripts/jobs-runner.mjs` polls every minute in development; production can point QStash at `POST /api/jobs/run`.
- New lane module registrations (`pnpm gen:modules`): `automation` adds `/automation` to the sidebar and palette; `bank` adds palette entries for `/banking`. The existing `/banking` sidebar entry now resolves to the new screen.
- `packages/db` changed after the Wave 0 marker as announced schema work: two lane-F migrations add the automation and bank tables plus reminder approval columns (see RESUME).
