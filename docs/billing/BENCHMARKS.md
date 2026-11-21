# Indisoftpro Pricing & Packaging Benchmarks

Date: 2026-11-21
Status: engineering-verified

## Indian Accounting SaaS Comparison (public list prices, excl. GST unless noted)

| Product                | Entry Tier                                              | Mid SME Tier                                                    | Multi-User / Multi-Branch Tier                   | Key Limits / Differences                                                                                                                                             |
| ---------------------- | ------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Vyapar**             | ~₹283–₹350/mo (annualized silver/desktop-mobile)        | Gold ~₹333–₹400/mo                                              | Multi-user add-ons billed per device/branch      | Device-locked sync, no true double-entry Cost/Profit Centres or RLS SQL BI                                                                                           |
| **Zoho Books (India)** | Free (turnover cap ₹25L/yr, 1 user + 1 accountant)      | Standard ₹749/mo · Professional ₹1,499/mo (annual)              | Premium ₹2,999/mo · Elite ₹4,999/mo              | Hard turnover & bill/journal caps on lower tiers; custom SQL BI absent                                                                                               |
| **TallyPrime**         | Silver ~₹1,875/mo equiv (`₹22,500 + GST` license + TSS) | TSS renewal ~₹4,500+/yr per single user                         | Gold ~₹5,625/mo (`₹67,500 + GST` LAN multi-user) | Single-LAN license; no cloud AI assistant or browser multi-tab SaaS                                                                                                  |
| **Marg ERP**           | Basic ~₹825/mo (`₹9,900` perp + AMC)                    | Silver ~₹1,125/mo                                               | Gold multi-user ~₹2,160+/mo equiv                | Pharma/FMCG legacy desktop UI                                                                                                                                        |
| **Indisoftpro**        | **Starter ₹299/mo** (₹20 first 14d incl. GST)           | **Growth ₹799/mo** (₹99 promo) · **Pro ₹1,799/mo** (₹199 promo) | **Scale ₹3,999/mo** (₹399 promo)                 | **Zero voucher caps on all plans**, free external CA seat(s) included on every tier, Cost/Profit Centres & Visual Reports in Pro, Guarded SQL Report Studio in Scale |

## Packaging Decisions Recorded

- Annual billing equals **10× monthly price** (2 months free; ~16.7% savings).
- External CA auditor seats (`ca_auditor` / CA invite role) are **free and excluded** from regular team `maxUsers` up to each plan's `freeCaSeats` allowance.
- **No artificial voucher, invoice, or ledger count caps** exist on any plan.
- Trial & lock cadence: `FREE_SETUP_DAYS = 3`, `TRIAL_DAYS = 14`, `GRACE_DAYS = 7` (`past_due` allows grace writes + banner; `locked` blocks writes while preserving 100% read & statutory export access).
