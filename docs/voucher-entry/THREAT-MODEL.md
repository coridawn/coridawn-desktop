# Voucher Entry Studio — Security Threat Model (STRIDE)

This document formalizes the threat model for Voucher Entry Studio v4 across 10 critical workflows, targeting **OWASP ASVS Level 2** (Level 3 for cryptographic keys, payments, and webhook ingestion).

---

## 1. System Architecture & Boundaries

```
[ Customer / Browser ]
        │  HTTPS (TLS 1.3)
        ▼
[ Cloudflare / Edge Reverse Proxy ] (Strict CSP, HSTS, Rate Limiting)
        │
        ▼
[ Next.js Application Server ] (Session + RLS App Role without BYPASSRLS)
   ├── Auth Engine (Better Auth + Tenant Resolution)
   ├── Voucher Studio Kernel (Zod Validation + Decimal.js)
   └── Envelope Encryption Layer (AES-256-GCM)
        │
  ┌─────┴────────────────┬────────────────────────┬─────────────────────┐
  ▼                      ▼                        ▼                     ▼
[ Supabase Postgres ]  [ Cashfree PG / Subs ]   [ Meta WhatsApp ]     [ NIC e-Invoice ]
(RLS Enforced)         (HMAC Signature)         (HMAC Signature)      (Signed QR / IRN)
```

---

## 2. STRIDE Analysis by Workflow

### 2.1 Connect Payment Gateway (`payments.manage`)

- **Threat:** Malicious user or rogue staff member pastes attacker's Cashfree keys to divert incoming tenant settlements.
- **STRIDE Category:** Spoofing / Tampering / Elevation of Privilege.
- **Mitigation:**
  1. **Step-up Authentication:** Re-verification of user session / OTP required before keys can be viewed or changed.
  2. **Envelope Encryption:** Keys encrypted with AES-256-GCM using tenant-specific data keys wrapped by master KMS key.
  3. **Cooling-Off Period:** Changing payment keys enters a 24-hour alert status with in-app banner and audit email to the company owner.
  4. **Never Logged:** Keys masked in all UI responses (`••••1234`).
- **Verification Test:** `packages/services/src/__tests__/gateway-security.test.ts` asserting step-up requirement and cipher storage.

### 2.2 Payment Link Creation (`payments.collect`)

- **Threat:** Client tampers with the order amount or currency via browser devtools to pay ₹1 for a ₹50,000 invoice.
- **STRIDE Category:** Tampering.
- **Mitigation:**
  1. **Server-Computed Snapshot:** Amount is computed strictly server-side by the accounting kernel from posted database lines; client amount parameters are discarded.
  2. **Idempotency Key:** Every payment link generation uses a unique deterministic idempotency key.
  3. **Immutable Snapshot:** Payment link record binds the exact `voucher_id` and frozen `amount`.
- **Verification Test:** `packages/services/src/__tests__/payment-link-integrity.test.ts`.

### 2.3 Webhook Ingestion (Cashfree / Subscriptions / WhatsApp)

- **Threat:** Attacker replays past successful payment webhooks or sends forged payment events to mark unpaid vouchers as settled.
- **STRIDE Category:** Spoofing / Tampering / Repudiation.
- **Mitigation:**
  1. **Constant-Time HMAC Verification:** Webhook signatures checked with `crypto.timingSafeEqual`.
  2. **Timestamp Freshness Window:** Events older than 5 minutes rejected to prevent replay attacks.
  3. **Idempotent Outbox:** Webhook events deduplicated by `event_id` in database before processing.
  4. **Reconciliation Check:** Received amount, order ID, and currency must match internal database snapshot down to the cent; mismatches trigger fraud hold, never auto-settlement.
- **Verification Test:** `packages/services/src/__tests__/webhook-security.test.ts`.

### 2.4 Hosted Checkout `/pay/[token]`

