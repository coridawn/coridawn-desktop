# IndiSoftPro v7 Blocked / Credential-Gated Items

Items requiring owner-supplied secrets, live desktop software, or statutory CA review. None block local code/build/mock/unit/E2E verification.

| Item | Env Var Names / External Dependency | Current Status | Notes |
|---|---|---|---|
| **Platform Cashfree Subscriptions (Live / Sandbox API)** | `BILLING_PROVIDER`, `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_WEBHOOK_SECRET`, `CASHFREE_ENV` (or `CASHFREE_PLATFORM_APP_ID` / `CASHFREE_PLATFORM_SECRET_KEY`) | `GATED` | Not configured in `.env` / `apps/app/.env`. Implemented full webhook verification, idempotency, state machine, ₹20 trial flow, and UI clearly labelled `"Sandbox / Demo Mode"` when credentials are absent. |
| **Platform Seller Tax Invoice Details** | `PLATFORM_SELLER_NAME`, `PLATFORM_SELLER_GSTIN`, `PLATFORM_SELLER_ADDRESS`, `PLATFORM_SELLER_STATE_CODE` | `GATED` | Missing seller GSTIN shows `"Invoice pending"` instead of fabricating a GSTIN. |
| **Customer Email Delivery (Resend)** | `RESEND_API_KEY`, `REMINDER_FROM_EMAIL` | `GATED` | Both keys are empty in `.env`. Settings → Messaging truthfully displays `"Not connected"` rather than claiming active delivery. |
| **Live TallyPrime Desktop Sync** | Local TallyPrime (`127.0.0.1:9000`) | `NEEDS-HUMAN-VERIFY` | May be blocked by an open modal on the owner's desktop. Will run at most 1 non-blocking probe if reachable, test thoroughly against a real-behavior Tally mock server, and provide `docs/v7/TALLY-MANUAL-TEST.md`. |
| **Statutory CA / Legal Sign-off** | CA Review of GST Rule 46 / SAC / Thresholds | `NEEDS-HUMAN-VERIFY` | Documented in `docs/v7/CA-REVIEW.md`. |
