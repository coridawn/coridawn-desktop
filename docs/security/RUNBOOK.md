# Security Incident Response & Operations Runbook

## 1. Incident Response Triage Protocol (SEV-1 to SEV-3)

### 1.1 Severity Classification

| Severity             | Description                                                                                                | Target Response | Target Resolution |
| :------------------- | :--------------------------------------------------------------------------------------------------------- | :-------------- | :---------------- |
| **SEV-1 (Critical)** | Active credential breach, unauthorized ledger modification, cross-tenant data leak, live payment diversion | < 15 minutes    | < 2 hours         |
| **SEV-2 (High)**     | Webhook replay storm, provider outage (Cashfree, WhatsApp), high error rate on e-invoicing                 | < 30 minutes    | < 6 hours         |
| **SEV-3 (Medium)**   | Non-blocking compliance alert, minor rate-limit triggering, template validation failure                    | < 2 hours       | < 24 hours        |

### 1.2 On-Call Escalation Matrix

1. **Primary Security Engineer:** Identify affected tenants and execute emergency kill switch.
2. **Lead Platform Architect:** Verify database RLS state and cryptographic keys.
3. **Founder / Compliance Officer:** Coordinate statutory notification under Digital Personal Data Protection (DPDP) Act, 2023 / CERT-In guidelines (reporting within 6 hours where required).

---

## 2. Emergency Kill Switches & Tenant Suspension

### 2.1 Disabling Outbound WhatsApp / SMS Dispatch

If an outbound messaging abuse or loop occurs:

```bash
# Emergency environment override (server-level)
DISABLE_COMMUNICATION_OUTBOX=true
```

Or via database command:

```sql
UPDATE reminder_rule SET enabled = FALSE WHERE company_id = '<COMPROMISED_COMPANY_ID>'::uuid;
```

### 2.2 Isolating a Compromised Tenant

To immediately freeze read/write access for a specific tenant during active investigation:

```sql
UPDATE subscription
SET status = 'expired',
    grace_ends_at = NOW(),
    cancel_at_period_end = TRUE
WHERE company_id = '<COMPROMISED_COMPANY_ID>'::uuid;
```

---

## 3. Cryptographic Key & Secret Rotation Procedure

### 3.1 Master Envelope Encryption Key Rotation

When rotating `TENANT_KEY_ENCRYPTION_SECRET`:

1. Provision new key `TENANT_KEY_ENCRYPTION_SECRET_V2` in KMS / Secret Store.
2. Run database migration script `scripts/security/rotate-envelope-keys.ts`.
3. Script decrypts ciphertext using V1 key and re-encrypts using V2 key.
4. Verify decryption integrity with automated test suite.
5. Decommission V1 key after zero errors observed for 48 hours.

### 3.2 Cashfree / Provider Webhook Secret Rotation

1. Tenant initiates key rotation via Settings > Payments > Configure Gateway.
2. Step-up authentication (password / TOTP) required.
3. System records previous webhook secret in grace buffer for 1 hour to allow in-flight webhooks to settle.
4. UI displays 24-hour security cooling-off notice.

---

## 4. Webhook & Job Dead-Letter Queue (DLQ) Recovery

### 4.1 Dead-Letter Queue Inspection

Failed webhooks or reminder jobs after 5 exponential backoff retries are moved to DLQ:

```sql
SELECT id, company_id, event_type, raw_payload, error, retry_count
FROM billing_event
WHERE result = 'dead_letter'
ORDER BY received_at DESC
LIMIT 50;
```

### 4.2 Replaying Dead-Letter Events

After remediating root cause (e.g. provider network restore):

```sql
UPDATE billing_event
SET result = 'requeued', processed_at = NULL
WHERE result = 'dead_letter' AND event_type = 'PAYMENT_SUCCESS';
```

---

## 5. Backup & Point-In-Time Restore (PITR)

1. **Automated Snapshots:** Supabase Postgres runs automated daily physical backups + WAL streaming for 7-day PITR.
2. **Logical Ledger Exports:** Weekly cryptographic hash-chained audit ledger exports archived in tamper-evident S3 bucket with Object Lock (WORM).
3. **Restore Verification:** Monthly automated restore drills to test environment verifying foreign keys and ledger reconciliation.
