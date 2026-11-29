# Universal Capture — Commit Log

- `23b4b596` | W0.5 | Initialize capture worktree digest, RECON, AGENT_STATE, LOG, MORNING_REPORT | docs-only
- `62495f62` | W1 | Fetch official NIC/OFF sources (9 sha256) + CAS-021..030 + R1..R16 rulings | governance-only
- `045c43fa` | W1 | CaptureEvent contracts, CountryTaxProvider, GST QR decoder/verifier, 40-row POS states, schema v1.03/v1.04 | contracts 16/16, tax 29/29, services schema 1/1
- `12773a82` | W1 | CaptureProvider, useHardwareScanner, ScannerIndicator, burst tests, BLOCKED.md updates | burst-detector 6/6, apps/app typecheck+lint 0 err (0 new warn), kernel 67/67, ai 106/106, services 784/784
- `ae761bd5` | W1 | Wave 1 report & state docs | docs-only
- `8b6af13f` | W2 | Migration 202611291800_capture_companion-sessions.sql + Drizzle schema | rls-meta 4/4, db typecheck 0
- `87ad6479` | W2 | Capture blobs/sessions security services + /s camera headers | services typecheck 0, capture-companion 7/7
- `81aeb112` | W2 | Companion API routes, isolated /s UI, offline queue, CompanionModal, DEV-TUNNEL.md | next-headers+burst 8/8, no-raw-ui+q1 5/5, app tc+lint 0 err (0 new warn)
- `71d1ced8` | W2 | Wave 2 report & state docs | docs-only
- `02823f37` | W3 | Migration 202611291900_capture_item-provenance.sql + Drizzle schema | rls-meta 4/4, db typecheck 0
- `a60abcbe` | W3 | Barcode GS1/local/OFF resolver, consent-gated label extractor, R15 stock-count draft/confirm | services tc 0, capture-barcode-stock 7/7
- `c54fcd29` | W3 | Wave 3 report & state docs | docs-only
- `69b9a314` | W4 | Migration 202611292000_capture_documents-and-dup-guard.sql + Drizzle schema | db:migrate:lanes (72 known), rls-meta 4/4, db tc 0
- `3cb895af` | W4 | Document waterfall pipeline, decimal reconcile, kernel confirm, R11 immutability & 30d purge | capture suite 25/25, services tc 0
- `37a78fb2` | W4 | Capture inbox/review UI, blob & share-target routes, voucher provenance link, PWA manifest/SW | no-raw-ui+q1 5/5, app tc 0, app lint 0 err (0 new warn)
- `577a25f1` | W4 | Proxy bypass + headers for /s companion & capture-e2e.spec.ts | Next builds (app+accounts) 0, qa:bundle-check PASS, Chromium E2E 3/3 (capture-e2e + route-crawl)
- `d3825827` | W4 | Fix preserve-caught-error & no-useless-escape in document-pipeline.ts | full-repo typecheck 15/15, lint 14/14 (0 err), contracts 16/16, tax 29/29, db rls 4/4, kernel 67/67, ai 106/106, services 804/804
