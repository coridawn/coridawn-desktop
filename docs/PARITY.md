# Indisoftpro Tally parity position — P5 masters

Source of truth for Tally behaviour: TallyHelp / Tally Developer Reference (source grade V — authoritative for what Tally does, not for what the law requires). Statutory requirements carry primary-source citations in `docs/ca-signoff.md` or are marked UNRESOLVED there.

## Account groups (CAS-003 — AI-VERIFIED, source grade V)

Tally has 28 predefined groups: 15 primary (9 Balance Sheet, 6 Profit & Loss) and 13 subgroups. Indisoftpro seeds exactly these 28 per company with a stable immutable `reserved_key` (e.g. `current_assets`) separate from the display name; predefined groups are not deletable and their parent/`reserved_key` are immutable. User-created groups nest to any depth with cycle prevention.

Parity gap: Tally allows users to create any number of primary groups; Indisoftpro's product decision (CAS-003) restricts predefined-group structural changes. This is a deliberate product decision, not a Tally parity claim.

## Ledgers (CAS-004 — AI-VERIFIED, source grade V)

Tally ledgers live under groups; party ledgers under Sundry Debtors / Sundry Creditors; bill-by-bill tracking is per-company plus per-ledger; default credit period with optional "check credit days during voucher entry" prompt. Indisoftpro ledger master stores name, alias, group, opening balance + Dr/Cr, bill-wise flag, credit period/limit, GSTIN/state/PAN, address, contacts, bank details, party type; delete is soft-blocked when used.

## Units (CAS-007 — AI-VERIFIED, source grade V)

Tally units: simple (pcs, kg, litre … with decimal places), compound (conversion between two simple units, nestable, name generated from base unit + conversion + second unit), alternate (per-item extra unit with conversion factor, immutable once set). Indisoftpro stores units the same way; compound/alternate conversion round-trips with exact decimals; a unit used by any item/voucher is immutable except its display symbol.

## Voucher types (UR-002 partially resolved, CAS-005 — AI-VERIFIED for confirmed facts)

Tally has 24 predefined voucher types; confirmed names: Contra, Payment, Receipt, Journal, Sales, Purchase, Credit Note, Debit Note, Memorandum, Reversing Journal, Delivery Note, Receipt Note, Rejection In, Rejection Out, Stock Journal, Physical Stock, Purchase Order, Sales Order (point-of-sale invoicing is a Sales-based type). Remaining ~6 types (job-work orders, material in/out, payroll, attendance, etc.) are UNRESOLVED — Indisoftpro seeds only the confirmed names; users may create child types of any predefined type.

Numbering methods: Automatic, Automatic (Manual Override), Manual, Multi-user Auto; optional prefix/suffix; restart numbering; "prevent duplicate voucher numbers". Indisoftpro stores voucher-type tree + numbering method + prefix/suffix/restart. Statutory invoice serial-number rules (CGST Rules) are UNRESOLVED (P9) — until then, gapless kernel numbering is the only supported method for posted sales/purchase/credit/debit notes.

## Stock (CAS-007)

Stock groups (optional; ungrouped items sit under internal "Primary"), stock categories (independent second classification), reorder levels per item/group/category, godowns (locations), stock items with HSN/SAC + taxability flag (no rates stored — UR-004), batch/serial/expiry flags, opening quantity/rate/value per godown. Opening stock value must equal qty × rate rounded half-up to 2 dp.

## Opening balances (UR-006 — product decision)

The kernel never auto-plugs an opening-balance difference. P5 shows an "Opening balances difference" banner and blocks locking opening balances until the difference is zero or parked in a visible suspense ledger.

## What is deliberately NOT parity (product decisions, marked DECISION in ca-signoff.md)

- reserved_key immutability for predefined groups
- predefined ledgers Cash / Profit & Loss A/c not deletable
- GST state code 99 accepted in GSTIN pattern only (not a company state) — P9 ticket
- No auto-provisioning of tax rates (UR-004)
