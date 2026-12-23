# Coridawn Desktop (Tauri v2 Local-Cloud App)

Lightweight native Windows/macOS desktop shell (~15 MB installer) built with **Tauri v2** that runs Coridawn both cloud-synced and locally.

## Why Tauri v2?

- **No `Coridawn-Bridge.exe` required in desktop mode:** The Rust command bridge (`src-tauri/src/commands/tally.rs`) connects directly to the local TallyPrime XML server (`http://localhost:9000` by default).
- **Local SQLite offline queue:** Mutations captured while offline are persisted in a local queue table with deterministic idempotency keys (`commands/offline_queue.rs`) and flushed safely on reconnect.
- **Native ESC/POS thermal & barcode label printing:** Discovers USB/LAN thermal receipt printers and sends raw ESC/POS bytes without browser print dialogs (`commands/printers.rs`).

## Structure

- `package.json` — `@coridawn/desktop-tauri` scripts & TypeScript bridge package metadata
- `src/bridge.ts` — Typed TypeScript client wrapper detecting Tauri runtime (`__TAURI_INTERNALS__`) with safe web-mode fallbacks
- `src-tauri/Cargo.toml` — Rust crate manifest (Tauri v2 + `serde`, `tokio`, `reqwest`, optional `sqlite` feature)
- `src-tauri/tauri.conf.json` — Window, CSP, dev/build, and bundle configuration
- `src-tauri/capabilities/default.json` — Least-privilege Tauri v2 capability grants
- `src-tauri/src/commands/` — Modular Rust IPC commands:
  - `tally.rs` — `tally_ping`, `tally_send_xml`
  - `offline_queue.rs` — `offline_queue_enqueue`, `offline_queue_list_pending`, `offline_queue_mark_synced`
  - `printers.rs` — `printer_discover_escpos`, `printer_send_raw`

## Development & Build

Requires Rust toolchain (`rustup`), Cargo, and platform webview deps (WebView2 on Windows, WebKit on macOS).

```bash
pnpm --filter @coridawn/desktop-tauri typecheck
pnpm --filter @coridawn/desktop-tauri tauri:dev
pnpm --filter @coridawn/desktop-tauri tauri:build
```

## Security Notes

- `tally_send_xml` enforces loopback-only targets (`127.0.0.1` / `localhost` / `::1`) by default so the bridge cannot be abused as an SSRF proxy.
- SQLite offline queue uses parameterized queries and idempotency keys; accounting posts still route through `@coridawn/kernel` on sync.
