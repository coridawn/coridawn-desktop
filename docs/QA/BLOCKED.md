# BLOCKED — things this checkout cannot do, and exactly what would unblock them

Written 31 Oct 2026 (QA hardening, START step 4). Per truth rule T4: if it cannot be done, it
is recorded here with the precise missing input — never faked, never silently mocked, never
described as working.

## Needs a credential or an external account

| id | Blocked item | Exact thing needed | Current safe behaviour | Unblocks |
|----|--------------|--------------------|------------------------|----------|
| BLK-001 | Live e-invoice / e-way bill against the IRP | NIC sandbox credentials: `NIC_CLIENT_ID`, `NIC_CLIENT_SECRET`, `NIC_SANDBOX_BASE_URL` (names only; never commit values) plus the current sandbox contract | Mock provider only; every IRN/QR carries a visible MOCK badge; nothing is filed anywhere. The real HTTP client is written behind the provider interface and tested against recorded fixtures and a local stub | 3.8 |
| BLK-002 | Real email delivery for reminders | `RESEND_API_KEY` and a verified `REMINDER_FROM_EMAIL` | Rules run, sending reports "not configured"; delivery is tested against a local SMTP stub. Nothing is ever sent without owner approval | 3.10 |
| BLK-003 | QStash scheduled execution | `QSTASH_TOKEN`, `QSTASH_URL`, `QSTASH_CURRENT_SIGNING_KEY` | The local `jobs-runner.mjs` is the supported driver; the signature path is tested with a test key | 3.10 |
| BLK-004 | Hosted AI model calls | `GEMINI_API_KEY` + owner consent in a real company | Deterministic rule provider answers; hosted path is consent-gated and off | 3.9 |
| BLK-005 | Google OAuth sign-in in Playwright | Nothing — deliberately not pursued | A test-only Better Auth session harness (PHASE 1) drives signed-in routes instead. Real Google logins are not automated | 1 |
| BLK-006 | Cashfree plans / billing | `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, plan catalogue | Not built (V2 P24). No "Soon" rows: the seam stays internal only | 5 |

## Needs a human decision or statutory source

| id | Blocked item | Exact thing needed | Current safe behaviour | Unblocks |
|----|--------------|--------------------|------------------------|----------|
| BLK-010 | Any GST rate, threshold, due date, e-invoice AATO limit, e-way bill validity, HSN digit rule | A fetched, citable official source per figure (CBIC / NIC / INKAS), recorded in `docs/ca-signoff.md` with the URL and the date checked | Rates are owner-entered presets only, each shown with "check with your accountant"; no default is auto-applied; nothing is filed or sent without approval. Anything not fetched stays UNRESOLVED | 3.8 |
| BLK-011 | Any claim of CA/CMA review | A named reviewer, a date and a recorded scope in `docs/ca-signoff.md` | Highest status anywhere in the repo is AI-VERIFIED. The phrase "CA-approved" does not exist in this repo and will not be written | 8 |
| BLK-012 | Proprietary desktop formats (Tally native data folder, Vyapar/Busy files) | A documented, licensed format spec — otherwise unsupported by design (UR-001) | Rejected with clear guidance; XML/CSV/Excel import only | 7 |

## Needs hardware or a path that is not here

| id | Blocked item | Exact thing needed | Current safe behaviour | Unblocks |
|----|--------------|--------------------|------------------------|----------|
| BLK-020 | Live TallyPrime bridge end-to-end | A running TallyPrime on this machine with XML/HTTP enabled on :9000 | The pairing API contract is tested with a simulated bridge client over HTTP; the live-Tally path stays unverified | 3.2 |
| BLK-021 | ~~Real Tally dump for `migration-dump-replay.test.ts`~~ | **RESOLVED at triage**: `D:\tally-dump\v3` exists on this machine (000-account_group.xml … ). The conditional `describe.skipIf` is therefore removable, which is BUG-002 | Synthetic fixtures remain the primary suite; the real dump replay runs too | 7 |

## Blocked by a destructive-command rule

| id | Blocked item | Exact thing needed | Current safe behaviour | Unblocks |
|----|--------------|--------------------|------------------------|----------|
| BLK-030 | Backup/restore drill on a scratch database | Permission to create and drop a database **other than** `hisab_qa` (the scratch restore target). The rule forbids destructive commands outside the QA project | The drill is designed and scripted; it runs only against a scratch DB inside the `hisab_qa` compose project, which `qa:reset` owns, so no outside database is touched | 4.2 |
| BLK-031 | PHASE 0 reset-twice gate | Explicit authorization to run `QA_ALLOW_DATABASE_RESET=1` and drop/recreate only this checkout's `hisab_qa` database | `qa:reset` refuses without authorization; migrations and seeds were applied without dropping data. No reset has been run | 0 |
