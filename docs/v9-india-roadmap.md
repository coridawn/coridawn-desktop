# Indisoftpro v9 — India-First Roadmap & Shipped Capabilities

Last updated: 2026-11-18

## Shipped End-to-End in v9

1. **GSTIN Auto-Fetch, Cache, Diff & Bulk Verify**
   - `INDI_GSTIN_PROVIDER` (`auto | mock | sandbox | manual`), Mod-36 checksum (`@indisoftpro/tax`), PAN + CBIC state extraction, entity classification, 24h tenant-isolated `gstin_lookup_cache`, side-by-side Company/Party diff apply, and bulk party GSTIN hygiene audit.
2. **Statutory Schedules (Income-tax Act 2025 Sec. 393/394 + CBIC GST)**
   - Pre-seeded FY TDS/TCS sections, automatic missing-PAN 20% / 5% override, service vouchers (SAC + milestone/recurring billing), RCM (`osup_rev` & `ISRC`), composite & standalone ancillary charges, and ICAI AS 2 landed-cost capitalization.
3. **MSME 45-Day Sec. 43B(h) Tracker (`/gst/compliance`)**
   - Tracks unpaid bills from Micro/Small vendors (`msme_number`), computes exact 15-day default / 45-day written-agreement statutory deadline per MSMED Act 2006 Sec. 15, highlights overdue disallowance exposure & due-soon payables.
4. **Statutory Compliance Calendar (`/gst/compliance`)**
   - Cited `.gov.in` recurring deadlines (GSTR-1, GSTR-2B, GSTR-3B, Challan 281 TDS/TCS deposit, Form 24Q/26Q/27Q quarterly returns, Advance Tax installments, MSME-1 half-yearly return) dynamically crossed with company ledger activity.
5. **GSTR-2B JSON Upload & Books Reconciliation (`/gst/compliance`)**
   - Uploads GSTN GSTR-2B JSON (or flat B2B export JSON), matches against posted Purchase Vouchers by supplier GSTIN + invoice number + taxable/tax tolerance, persists runs & line-level discrepancy classification (`matched`, `value_mismatch`, `missing_in_books`, `missing_in_2b`).
6. **External CA Read-Only Role (`ca_auditor` / `viewer`)**
   - Zero write mutations across vouchers/masters while preserving full access to financial statements, GST returns, GSTR-2B reconciliation, and immutable audit trail.
7. **WhatsApp Sharing, UPI Payment Links & Bilingual UI (`English` / `हिन्दी` + Hinglish Indi)**
   - Real DB-persisted company/workspace preferences for Hindi UI labels (`@indisoftpro/i18n`) and Hinglish/Hindi Indi AI co-pilot mode, WhatsApp invoice link builder (`wa.me` + Meta Cloud webhook signature verifier), and UPI QR payment support.
8. **Full TallyPrime XML Export (Masters + Vouchers)**
   - Exports valid `<ENVELOPE>` XML containing `<GROUP>`, `<LEDGER>`, and balanced `<VOUCHER>` `<ALLLEDGERENTRIES.LIST>` verifiable through our own `@indisoftpro/kernel` XML parser.

## Intentionally Gated Behind Provider Credentials (Never Mocked as Live)

- Direct NIC IRP Production IRN submission (`prod_enabled = false`; displays "Connect GSP" + optional `MOCK` sandbox label).
- Direct NIC E-Way Bill Part-A/B transmission (same explicit GSP gate).
- Meta WhatsApp Cloud API automated delivery (`WHATSAPP_ACCESS_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID` required; falls back to manual `wa.me` share link when unset).
- Live Bank Feeds / Account Aggregator (`FINVU` / `SETU` AA credentials required; manual CSV/statement column-mapping & reconciliation shipped end-to-end).
