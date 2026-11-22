# Indisoftpro Report Studio — Shopify-Grade SQL Editor

## Architecture

1. **First-Party Editor (`packages/ui/src/components/ui/code-editor.tsx`)**
   - Aligned `<pre>` syntax highlight layer + transparent `<textarea>` with identical font metrics, active line highlighting, wavy/dotted squiggle decorations (`.sql-deco-error`, `.sql-deco-warning`, `.sql-deco-info`), inline ghost text, IME composition safety, and mirror `getCaretRect()` for caret-anchored popovers.
   - Theme tokens `--th-*` defined in `packages/ui/src/styles/globals.css` for both light and dark modes.

2. **Client-Safe Pure SQL Engine (`packages/services/src/reports/sql-engine.ts`)**
   - `sql-tokenizer.ts`: Zero-dependency PostgreSQL lexer (`toCodeHighlightSegments`).
   - `sql-tier1-lint.ts`: Immediate client diagnostics (`runTier1Lint`) with Levenshtein `<= 2` typo suggestions and quick-fix spans.
   - `sql-context-engine.ts`: Clause-aware autocomplete (`getSqlCompletions`) and ghost text suggestions.
   - `sql-history.ts`: 200-step undo/redo history with 500 ms typing coalescing and discrete snapshots for completions, quick-fixes, formatting, and AI edits.
   - `sql-status-reducer.ts`: Non-flicker validation state machine (`idle | editing | checking | valid | warning | error | blocked`).
   - `sql-chart-suggest.ts`: Output shape heuristic (`suggestVisualization`) + `sql-formatter` PostgreSQL formatter (`formatReportSql`).
   - `sql-utf8.ts`: CRLF normalization + UTF-8 byte & PostgreSQL Unicode codepoint offset mapping to UTF-16 indices.

3. **Guarded Server Pipeline (`packages/services/src/reports/studio.ts`, `sql-refiner.ts`, `apps/app/src/app/api/reports/studio/run/route.ts`)**
   - `validateReportSql`: Plan entitlement check (`sql_report_studio`), 60/min rate limit, unified `analyzeReportSql` security checks, `SET TRANSACTION READ ONLY` + `EXPLAIN (FORMAT JSON)` under the non-superuser `app` role (never executing the query), cost classification (`Light`, `Moderate`, `Heavy`, `COST_TOO_HIGH`), and friendly PG error translation.
   - `getReportingSchema`: Returns allowed `reporting.rpt_*` views (hiding `rpt_cost_centres`/`rpt_budgets` when CPC/Budgets are disabled), cached for 60s with zero row data.
   - `executePreviewSqlReport` & `executeGuardedSqlReport` + `cancelGuardedSqlQuery`: Abortable `POST /api/reports/studio/run` and `DELETE /api/reports/studio/run?requestId=...` calling `pg_cancel_backend`.
   - `refineReportSql`: Indi AI SQL assistant (`refine`, `write`, `explain`, `fix`) with entitlement & role checks, 15/5m rate limit, monthly token budget, zero row data in prompts, and up to 2 `analyzeReportSql` security retries before surfacing a diff.

4. **Studio Workbench UI (`apps/app/src/components/report-studio/`)**
   - `sql-editor-card.tsx`: Status/Toolbar bar, clickable quick-fix (`Line N: Try DESC?`), `+N more` diagnostics popover, `Fix with Indi`, Shortcuts dialog, Help `?` popover, Undo/Redo, Format, Run/Cancel, Collapse chevron, and caret-anchored Autocomplete popover (`max 8` items).
   - `indi-refiner-bar.tsx`: Bottom `Refine query` row (`Ctrl/⌘+I`), suggestion chips, 5-item session history, inline green/red diff preview (`Accept` / `Reject` / `Retry`), and closable explanation panel.
   - `sql-results-panel.tsx`: Auto-preview (`<=200` rows, `<=3s`, 60s cache, Light/Moderate only), 6 visualizations (`Table`, `Line`, `Bar`, `Stacked bar`, `Donut`, `KPI`), Indian currency (`Money`), `DateText`, `RecordDataGrid`, and formula-safe CSV/JSON exports.
   - `schema-explorer-panel.tsx` & `unsaved-draft-bar.tsx`: Searchable `reporting.*` schema & starter examples, floating `Unsaved changes — Discard | Save` bar, `Add to Home` toggle, `?report=<id>` loading, `localStorage` draft restore, and `beforeunload` guard.

## Verification

- Unit & Integration Tests: `pnpm --filter @indisoftpro/services exec vitest run src/reports/__tests__/sql-editor-engine.test.ts src/reports/__tests__/sql-studio-server.test.ts src/reports/__tests__/report-studio.test.ts`
- Lint & Typecheck: `pnpm turbo run lint typecheck --filter=@indisoftpro/ui --filter=@indisoftpro/services --filter=@indisoftpro/app`
- Production Build & E2E: `apps/app/e2e/rs-sql-editor.spec.ts` against `.next-qa` production build.
