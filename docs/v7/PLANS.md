# IndiSoftPro — Plan Matrix, ₹20 Mandate Trial & Cashfree Webhook Architecture

## 1. Plan Matrix & Entitlements (INR, ex-GST 18% SAC 998313)

| Plan             | Monthly   | Yearly     | Default Status on Onboarding               |
| ---------------- | --------- | ---------- | ------------------------------------------ |
| **Starter**      | ₹999.00   | ₹9,990.00  | Available via upgrade                      |
| **Growth**       | ₹1,999.00 | ₹19,999.00 | Available via upgrade                      |
| **Business Pro** | ₹3,999.00 | ₹38,388.00 | **14-day full-feature Trial (`trialing`)** |
| **Enterprise**   | Custom    | Custom     | Available via upgrade                      |

Every subscription platform invoice computes GST under **SAC 998313** (intra-state Maharashtra `27` -> CGST 9% + SGST 9%; inter-state -> IGST 18%) using exact `decimal.js` arithmetic (`generatePlatformSubscriptionGstInvoice`).

## 2. 14-Day Trial & ₹20 Verification Charge Lifecycle

1. **Zero-friction start**: Every newly onboarded company starts in `trialing` for **14 days** (`trialDaysLeft = 14`). No credit card or mandate is required until the user chooses to subscribe.
2. **Mandate authorization**: When activating a Cashfree subscription (`CashfreeBillingProvider.createSubscription`), Cashfree initiates an authorization hold (`authorization_amount`) for mandate verification.
3. **Grace & Dunning State Machine** (`evaluateDunningState` & `transitionDunningState`):
   - `trialing` (within 14d) -> Full read/write access (`isReadOnly: false`, `isLocked: false`).
   - Trial elapsed or `PAYMENT_FAILED` -> `past_due` with **7-day read-only grace period** (`isReadOnly: true`, `isLocked: false`).
   - Grace expired (`GRACE_EXPIRED`) -> `expired` (`isLocked: true`, requires payment recovery to unlock writes).

## 3. Cashfree Webhook Verification (`POST /api/billing/webhook/cashfree`)

1. Signature & replay guard: Calls `provider.verifyWebhookSignature(timestamp, rawBody, signature)` using `HMAC-SHA256(secretKey, timestamp + rawBody)` base64 digest with `crypto.timingSafeEqual` and a **300-second replay window**.
2. Idempotency: Deduplicates events by `provider_event_id` against `billing_event` before mutating state.
3. State updates:
   - `SUBSCRIPTION_ACTIVATED` / `PAYMENT_SUCCESS` -> Marks `subscription.status = 'active'` and records an INR tax invoice row in `billing_invoice` (`company_id, invoice_number, amount, tax_amount, status, paid_at, period_start, period_end`).
   - `PAYMENT_FAILED` -> Transitions subscription to `past_due`.
   - `SUBSCRIPTION_CANCELLED` -> Sets `status = 'canceled'` and `cancel_at_period_end = true`.
4. **Credentialling Status**: Live Cashfree HTTP calls (`BILLING_PROVIDER=cashfree` with `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`) remain **`GATED`** until production/sandbox credentials are provisioned by the owner. In dev/test without credentials, the provider transparently runs in mock mode and UI integration cards display **`Not connected`**.
