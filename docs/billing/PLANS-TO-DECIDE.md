# Plans & Limits Specification (Owner Decisions)

## 1. Plan Tiers

| Tier           | Monthly Price | Annual Price (20% off) | Target Audience                                   |
| -------------- | ------------- | ---------------------- | ------------------------------------------------- |
| **Starter**    | ₹0 / mo       | ₹0 / yr                | Solo shopkeeper starting out, single branch       |
| **Growth**     | ₹799 / mo     | ₹7,990 / yr            | Growing retail/wholesale business, 3 staff        |
| **Pro**        | ₹1,499 / mo   | ₹14,990 / yr           | High-volume traders, multi-counter, full GST & AI |
| **Enterprise** | Custom        | Custom                 | Multi-entity, custom ERP migration, SLA support   |

---

## 2. Limits Matrix

| Metric / Limit Key      | Starter | Growth | Pro       | Enterprise |
| ----------------------- | ------- | ------ | --------- | ---------- |
| `max_companies`         | 1       | 1      | 3         | Unlimited  |
| `max_users`             | 1       | 3      | 10        | Unlimited  |
| `max_entries_per_month` | 100     | 1,000  | Unlimited | Unlimited  |
| `max_items`             | 100     | 2,500  | Unlimited | Unlimited  |
| `ai_messages_per_day`   | 0       | 50     | Unlimited | Unlimited  |
| `einvoice_per_month`    | 0       | 100    | Unlimited | Unlimited  |
| `ewaybill_per_month`    | 0       | 100    | Unlimited | Unlimited  |
| `storage_mb`            | 250     | 5,000  | 25,000    | Custom     |
| `bulk_import_rows`      | 200     | 5,000  | 25,000    | 100,000    |

---

## 3. Features Matrix

| Feature Key                            | Starter | Growth | Pro | Enterprise |
| -------------------------------------- | ------- | ------ | --- | ---------- |
| Basic Accounting & Day Book            | Yes     | Yes    | Yes | Yes        |
| GST Invoicing & GSTR Reports           | Yes     | Yes    | Yes | Yes        |
| Stock & Inventory with Alternate Units | Yes     | Yes    | Yes | Yes        |
| E-invoicing & E-way bills (IRN/QR)     | No      | Yes    | Yes | Yes        |
| WhatsApp & SMS Reminders               | No      | Yes    | Yes | Yes        |
| Sidekick AI Accounting Assistant       | No      | Yes    | Yes | Yes        |
| Automated Bank Statement Matching      | No      | No     | Yes | Yes        |
| Multi-location / Godown Tracking       | No      | No     | Yes | Yes        |
| Dedicated CA Audit Export & Support    | No      | No     | Yes | Yes        |
| Custom API & Webhooks Access           | No      | No     | No  | Yes        |

---

## 4. Trial & Grace Period Policy

- **New Tenant Trial**: 14 days full **Pro** tier access upon company creation. No credit card required.
- **Grace Period**: 7 days after payment failure (`past_due`) before transitioning to read-only mode.
- **Data Retention**: Read-only access persists indefinitely; exports remain available.
