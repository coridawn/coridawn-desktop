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
- GSTIN Specification & State Codes (CBIC / GSTN, accessed 27 Oct 2026):
  - GSTIN 15-character format specification & state code list (01-38, 97): https://www.gst.gov.in/ and https://cbic-gst.gov.in/
  - Luhn mod-36 checksum algorithm (alternating weights 1 and 2, quotient + remainder addition, mod 36 complement)
- Jdenticon 3.3.0 (accessed 27 Oct 2026):
  - Documentation: https://jdenticon.com/
  - Package: https://www.npmjs.com/package/jdenticon
  - License: MIT (https://github.com/dmester/jdenticon/blob/master/LICENSE.txt)
  - Produces deterministic geometric SVG identicons from seed strings. (Note: GitHub uses its own identicon algorithm; jdenticon produces equivalent geometric avatars).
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
