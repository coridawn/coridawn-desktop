# Cashfree Subscriptions Integration Notes

## 1. Overview

Indisoftpro uses Cashfree Payments for SaaS subscriptions and recurring payments (UPI autopay, eMandate, Credit/Debit cards) in compliance with RBI recurring mandate guidelines.

## 2. API Reference & Base URLs

- **Sandbox**: `https://sandbox.cashfree.com/pg`
- **Production**: `https://api.cashfree.com/pg`
- **API Version**: `2023-08-01`
- **Headers**:
  - `x-client-id`: CASHFREE_APP_ID
  - `x-client-secret`: CASHFREE_SECRET_KEY
  - `x-api-version`: `2023-08-01`
  - `Content-Type`: `application/json`

## 3. Subscription Lifecycle & Flow

1. **Plan Creation** (`POST /plans`):
   - Sets plan ID, name, recurring type (PERIODIC), interval type (MONTH/YEAR), intervals, amount (numeric 18,2).
2. **Subscription Authorization** (`POST /subscriptions`):
   - Generates an authorization order (`subscription_session_id`).
   - Tenant completes authentication via Cashfree Drop-in Checkout (UPI autopay mandate / card e-mandate).
3. **Return & Verification**:
   - Cashfree redirects to configured return URL with `subscription_id`.
   - Client UI displays confirming state and polls `/api/billing/subscription/status`.
   - Server validates state directly with Cashfree or via verified webhook.
   - Client-sent status is NEVER trusted.

## 4. Webhook Security & Verification

- **Endpoint**: `POST /api/billing/webhook/cashfree`
- **Headers**:
  - `x-webhook-timestamp`: Epoch timestamp in seconds or ISO string.
  - `x-webhook-signature`: HMAC-SHA256 signature.
- **Verification Algorithm**:
  ```ts
  const signatureData = timestamp + rawBody;
  const expectedSignature = crypto
    .createHmac("sha256", process.env.CASHFREE_SECRET_KEY!)
    .update(signatureData)
    .digest("base64");
  const isValid = crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature),
  );
  ```
- **Security Safeguards**:
  - Replay protection: Reject webhooks where `|currentTime - timestamp| > 300s` (5 minutes).
  - Idempotency: All webhook event IDs are saved in `billing_event` with a UNIQUE constraint.
  - Zero PII in logs; secrets never exposed to client bundles.

## 5. Webhook Events Handled

- `SUBSCRIPTION_NEW`: New subscription registered.
- `SUBSCRIPTION_ACTIVATED`: Authorization successful, mandate approved.
- `PAYMENT_SUCCESS`: Recurring billing charge successful.
- `PAYMENT_FAILED`: Recurring billing charge failed (moves to `past_due` grace period).
- `SUBSCRIPTION_CANCELLED`: Tenant cancelled; active until `current_period_end`.
