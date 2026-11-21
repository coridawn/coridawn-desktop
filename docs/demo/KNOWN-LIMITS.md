# Known Limits & Sandbox Boundaries

1. **Production Build & Persona Switcher**: The `Switch persona` popover is strictly disabled (`403`) whenever `NODE_ENV === "production"` or `NEXT_PUBLIC_ENABLE_DEMO_SWITCHER !== "true"` or `company.is_demo === false`. Only the dismissible **Demo** badge renders in production mode for `is_demo = true` companies.
2. **External Gateways Mocked**: Resend email, Meta WhatsApp, DLT SMS, GSTIN lookup, NIC e-Invoice IRN, and e-Way Bill generation run in forced mock / local sink mode for demo companies.
3. **Mid-Month Allocation Cutoff**: When `--as-of=2026-11-21` is mid-month, November's month-end allocation run (`effectiveDate = 2026-11-30`) sits after `2026-11-21`; completed-month post-allocation reports (`2026-04-01..2026-10-31`) show `₹0.00` on sender pools (`CC-ADM-HR`, `CC-ADM-IT`).
4. **`actOnPoApproval` Return Action**: `purchase_order` schema/DB check constraints use `draft`, `pending_approval`, `approved`, `partially_received`, `fully_received`, `closed`, `cancelled`; rejected POs are recorded via `action: "cancel"` in `cpc-layer.ts`.
5. **Re-runnability**: `pnpm demo:rebuild` cleanly deletes `is_demo = true` demo companies and `@aranya.demo.example` / `@sharma-tiffin.demo.example` orphan users before re-seeding deterministically.
