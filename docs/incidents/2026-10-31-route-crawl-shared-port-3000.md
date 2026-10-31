# Route crawl tested another checkout's dev server — fixed

- Date: 2026-10-31 (Phase 3 checkpoint gate).
- Symptom: `e2e:crawl` failed on `/reports/trial-balance` with the console error
  `forwardRef render functions accept exactly two parameters: props and ref.`
- Cause: `apps/app/playwright.config.ts` attached to :3000 because `reuseExistingServer` is on outside CI, and
  both :3000 and :3001 were held by a `next dev` from the sibling worktree `D:\indisoftpro-ui-overhaul`
  (PID 19192, started 12:18). The crawl was testing their dev build, and that warning string exists only in
  Next's `*.runtime.dev.js` React — it cannot appear in a production start. `e2e:smoke` passing in the same
  run was equally meaningless for this checkout.
- Fix: Playwright now owns ports 3200/3231 (`E2E_APP_PORT`, `E2E_ACCOUNTS_PORT`) and the specs read
  `E2E_APP_URL` / `E2E_ACCOUNTS_URL`, so a foreign server can never be mistaken for the build under test.
  The crawl also records which route produced each error, which is how this was found.
- Evidence after the fix, against this checkout's production build: `e2e:crawl` PASS and `e2e:smoke` 5/5.
- Left for the UI agent (filed in `docs/ui-requests.md`): `DataGrid` wraps itself in `forwardRef` but its
  render function takes no `ref`, so `DataGridRef` never reaches callers.
