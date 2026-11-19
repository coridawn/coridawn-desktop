# Voucher Entry Form — Reconnaissance Report

## 1. Existing Assets to Reuse

- **Core State & Actions**: `apps/app/src/modules/transactions/entry-flow-form.tsx` holds `parties`, `cashAccounts`, `valueLedgers`, `items`, `journal`, `settleMode`, `openBills`, `allocated`, `submission` memo, debounced `previewFlowAction`, `onPartyCreated`, and `CreatePartyDialog`. Server actions in `apps/app/src/app/(shell)/vouchers/flow-actions.ts` (`previewFlowAction`, `postFlowAction`, `saveFlowDraftAction`, `createPartyAction`, `getOpenBillsAction`) call `@indisoftpro/services/transactions` (`TransactionService`) and `@indisoftpro/kernel`.
- **UI Primitives (`@indisoftpro/ui`)**: `Accordion`, `AmountInWords`, `Autocomplete`, `Combobox`, `Command`, `DataGrid` (`reui/data-grid`), `DateField`, `Dialog`, `DropdownMenu`, `FileUpload`, `Input`, `Kbd`, `Money`, `NumberField`, `Popover`, `Select`, `Sheet`, `Skeleton`, `Switch`, `Table`, `Tabs`, `Textarea`, `Timeline`, `Toast`, `Tooltip`, `Badge` (`reui/badge`), and `Stroke.*`/`Fill.*` icons.
- **Visual Reference & Patterns**: `apps/app/src/app/(shell)/items/item-editor/*` establishes spacing, card/frame tokens, and AI-autofill UX.
- **AI Router**: `@indisoftpro/ai` (`AiProviderRouter`) and `packages/services/src/stock/hsn-suggestions.ts` provide server-side NVIDIA/OpenAI-compatible & Gemini routing with `AbortController` timeouts and strict candidate validation.
- **Billing & Automation**: `packages/services/src/billing/provider.ts` (`CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV`, HMAC-SHA256 webhook verification) and `packages/services/src/automation/` (`scheduled_job`, `job_run`, `reminder_rule`, `message_draft`, `/api/jobs/run` with `JOB_RUNNER_SECRET` / `QSTASH_CURRENT_SIGNING_KEY` and Resend email sink).

## 2. Additions Planned (Phases A–G)

- **Phase A (Sheet, Accordions, Header & Party)**: Colocated `apps/app/src/modules/transactions/components/entry-flow/` (`entry-topbar.tsx`, `entry-sheet.tsx`, `settings-rail.tsx`, `section-accordion.tsx`, `sections/header-section.tsx`, `sections/party-section.tsx`), race-safe `previewFlowAction` request counter, company profile completion dialog (`settings/actions.ts`), voucher number uniqueness check, and GSTIN Mod-36 checksum + state derivation in `CreatePartyDialog`.
- **Phase B (Spreadsheet Items Grid)**: `sections/items-section.tsx` with Excel keyboard navigation, TSV paste parser, `@dnd-kit` drag-to-reorder, bulk row actions, column chooser, stock badge, inline item creation, and unverified tax rate guard.
- **Phase C (Tax, Totals, Settlement, Notes, Attachments, Autosave)**: `sections/tax-totals-section.tsx`, `sections/payment-section.tsx`, `sections/notes-attachments-section.tsx`, `sections/accounting-impact-section.tsx`, magic-byte validated attachment upload, 20s dirty autosave draft, and idempotent post.
- **Phase D (Templates & Presets)**: Drizzle migration + RLS policies for `voucher_layout_templates` (4 built-in styles + custom) and `voucher_entry_presets` (`Ctrl+T` picker, Replace/Merge confirmation).
- **Phase E (AI Assistance)**: `vouchers/ai-actions.ts` (server-side NVIDIA `AiProviderRouter`, 8s timeout, rate-limit, zod validation) for Describe-to-lines, Ghost row suggestions (`Tab`/`Esc`), Rule+AI anomaly banner, and `ai_suggestion_feedback` table.
- **Phase F (Online Payments & Reminders)**: Cashfree payment link creation (`voucher_payment_links`) + `/api/vouchers/webhook/cashfree` auto-receipt handler; `sections/reminders-section.tsx` (`reminder_schedules`, `reminder_jobs`, test send).
- **Phase G (Print, PDF, Send, Timeline, Shortcuts & QA)**: `@media print` A4 stylesheet, PDF endpoint, Send dialog, Activity timeline, `?` shortcut sheet + `Ctrl+K` palette, Vitest unit/integration tests, Playwright E2E suite, and `docs/voucher-entry/QA.md`.

## 3. Blockers & External Provider Capabilities

- **No architectural blockers**. Where external credentials (`CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `RESEND_API_KEY`, `WHATSAPP_ACCESS_TOKEN`, `NVIDIA_API_KEY`) are unset in local dev, features use typed interfaces and render an honest disabled/setup state without fake "sent" toasts.
