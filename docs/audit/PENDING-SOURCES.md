# Pending Official Statutory Sources (`DEC-01` / `DEC-00`)

> Generated during Phase `p1-10`. Every `statutory_rule` row seeded in
> [202612061000_p1-10_statutory-rules-gst-rcm-msme.sql](file:///d:/coridawn/coridawn-desktop/packages/db/migrations/202612061000_p1-10_statutory-rules-gst-rcm-msme.sql)
> and defined in [tds-tcs.ts](file:///d:/coridawn/coridawn-desktop/packages/tax/src/tds-tcs.ts) carries `verification_status = 'pending-source'` and `payment_code = NULL` until verified directly against official CBDT / `incometax.gov.in` / `tdscpc.gov.in` rate and payment-code schedules. Per `DEC-01`, no 4-digit OLTAS / TRACES payment code was copied from secondary websites.

## 1. Seeded `statutory_rule` Rows (`verification_status = 'pending-source'`, `payment_code = NULL`)

| Section Code | Regime | Legacy Section | New Act Ref (`DEC-01`) | Threshold Kind | Threshold / Single Limit (₹) | Effective Window | Missing / Pending Verification | Source URL |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `194A_BANK` | `ita1961` | `194A(1)(i)` | `Sec. 194A(1)(i) ITA 1961` | `annual_aggregate` | `50000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` & bank rate chart | https://www.incometax.gov.in/ |
| `194A_BANK` | `ita2025` | `194A(1)(i)` | `Sec. 393(1) Table Sl. No. 5 ITA 2025` | `annual_aggregate` | `50000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code & Table Sl. No. | https://www.incometax.gov.in/ |
| `194A_SENIOR` | `ita1961` | `194A(1)(i)` | `Sec. 194A (Senior Citizen) ITA 1961` | `annual_aggregate` | `100000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` | https://www.incometax.gov.in/ |
| `194A_SENIOR` | `ita2025` | `194A(1)(i)` | `Sec. 393(1) Table Sl. No. 5 (Senior) ITA 2025` | `annual_aggregate` | `100000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code & Table Sl. No. | https://www.incometax.gov.in/ |
| `194A` | `ita1961` | `194A` | `Sec. 194A (Others) ITA 1961` | `annual_aggregate` | `10000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` | https://www.incometax.gov.in/ |
| `194A` | `ita2025` | `194A` | `Sec. 393(1) Table Sl. No. 5 ITA 2025` | `annual_aggregate` | `10000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code & Table Sl. No. | https://www.incometax.gov.in/ |
| `194C_IND` | `ita1961` | `194C` | `Sec. 194C (Individual / HUF) ITA 1961` | `single_and_aggregate` | `30000.00` / `100000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` | https://www.incometax.gov.in/ |
| `194C_IND` | `ita2025` | `194C` | `Sec. 393(1) Table Sl. No. 6(i) ITA 2025` | `single_and_aggregate` | `30000.00` / `100000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code & Table Sl. No. | https://www.incometax.gov.in/ |
| `194C_OTH` | `ita1961` | `194C` | `Sec. 194C (Company / Firm / Others) ITA 1961` | `single_and_aggregate` | `30000.00` / `100000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` | https://www.incometax.gov.in/ |
| `194C_OTH` | `ita2025` | `194C` | `Sec. 393(1) Table Sl. No. 6(i) ITA 2025` | `single_and_aggregate` | `30000.00` / `100000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code & Table Sl. No. | https://www.incometax.gov.in/ |
| `194H` | `ita1961` | `194H` | `Sec. 194H ITA 1961` | `annual_aggregate` | `20000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` | https://www.incometax.gov.in/ |
| `194H` | `ita2025` | `194H` | `Sec. 393(1) Table Sl. No. 1 ITA 2025` | `annual_aggregate` | `20000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code & Table Sl. No. | https://www.incometax.gov.in/ |
| `194I_PM` | `ita1961` | `194I(a)` | `Sec. 194I(a) ITA 1961` | `per_month` | `50000.00` | `2025-04-01` .. `2026-03-31` | Official TRACES/CBDT `payment_code` | https://www.tdscpc.gov.in/ |
| `194I_PM` | `ita2025` | `194I(a)` | `Sec. 393(1) Table Sl. No. 2 ITA 2025` | `per_month` | `50000.00` | `2026-04-01` .. `NULL` | Official TRACES/CBDT ITA 2025 payment code & Table Sl. No. | https://www.tdscpc.gov.in/ |
| `194I_LB` | `ita1961` | `194I(b)` | `Sec. 194I(b) ITA 1961` | `per_month` | `50000.00` | `2025-04-01` .. `2026-03-31` | Official TRACES/CBDT `payment_code` | https://www.tdscpc.gov.in/ |
| `194I_LB` | `ita2025` | `194I(b)` | `Sec. 393(1) Table Sl. No. 2 ITA 2025` | `per_month` | `50000.00` | `2026-04-01` .. `NULL` | Official TRACES/CBDT ITA 2025 payment code & Table Sl. No. | https://www.tdscpc.gov.in/ |
| `194J_TECH` | `ita1961` | `194J(1)(a)/(b)` | `Sec. 194J(1)(a) ITA 1961` | `annual_aggregate` | `50000.00` | `2025-04-01` .. `2026-03-31` | Official TRACES/CBDT `payment_code` | https://www.tdscpc.gov.in/ |
| `194J_TECH` | `ita2025` | `194J(1)(a)/(b)` | `Sec. 393(1) Table Sl. No. 6(iii) ITA 2025` | `annual_aggregate` | `50000.00` | `2026-04-01` .. `NULL` | Official TRACES/CBDT ITA 2025 payment code & Table Sl. No. | https://www.tdscpc.gov.in/ |
| `194J_PROF` | `ita1961` | `194J(1)(a)/(ba)` | `Sec. 194J(1)(b) ITA 1961` | `annual_aggregate` | `50000.00` | `2025-04-01` .. `2026-03-31` | Official TRACES/CBDT `payment_code` | https://www.tdscpc.gov.in/ |
| `194J_PROF` | `ita2025` | `194J(1)(a)/(ba)` | `Sec. 393(1) Table Sl. No. 6(iii) ITA 2025` | `annual_aggregate` | `50000.00` | `2026-04-01` .. `NULL` | Official TRACES/CBDT ITA 2025 payment code & Table Sl. No. | https://www.tdscpc.gov.in/ |
| `194Q` | `ita1961` | `194Q` | `Sec. 194Q ITA 1961` | `annual_aggregate` | `5000000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` | https://www.incometax.gov.in/ |
| `194Q` | `ita2025` | `194Q` | `Sec. 393(1) Table Purchase of Goods ITA 2025` | `annual_aggregate` | `5000000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code & Table Sl. No. | https://www.incometax.gov.in/ |
| `194T` | `ita1961` | `194T` | `Sec. 194T ITA 1961` | `annual_aggregate` | `20000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` | https://www.incometax.gov.in/ |
| `194T` | `ita2025` | `194T` | `Sec. 393(3) Partner Payments ITA 2025` | `annual_aggregate` | `20000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code | https://www.incometax.gov.in/ |
| `194D_IND` | `ita1961` | `194D` | `Sec. 194D (Ind/HUF) ITA 1961` | `annual_aggregate` | `20000.00` | `2025-04-01` .. `2026-03-31` | Official TRACES/CBDT `payment_code` | https://www.tdscpc.gov.in/ |
| `194D_IND` | `ita2025` | `194D` | `Sec. 393(1) ITA 2025` | `annual_aggregate` | `20000.00` | `2026-04-01` .. `NULL` | Official TRACES/CBDT ITA 2025 payment code | https://www.tdscpc.gov.in/ |
| `194D_OTH` | `ita1961` | `194D` | `Sec. 194D (Company/Others) ITA 1961` | `annual_aggregate` | `20000.00` | `2025-04-01` .. `2026-03-31` | Official TRACES/CBDT `payment_code` | https://www.tdscpc.gov.in/ |
| `194D_OTH` | `ita2025` | `194D` | `Sec. 393(1) ITA 2025` | `annual_aggregate` | `20000.00` | `2026-04-01` .. `NULL` | Official TRACES/CBDT ITA 2025 payment code | https://www.tdscpc.gov.in/ |
| `194G` | `ita1961` | `194G` | `Sec. 194G ITA 1961` | `annual_aggregate` | `20000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` | https://www.incometax.gov.in/ |
| `194G` | `ita2025` | `194G` | `Sec. 393(1) ITA 2025` | `annual_aggregate` | `20000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code | https://www.incometax.gov.in/ |
| `193` | `ita1961` | `193` | `Sec. 193 ITA 1961` | `annual_aggregate` | `10000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` | https://www.incometax.gov.in/ |
| `193` | `ita2025` | `193` | `Sec. 393(1) ITA 2025` | `annual_aggregate` | `10000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code | https://www.incometax.gov.in/ |
| `194` | `ita1961` | `194` | `Sec. 194 (Dividends) ITA 1961` | `annual_aggregate` | `10000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` | https://www.incometax.gov.in/ |
| `194` | `ita2025` | `194` | `Sec. 393(1) ITA 2025` | `annual_aggregate` | `10000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code | https://www.incometax.gov.in/ |
| `194B` | `ita1961` | `194B` | `Sec. 194B ITA 1961` | `per_payment` | `10000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT OLTAS `payment_code` | https://www.incometax.gov.in/ |
| `194B` | `ita2025` | `194B` | `Sec. 393(1) ITA 2025` | `per_payment` | `10000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code | https://www.incometax.gov.in/ |
| `194IB` | `ita1961` | `194-IB` | `Sec. 194-IB ITA 1961` | `per_month` | `50000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT Form 26QC / payment code | https://www.incometax.gov.in/ |
| `194IB` | `ita2025` | `194-IB` | `Sec. 393(1) ITA 2025` | `per_month` | `50000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code | https://www.incometax.gov.in/ |
| `194M` | `ita1961` | `194M` | `Sec. 194M ITA 1961` | `annual_aggregate` | `5000000.00` | `2025-04-01` .. `2026-03-31` | Official CBDT Form 26QD / payment code | https://www.incometax.gov.in/ |
| `194M` | `ita2025` | `194M` | `Sec. 393(1) ITA 2025` | `annual_aggregate` | `5000000.00` | `2026-04-01` .. `NULL` | Official CBDT ITA 2025 payment code | https://www.incometax.gov.in/ |
| `206C_1H` | `ita1961` | `206C(1H)` | `Sec. 206C(1H) ITA 1961 (Withdrawn w.e.f. 2025-04-01)` | `annual_aggregate` | `5000000.00` | `2020-10-01` .. `2025-03-31` | Repeal & historical OLTAS code confirmation | https://www.incometax.gov.in/ |

## 2. In-Memory Catalog Entries Also Pending Official Payment Codes

- Additional rules in [tds-tcs.ts](file:///d:/coridawn/coridawn-desktop/packages/tax/src/tds-tcs.ts) (`194O`, `206C_1`, `206C_1F`) likewise carry `paymentCode: null` and `verificationStatus: "pending-source"` pending download and cross-verification of official CBDT TRACES / FVU validation tables (Form 26Q/27Q/27EQ payment code master PDF).
- All rates, thresholds, effective dates, and statutory cross-references implement the binding rules recorded in [DECISIONS.md](file:///d:/coridawn/coridawn-desktop/docs/DECISIONS.md) (`DEC-01`).
