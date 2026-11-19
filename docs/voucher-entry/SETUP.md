# Production Setup & Human Credentials Checklist

This checklist specifies all external service accounts, regulatory approvals, API credentials, and environment variables that the **human owner** must configure to move from sandbox verification to live production.

> [!IMPORTANT]
> The engineering team has constructed complete, test-verified adapters, webhook receivers, and cryptographic validators for all integrated services. No secrets or production keys are committed to this repository. Provide these values via your production secret store.

---

## 1. Cashfree Payment Gateway (Tenant Direct Collections)

Tenants collect payment directly into their own merchant bank account via Cashfree PG to comply with RBI Payment Aggregator regulations.

| Credential / Setting      | Purpose                                   | Environment Variable / Setting Name |
| :------------------------ | :---------------------------------------- | :---------------------------------- |
| **Sandbox App ID**        | Testing test checkout & mock UPI payments | `CASHFREE_SANDBOX_APP_ID`           |
| **Sandbox Secret Key**    | Testing signature calculation             | `CASHFREE_SANDBOX_SECRET_KEY`       |
| **Production App ID**     | Live customer payments                    | `CASHFREE_LIVE_APP_ID`              |
| **Production Secret Key** | Live customer payments                    | `CASHFREE_LIVE_SECRET_KEY`          |
| **Webhook Secret**        | HMAC-SHA256 signature verification        | `CASHFREE_WEBHOOK_SECRET`           |

### Action Required by Human Owner:

