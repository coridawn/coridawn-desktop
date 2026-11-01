# UI Lint Baseline (`docs/ui/BASELINE.md`)

Recorded in STEP 0.4 before UI overhaul slices.

# UI Lint Report (2026-11-01T14:51:05.081Z) — Total findings: 78

| Rule | Count | Sample Targets & Details |
|---|---:|---|
| `M1.no-border-dashed` | 5 | apps/app/src/components/patterns/empty-scene.tsx (Uses border-dashed (forbidden by U1/M1)); apps/app/src/components/patterns/tenant-blocked.tsx (Uses border-dashed (forbidden by U1/M1)); apps/app/src/modules/stock/items-screen.tsx (Uses border-dashed (forbidden by U1/M1)); apps/accounts/src/app/onboarding/steps/step-file-upload.tsx (Uses border-dashed (forbidden by U1/M1)); packages/ui/src/components/ui/chart.tsx (Uses border-dashed (forbidden by U1/M1)) |
| `M1.no-card-import` | 16 | apps/app/src/app/(shell)/dashboard/dashboard-view.tsx (Imports Card directly outside packages/ui); apps/app/src/app/(shell)/import/[jobId]/import-centre-view.tsx (Imports Card directly outside packages/ui); apps/app/src/app/(shell)/import/[jobId]/loading.tsx (Imports Card directly outside packages/ui); apps/app/src/app/(shell)/portfolio/page.tsx (Imports Card directly outside packages/ui); apps/app/src/app/(shell)/reports/reports-index.tsx (Imports Card directly outside packages/ui) |
| `M1.no-font-mono` | 30 | apps/app/src/app/(shell)/activity/page.tsx (Uses font-mono or ui-monospace outside Code component); apps/app/src/app/(shell)/gst/page.tsx (Uses font-mono or ui-monospace outside Code component); apps/app/src/app/(shell)/import/[jobId]/import-centre-view.tsx (Uses font-mono or ui-monospace outside Code component); apps/app/src/app/(shell)/settings/[[...section]]/page.tsx (Uses font-mono or ui-monospace outside Code component); apps/app/src/app/(shell)/vouchers/[id]/voucher-detail-client.tsx (Uses font-mono or ui-monospace outside Code component) |
| `M1.no-native-date-input` | 13 | apps/app/src/app/(shell)/activity/page.tsx (Uses native <input type="date">); apps/app/src/app/(shell)/dashboard/dashboard-view.tsx (Uses native <input type="date">); apps/app/src/app/(shell)/gst/e-invoices/page.tsx (Uses native <input type="date">); apps/app/src/app/(shell)/gst/page.tsx (Uses native <input type="date">); apps/app/src/components/vouchers/voucher-entry-form.tsx (Uses native <input type="date">) |
| `M1.no-raw-elements` | 1 | apps/app/src/components/vouchers/voucher-entry-form.tsx (Uses raw HTML <button\|input\|select\|textarea\|table\|dialog> element) |
| `M1.no-raw-hex` | 1 | packages/ui/src/components/ui/number-field.tsx (Contains raw hex colour literal in TSX file) |
| `M2.copy-banned-words` | 12 | /dashboard (1440x900) (Visible text contains raw code/token "this_month"); /dashboard (1440x900) (Visible text contains snake_case token "this_month"); /vouchers (1440x900) (Visible text contains banned word "voucher"); /reports (1440x900) (Visible text contains banned word "ledgers"); /automation (1440x900) (Visible text contains banned word "job") |
