# Deferred Items — Bill-Wise & Sales Order Cycle

- **Automated WhatsApp / Email Cron Dispatch**: `sendBillReminderDraft` creates audited reminder drafts (`notification_event` + `bill_audit_log`). Scheduled QStash cron dispatch for overdue dunning batches is deferred until workspace-level DLT/Resend sender configuration is enabled.
- **Multi-Currency Bill Revaluation**: `bill_references.currency_code` defaults to `INR`; realised/unrealised forex gain/loss journal entries on foreign-currency bill settlement are deferred to the multi-currency phase.
- **Batch / Serial Allocation on Delivery Note**: `delivery_note_line` tracks `godown_id` and `quantity`; per-batch/serial picking from `stock_reservation` is deferred to the warehouse batch-picking enhancement.
