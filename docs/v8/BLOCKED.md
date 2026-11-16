# IndiSoftPro v8 Blocked / Gated Items

| Item | Env Var Names / Dependency | Status | Notes |
|---|---|---|---|
| **Resend Live Email Delivery** | `RESEND_API_KEY`, `REMINDER_FROM_EMAIL` | `GATED` | Missing in `.env`; email UI stays marked `"Not connected"` until verified domain + key provided (BYO SMTP/Gmail OAuth remain available). |
| **Upstash Redis Caching (`WS-G`)** | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | `GATED` | Missing Redis REST credentials in `.env`; app cleanly degrades to direct Postgres aggregate reads + in-process LRU without errors. |
| **Cashfree Production / Sandbox App API** | `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV=sandbox` | `GATED` | Production keys are intentionally never invoked by automated QA; Sandbox App credentials needed if running live HTTP sandbox checkout. |
| **WhatsApp Cloud API / SMS DLT** | Customer BYO Meta Business / DLT Entity ID | `GATED` | Free `wa.me` click-to-send queue works out of the box with ₹0 platform spend; Cloud API & SMS require customer BYO credentials. |
| **Live TallyPrime Desktop Sync** | Local TallyPrime (`127.0.0.1:9000`) | `NEEDS-HUMAN-VERIFY` | Mock XML bridge tested cleanly; live desktop Tally requires owner verification. |
