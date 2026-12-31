# Open Questions Requiring Owner Decision (`OPEN_QUESTIONS.md`)

**Summary:** Only **9 material decisions** affect scope, legal posture, billing, or statutory UX. Each includes a **Recommended Default** so engineering can proceed immediately from Phase `B0` unless overridden.

---

## Summary Table

| #       | Question                                                                                   | Blocks Phase | Recommended Default                                                                                                   |
| ------- | ------------------------------------------------------------------------------------------ | ------------ | --------------------------------------------------------------------------------------------------------------------- |
| `OQ-01` | Release order for sync direction (R1 read-only vs day-1 two-way)                           | `B1` / `B6`  | **R1 = Tally -> Coridawn; R2 (`B6`) = Coridawn -> Tally behind `BRIDGE_WRITEBACK_ENABLED=false`**                     |
| `OQ-02` | Windows Authenticode code-signing budget & unsigned beta policy                            | `B1` / `H`   | **Azure Trusted Signing (~\$9.99/mo) for external beta/GA; unsigned allowed only on owner test PCs (`B0–B5`)**        |
| `OQ-03` | Live Tally.ERP 9 support via Windows agent                                                 | `B0`         | **Out of scope for live agent; Tally.ERP 9 uses manual XML file upload only**                                         |
| `OQ-04` | Legal/ToS review: Tally EULA, trademark disclaimer, Privacy Policy & GCP Vertex ZDR        | `H` (Pre-GA) | **Add nominative trademark disclaimer + Privacy Policy update; block external LLM priors until Vertex ZDR confirmed** |
| `OQ-05` | Default approval mode & `auto_valid` batch value cap                                       | `B2` / `B3`  | **`manual` default on all new companies; opt-in `auto_valid` capped at ₹10,00,000/batch**                             |
| `OQ-06` | Remove silent opening-balance auto-plug (`autoBalanceOpening: true`)                       | `B2` / `B5`  | **Remove silent auto-plug; block lock until user clicks explicit "Park difference in Suspense A/c" (`UR-006`)**       |
| `OQ-07` | Plan entitlements for Bridge v2 (Free vs Pro)                                              | `B3` / `B4`  | **Initial onboarding import = Free; Scheduled incremental sync = Pro+; Write-back = Pro/Enterprise**                  |
| `OQ-08` | Unify `ai_config.hosted_enabled` owner consent check on `/api/assistant/chat`              | `C1`         | **Enforce `ai_config` consent uniformly across Chat, Capture, and Quick-Fix Tier 3**                                  |
| `OQ-09` | Dedicated `ISP_` test clone of `Nav Bharat Trading Corporation (900005)` for R2 write-back | `B6`         | **Owner clones `900005` as `ISP_NavBharat_Test` inside TallyPrime before Phase `B6`**                                 |

---

## Decision Cards

### `OQ-01` Sync Direction Split (R1 vs R2)

- **Context:** TallyPrime has no staging area or atomic batch rollback for inbound writes; malformed XML can trigger blocking UI dialogs (`apps/tally-bridge/internal/tally/client.go:431`).
- **Recommended Default:** Ship **R1 (Tally -> Coridawn)** first (`B0–B5`), then **R2 (Coridawn -> Tally)** in `B6` behind `BRIDGE_WRITEBACK_ENABLED=false` and explicit per-company opt-in.

### `OQ-02` Windows Code-Signing Budget

- **Context:** Unsigned Windows binaries trigger Microsoft Defender SmartScreen warnings that block non-technical accountants.
- **Recommended Default:** Provision **Azure Trusted Signing** (~\$9.99/mo + org vetting started in `B1`) for public beta/GA; run unsigned builds strictly on owner test machines during `B0–B5`.

### `OQ-03` Tally.ERP 9 Live Agent Scope

- **Context:** Tally.ERP 9 uses `EXPORTDATA`/`REQUESTDESC` envelopes rejected by TallyPrime (`docs/import-tally.md:141`) and has divergent TDL collections.
- **Recommended Default:** Live agent targets **TallyPrime 3.x–6.x (Silver/Gold/Server)** only; Tally.ERP 9 users export XML manually and upload via the unified Import Hub (`B5`).

### `OQ-04` Legal, ToS & Vertex AI Data Governance

- **Context:** `docs/deploy/READY_REPORT.md:40` already flags legal/privacy placeholders. Adding a Windows agent + Copilot behavioural memory requires clear disclosures and zero-retention guarantees.
- **Recommended Default:** (1) Owner confirms Tally Solutions EULA posture for user-initiated port 9000 XML sync; (2) add nominative trademark disclaimer; (3) update Privacy Policy for local agent diagnostics and in-tenant Copilot memory; (4) verify GCP Vertex AI zero-data-retention (ZDR) before external beta.

### `OQ-05` Batch Approval Default & Value Cap

- **Context:** Newly connected users may misconfigure groups or mappings on early syncs.
- **Recommended Default:** Start every binding in `manual` approval mode. Allow Owner/Admin to opt into `auto_valid` with a configurable batch value cap defaulting to `₹10,00,000.00` (and never auto-approving `conflict`, `cancel`, or `delete_detected`).

### `OQ-06` Silent Opening-Balance Auto-Plug (`commit.ts` vs `UR-006`)

- **Context:** `apps/app/src/app/api/import/[jobId]/run/route.ts:110` and `packages/services/src/accounts/onboarding.ts:645` currently pass `autoBalanceOpening: true`, whereas `docs/PARITY.md:31` and `docs/ca-signoff.md:91` (`UR-006`) mandate never silently plugging opening differences.
- **Recommended Default:** Remove `autoBalanceOpening: true` in `B2`; show `"Opening balances difference: ₹X"` with an explicit `"Park difference in Opening Balance Suspense A/c"` button.

### `OQ-07` Plan Entitlements (Bridge v2)

- **Context:** Vercel Hobby -> Pro migration and customer acquisition rely on free onboarding vs paid automation.
- **Recommended Default:** Keep one-time initial Tally import (Bridge or XML) **Free** on all plans; gate **scheduled background incremental sync** (`B4`) and **two-way write-back** (`B6`) behind Pro+ entitlements (`packages/db/src/schema/plan.ts`).

### `OQ-08` Unify `ai_config` Consent Gate on `/api/assistant/chat`

- **Context:** Capture (`document-pipeline.ts:519-524`) and label extraction (`label-extract.ts:174`) enforce `ai_config.hosted_enabled` + `consent_at`, whereas `POST /api/assistant/chat` currently skips `aiConfigStore.reserveHostedCall`.
- **Recommended Default:** Unify `ai_config.hosted_enabled` enforcement across Chat, Capture, and Quick-Fix Tier 3 in Phase `C1` (with clean in-panel 1-click Owner consent prompt if disabled).

### `OQ-09` Cloned `ISP_` Test Company for Phase `B6`

- **Context:** Live test companies `NBT Group (100000)`, `Nav Bharat Trading Corporation - PG (900004)`, and `Nav Bharat Trading Corporation (900005)` do not start with `ISP_`, so `assertTallyOutboundRequestSafe` (`packages/services/src/tally/tally-safety.ts:47`) rightly blocks outbound writes to them.
- **Recommended Default:** Owner creates a cloned copy named `ISP_NavBharat_Test` inside TallyPrime before Phase `B6` certification so R1 test data stays pristine and safety guards stay intact.