- **Threat:** Attacker scans sequential tokens to harvest customer invoices (IDOR), injects XSS via invoice notes, or attempts brute-force token enumeration.
- **STRIDE Category:** Information Disclosure / Elevation of Privilege.
- **Mitigation:**
  1. **High-Entropy Tokens:** Links use cryptographically secure random tokens (>=128 bits entropy).
  2. **Read-Only Scoped Endpoint:** The page renders only public summary data (company name, voucher number, amount, status); sensitive internal ledgers or notes are excluded.
  3. **Rate Limiting:** IP-based and token-based rate limiting on `/pay/[token]`.
  4. **Strict CSP & Headers:** `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `noindex, nofollow`.
- **Verification Test:** `packages/services/src/__tests__/pay-page-security.test.ts`.

### 2.5 Automated Reminders (WhatsApp, SMS, Email)

- **Threat:** Spamming customers without consent, leaking PII across tenants, violating TRAI quiet hours (9 PM to 8 AM IST).
- **STRIDE Category:** Information Disclosure / Denial of Service / Regulatory Abuse.
- **Mitigation:**
  1. **Consent Verification:** Messages only dispatched to contacts with active, documented opt-in.
  2. **STOP / Unsubscribe:** Instant processing of inbound STOP keywords.
  3. **TRAI Quiet Hours:** Outbox job queue postpones non-critical reminder delivery during restricted hours.
  4. **Approved Utility Templates:** Only pre-approved Meta WhatsApp utility templates and TRAI DLT template IDs dispatched.
- **Verification Test:** `packages/services/src/__tests__/reminder-security.test.ts`.

### 2.6 SaaS Plan Subscriptions & Entitlements

- **Threat:** Tenant manipulates client session to unlock enterprise features without an active subscription.
- **STRIDE Category:** Elevation of Privilege.
- **Mitigation:**
  1. **Server-Side Authorization:** Feature access evaluated on the server using verified subscription state from the database.
  2. **Dunning State Machine:** `trialing -> active -> past_due -> grace -> locked` transitions strictly validated.
- **Verification Test:** `packages/services/src/__tests__/billing-tenancy.test.ts`.

### 2.7 E-Invoice Generation & IRN Locking

- **Threat:** Modifying invoice figures after government IRN has been generated, causing statutory fraud.
- **STRIDE Category:** Tampering / Repudiation.
- **Mitigation:**
  1. **Immutable Voucher Lock:** As soon as an IRN is attached, the voucher record is permanently locked against updates or deletes in the kernel.
  2. **Sandbox Flag:** Sandbox mode is explicitly badged on screen and cannot submit to live GSTN.
- **Verification Test:** `packages/services/src/__tests__/einvoice-lock.test.ts`.

### 2.8 Document Templates & Styling

- **Threat:** Stored XSS via custom CSS, malicious script tags in customer notes or company terms.
- **STRIDE Category:** Tampering / Elevation of Privilege.
- **Mitigation:**
  1. **Data-Driven Templates:** Templates are structured JSON (`TemplateDefinition`), not executable code or raw HTML.
  2. **Strict Output Sanitization:** All text rendered inside paper templates is escaped and rendered as standard React text children.
- **Verification Test:** `packages/services/src/__tests__/template-security.test.ts`.

### 2.9 Attachment Uploads

- **Threat:** Uploading executable binaries, PHP/JS scripts disguised as PDFs, or oversized files causing DoS.
- **STRIDE Category:** Denial of Service / Elevation of Privilege.
- **Mitigation:**
  1. **Magic Bytes Verification:** Uploaded files validated against real magic bytes (PDF `%PDF`, JPEG `FF D8 FF`, PNG `89 50 4E 47`), not trusting `Content-Type`.
  2. **Size Caps:** Maximum 10MB per attachment.
  3. **No SVG for Company Logos:** SVG uploads disabled to prevent XML External Entity (XXE) and inline script execution.
- **Verification Test:** `packages/services/src/__tests__/upload-security.test.ts`.

### 2.10 AI Parsing & Assistants

- **Threat:** Prompt injection attacking the accounting engine, PII leakage in AI context, or AI autonomously posting unauthorized vouchers.
- **STRIDE Category:** Information Disclosure / Tampering.
- **Mitigation:**
  1. **Suggest-Only:** AI creates drafts and suggestions only; AI never writes directly to posted vouchers or commits double-entry rows.
  2. **Strict Zod Output Validation:** All LLM responses must conform to rigid Zod schemas before being presented as a diff preview.
  3. **Server-Side API Keys:** AI provider keys remain strictly server-side behind `@indisoftpro/ai`.
- **Verification Test:** `packages/services/src/__tests__/ai-security.test.ts`.