1. Log in to [Cashfree Merchant Dashboard](https://merchant.cashfree.com).
2. Complete KYC and bank account verification.
3. In Developers → Webhooks, register endpoint:
   `https://app.indisoftpro.com/api/webhooks/cashfree`
4. Copy the webhook signing secret into production environment configuration.

---

## 2. Cashfree Subscriptions (Indisoftpro Platform Billing)

For Indisoftpro's recurring SaaS plan billing (e.g. ₹20 trial / standard annual subscriptions) via UPI AutoPay, e-Mandates, and debit/credit cards.

| Credential / Setting            | Purpose                          | Environment Variable / Setting Name |
| :------------------------------ | :------------------------------- | :---------------------------------- |
| **Subscription Client ID**      | Platform billing authorization   | `CASHFREE_SUB_CLIENT_ID`            |
| **Subscription Client Secret**  | Platform plan management         | `CASHFREE_SUB_CLIENT_SECRET`        |
| **Subscription Webhook Secret** | Verifies recurring charge events | `CASHFREE_SUB_WEBHOOK_SECRET`       |

### Action Required by Human Owner:

1. Enable Cashfree Subscriptions under your Cashfree account.
2. In Subscriptions → Settings → Webhooks, register endpoint:
   `https://app.indisoftpro.com/api/webhooks/cashfree/subscriptions`

---

## 3. Meta WhatsApp Business Cloud API

For sending automated payment reminders, invoice PDF links, and payment links over WhatsApp.

| Credential / Setting                    | Purpose                                     | Environment Variable / Setting Name |
| :-------------------------------------- | :------------------------------------------ | :---------------------------------- |
| **Meta System User Token**              | Permanent Bearer token for Cloud API        | `WHATSAPP_CLOUD_API_TOKEN`          |
| **WhatsApp Business Account ID (WABA)** | Identifies the business entity              | `WHATSAPP_WABA_ID`                  |
| **Phone Number ID**                     | Identifies the registered sender phone      | `WHATSAPP_PHONE_NUMBER_ID`          |
| **Webhook Verify Token**                | Initial Meta webhook handshake verification | `WHATSAPP_WEBHOOK_VERIFY_TOKEN`     |
| **App Secret**                          | Computes `X-Hub-Signature-256` HMAC check   | `WHATSAPP_APP_SECRET`               |

### Action Required by Human Owner:

1. Create a Meta Business Manager account and WhatsApp Business App on [Meta Developers](https://developers.facebook.com).
2. Add a dedicated phone number with display name approval ("Indisoftpro Notifications").
3. Submit the statutory utility templates for approval (e.g. `invoice_reminder_v1`, `payment_receipt_v1`).
4. In Webhooks, subscribe to the `messages` topic targeting:
   `https://app.indisoftpro.com/api/webhooks/whatsapp`

---

## 4. Indian SMS Provider & TRAI DLT Registration

For sending transactional payment reminder SMS messages within India, TRAI (Telecom Regulatory Authority of India) DLT registration is mandatory.

| Credential / Setting     | Purpose                                                           | Environment Variable / Setting Name |
| :----------------------- | :---------------------------------------------------------------- | :---------------------------------- |
| **SMS Provider API Key** | E.g., MSG91 / Textlocal API auth                                  | `SMS_PROVIDER_API_KEY`              |
| **DLT Entity ID**        | Approved Principal Entity ID from telecom portal (Jio/Vil/Airtel) | `DLT_ENTITY_ID`                     |
| **Sender ID (Header)**   | 6-character approved alpha header (e.g., `INDISP`)                | `SMS_SENDER_ID`                     |
| **DLT Template IDs**     | Pre-approved template IDs for invoice alert and payment reminder  | `DLT_TEMPLATE_ID_REMINDER`          |

### Action Required by Human Owner:

1. Register company on a telecom DLT portal (e.g., Jio DLT or VilPower).
2. Register the 6-character header (`INDISP`).
3. Submit transactional SMS message templates with exact variable placeholders (`{#var#}`).
4. Add approved IDs to production environment variables.

---

## 5. Resend Email Domain

For delivering professional invoice PDFs, audit notifications, and payment receipts from an authenticated company domain with SPF, DKIM, and DMARC alignment.

| Credential / Setting       | Purpose                                               | Environment Variable / Setting Name |
| :------------------------- | :---------------------------------------------------- | :---------------------------------- |
| **Resend API Key**         | API key for dispatching emails                        | `RESEND_API_KEY`                    |
| **From Address**           | Authenticated sender (e.g. `billing@indisoftpro.com`) | `EMAIL_FROM_ADDRESS`                |
| **Webhook Signing Secret** | Verifies delivery and bounce callbacks                | `RESEND_WEBHOOK_SECRET`             |

### Action Required by Human Owner:

1. Log in to [Resend Dashboard](https://resend.com).
2. Add your sending domain `indisoftpro.com` and configure DNS records (DKIM, SPF, MX, DMARC).
3. Ensure status is "Verified".
4. Add webhook endpoint for bounce tracking:
   `https://app.indisoftpro.com/api/webhooks/resend`

---

## 6. NIC / GSP E-Invoice & E-Way Bill Sandbox & Live

For real-time generation of Invoice Reference Numbers (IRN) and digitally signed QR codes from the Government of India IRP.

| Credential / Setting  | Purpose                                    | Environment Variable / Setting Name        |
| :-------------------- | :----------------------------------------- | :----------------------------------------- |
| **GSP Client ID**     | ASP/GSP Partner Client identifier          | `EINVOICE_GSP_CLIENT_ID`                   |
| **GSP Client Secret** | ASP/GSP Partner Secret                     | `EINVOICE_GSP_CLIENT_SECRET`               |
| **IRP Username**      | Company username on NIC / e-Invoice portal | `EINVOICE_IRP_USERNAME`                    |
| **IRP Password**      | Company password on NIC / e-Invoice portal | `EINVOICE_IRP_PASSWORD`                    |
| **IRP Environment**   | Sandbox vs Production endpoint             | `EINVOICE_ENV` (`sandbox` or `production`) |

### Action Required by Human Owner:

1. Log in to [e-Invoice Portal (NIC)](https://einvoice1.gst.gov.in).
2. Register your chosen GSP (GST Suvidha Provider, e.g., ClearTax / Cygnet / MasterIndia).
3. Create an API user for your business GSTIN and generate API credentials.

---

## 7. Master Encryption Key (KMS / Envelope Encryption)

For encrypting sensitive tenant keys (Cashfree API keys, WhatsApp tokens, bank account details) at rest using AES-256-GCM.

| Credential / Setting    | Purpose                                    | Environment Variable / Setting Name |
| :---------------------- | :----------------------------------------- | :---------------------------------- |
| **Master Key ID / Hex** | 256-bit root key for envelope key-wrapping | `MASTER_ENCRYPTION_KEY`             |
| **Key Version / Id**    | Identifier used for key rotation tracking  | `MASTER_KEY_VERSION`                |

---

## 8. AI Routing Provider

For natural language line-parsing and anomaly checking behind `packages/ai`.

| Credential / Setting    | Purpose                                | Environment Variable / Setting Name |
| :---------------------- | :------------------------------------- | :---------------------------------- |
| **NVIDIA AI Key**       | High-throughput NIM inference endpoint | `NVIDIA_API_KEY`                    |
| **Fallback Gemini Key** | Backup inference provider              | `GEMINI_API_KEY`                    |
