# Indisoftpro known gaps

Approved skips only (AGENTS.md rule 3). A skip is allowed only if listed here with written approval.

## KG-001 — Kernel Tally dump-replay test requires `TALLY_DUMP_DIR`

- **Test file**: `packages/kernel/src/__tests__/migration-dump-replay.test.ts`
- **Skip mechanism**: `describe.skipIf(!dumpDir)("live Tally dump replay", ...)` — explicit conditional skip, not a hardcoded `it.skip`.
- **Reason**: The test replays a real Tally export dump (`D:\tally-dump\v3` on the engineering workstation) through staging + `runImport` as the `app` role. That directory is a large local artifact, not committed to the repo, and contains no real customer data (it is the engineer's own Tally company).
- **Approval**: Written approval recorded in `docs/ca-signoff.md` P5 entry gate §3 and `docs/STATE.md` session report 2026-10-29.
- **CI path**: A committed synthetic Tally dump fixture under `packages/kernel/src/__tests__/fixtures/` lets CI run the same code path with `TALLY_DUMP_DIR` pointing at it; pending fixture commit (P5 backlog).
- **Run result when enabled**: 38 passed / 1 skipped (skipped = the dump-replay describe block); live replay PASS evidenced in STATE.md 2026-10-29.
