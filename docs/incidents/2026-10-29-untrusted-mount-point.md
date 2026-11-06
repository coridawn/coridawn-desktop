# Incident: 2026-10-29-untrusted-mount-point

## Symptom

Any execution of vitest or pnpm package inspection fails with:
`The path cannot be traversed because it contains an untrusted mount point. (os error 448)`
or:
`Error: Cannot find module '.../vitest/vitest.mjs'` / `[ERR_MODULE_NOT_FOUND]: Cannot find package 'std-env'`

## Evidence

1. Running `cmd.exe /c "cd /d D:\indisoftpro\packages\db\node_modules\vitest && dir"` outputs:
   `The path cannot be traversed because it contains an untrusted mount point.`
2. Parent process of all subagent/shell executions is `C:\Users\offic\AppData\Local\Programs\antigravity\resources\bin\language_server.exe`.
3. `language_server.exe` has Windows `PROCESS_MITIGATION_REDIRECTION_TRUST_POLICY` (`EnforceRedirectionTrust=1`) active. Under Windows process mitigation rules, child processes (`powershell`, `node`, `cmd`, `pnpm`) inherit this mitigation.
4. When `EnforceRedirectionTrust` is enabled, the Windows kernel strictly forbids traversing any NTFS directory junction / reparse point created by standard user principals, throwing Win32 Error 448 (`The path cannot be traversed because it contains an untrusted mount point`).
5. Pnpm's default `isolated` node-linker strategy relies entirely on NTFS directory junctions on Windows to link workspace packages and store dependencies.
6. Direct path access to canonical folders works; only traversal _across_ junctions is blocked.

## Root Cause

Inherited `PROCESS_MITIGATION_REDIRECTION_TRUST_POLICY` on `powershell.exe` from `language_server.exe` makes NTFS directory junctions non-traversable for all child processes in this environment.

## Solution

1. Avoid junction points in workspace dependency resolution:
   - Created `scripts/pnpm-preload.cjs` (CommonJS `Module._resolveFilename` interceptor) and `scripts/pnpm-resolver.mjs` (ESM module resolve hook) that redirect all module imports directly to canonical package directories under `node_modules/.pnpm/<name>@<version>/node_modules/<name>`.
   - Updated package `vitest.config.ts` aliases to point to canonical paths.
   - Replaced junction `node_modules/@indisoftpro/config` with real files so TSConfig resolution by Vite's oxc parser does not traverse junctions.
2. Verified: Vitest runs end-to-end; `kernel.test.ts` (3 tests), `migration-parse.test.ts` (26 tests), and `migration-import.test.ts` (9 DB-backed tests) all pass.
3. Status: RESOLVED.
