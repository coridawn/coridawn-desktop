# IndiSoftPro v8 External Service Cost & Free-Tier Ledger

Budget constraint: **≈ ₹1,000 total platform spend**. All external providers run strictly on free tiers or Customer Bring-Your-Own-Key (BYO).

| Service | Tier / Cost | Free-Tier Limits (Official baseline, verify in dashboard) | What Happens When Limit Hit | Kill-Switch |
|---|---|---|---|---|
| **Google Gemini (`@ai-sdk/google` / REST)** | Free Tier (`GEMINI_API_KEY`) | ~15 RPM / ~1M TPM / daily RPD cap per Google AI Studio tier (varies by model) | Auto-fails over in milliseconds to NVIDIA NIM -> OpenRouter -> Deterministic Local Engine (`D-12`–`D-16`) | `AI_PROVIDER_ORDER=local` or company `hostedEnabled=false` |
| **NVIDIA NIM (`integrate.api.nvidia.com`)** | Free Dev Credits (`NVIDIA_API_KEY`) | Free developer trial credits & per-minute rate limit (~40 RPM) | Circuit-breaker opens 60s on `429`, fails over to OpenRouter -> Deterministic Local | Remove `nvidia` from `AI_PROVIDER_ORDER` or unset `NVIDIA_API_KEY` |
| **OpenRouter (`openrouter.ai`)** | `:free` Models (`OPENROUTER_API_KEY`) | ~20 RPM / ~50–1,000 RPD on `:free` variants | Fails over immediately to Deterministic Local responder with table/report card | Unset `OPENROUTER_API_KEY` |
| **Upstash QStash** | Free Tier (`QSTASH_TOKEN`) | 500 messages / day on Free plan | Falls back to synchronous on-demand cron / manual batch trigger + audit warning | `QSTASH_DISABLED=true` / clear `QSTASH_TOKEN` |
| **Upstash Redis** | Free Tier (Optional) | 10,000 commands / day, 256 MB | Degrades transparently to direct DB aggregate queries (`account_balance` + in-process LRU) | Omit `UPSTASH_REDIS_REST_URL` |
| **Google OAuth / Gmail Send-As** | Free Workspace / OAuth (`GOOGLE_CLIENT_ID`) | Standard Gmail daily send quota (500–2,000 msgs/day per user account) | Queue logs delivery failure without spamming; pauses batch with retry banner | Disable Gmail connector per company in Settings |
| **Resend / SMTP BYO** | Free Tier / BYO (`RESEND_API_KEY`) | 3,000 emails / mo (100/day) on Resend Free | Queues excess reminders & surfaces clear quota notice; customer can connect own SMTP | `REMINDER_EMAIL_ENABLED=false` |
| **WhatsApp (`wa.me` / Cloud API BYO)** | ₹0 (`wa.me`) / Customer BYO | Unlimited free `wa.me` queue links; Cloud API billed directly to customer's Meta account | Manual review queue stays available | Per-company channel toggle |
| **UPI Payment QR** | ₹0 (NPCI UPI URI) | Unlimited static/dynamic UPI intent QR generation | N/A (generated locally) | Hide UPI field in Business Profile |
| **Cashfree Subscriptions** | Per-transaction MDR / BYO | Sandbox ₹0; Platform billing follows merchant pricing | Billing stays in trial / mock mode when keys absent | `BILLING_PROVIDER=mock` |
