# Indisoftpro Backup and Restore Drill (Phase 4.2)

Date: 2026-11-02T14:37:34.807Z
Target Container: hisab_qa_aaa3275cdcbf_postgres
Source Database: hisab_qa
Target Scratch Database: hisab_qa_restore_test

## Timings

- pg_dump duration: 1144 ms (1.14 s)
- pg_restore duration: 4929 ms (4.93 s)

## Verification & Integrity

- Source public tables count: 71
- Restored public tables count: 71
- Tables count match: PASS
- Source RLS-enabled relations: 60
- Restored RLS-enabled relations: 60
- RLS count match: PASS

## Verdict

PASS - Full database backup and restore verified against real PostgreSQL 17 container.
