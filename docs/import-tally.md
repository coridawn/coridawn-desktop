# TallyPrime migration — canonical import contract

Status: AI-verified + engineering-verified (synthetic fixtures and a live TallyPrime 5.x dump, 2026-10-29).
Owner sign-off: pending.

## Sources (accessed 2026-10-28)

| Topic                                                                                                                                                                                                                       | URL                                                                                  |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| XML/HTTP integration overview, envelope + `TALLYREQUEST` semantics                                                                                                                                                          | https://help.tallysolutions.com/tally-prime/integration-tally-prime/xml-tally-prime/ |
| Sample XML: master tags (Group/Ledger/Stock Item/Unit/Godown), voucher tags (`LEDGERENTRIES.LIST`, `ALLINVENTORYENTRIES.LIST`, `BILLALLOCATIONS.LIST`, `BATCHALLOCATIONS.LIST`), collection export, Day Book, Trial Balance | https://help.tallysolutions.com/sample-xml/                                          |
| Export Data in TallyPrime: masters "with ledger balances", dependent masters, transaction period                                                                                                                            | https://help.tallysolutions.com/export-data-in-tally/                                |
| 28 predefined groups, their primary group and subgroup parent                                                                                                                                                               | https://help.tallysolutions.com/ledgers-and-groups-in-tallyprime/                    |
| Voucher types                                                                                                                                                                                                               | https://help.tallysolutions.com/voucher-types-tally/                                 |
| Cost centre allocation                                                                                                                                                                                                      | https://help.tallysolutions.com/cost-centre-or-profit-centre-tally/                  |

No rate, section or format in this document is invented. Anything not covered by Tally's documented XML surface is
listed under **Not importable** below.

## Why the bridge uploads raw XML

The bridge fetches Tally XML and uploads it verbatim (chunked, gzipped). The cloud has exactly one parser
(`packages/kernel/src/migration`) used for both the bridge and the file-upload path. One mapping implementation means
the two onboarding paths cannot drift, and every mapping fix applies to both.

```
TallyPrime :9000 ──XML──> tally-bridge (Go) ──gzip XML chunks──> import_artifact
                                                                      │
                                          kernel parse + normalise ───┤
                                                                      ▼
                                                          import_staging (jsonb)
                                                     committed │ quarantined + reason_code
                                                               ▼
                                         kernel writes: masters → opening balances → vouchers
                                                               ▼
                                  import_stage_progress + import_reconciliation (per-ledger tie-out)
```

## Coverage matrix

| Tally collection                                                                                          | Canonical entity                                                                                                 | Imported fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `List of Groups`                                                                                          | `account_group`                                                                                                  | name, parent, Tally GUID, alias, description, primary/subgroup flag, mapped nature                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `List of Ledgers`                                                                                         | `account` (+ party fields)                                                                                       | name, parent group, GUID, alias, opening balance + Dr/Cr, closing balance (reconciliation only), GSTIN, PAN, GST registration type, state, party type, bill-wise flag, credit period/limit, address, email, phone, contact, bank name/account/IFSC/branch, is-predefined                                                                                                                                                                                                                                                                |
| `List of Units`                                                                                           | `unit`                                                                                                           | name, symbol, original name, simple/compound, decimal places, base unit, additional unit, conversion                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `List of Stock Groups`                                                                                    | `stock_group`                                                                                                    | name, parent, GUID, alias                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `List of Stock Categories`                                                                                | `stock_category`                                                                                                 | name, parent, GUID, alias                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `List of Godowns`                                                                                         | `godown`                                                                                                         | name, parent, GUID, alias                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `List of Stock Items`                                                                                     | `stock_item` + `stock_opening`                                                                                   | name, parent group/category, base unit, alternate units, HSN/SAC, GST rate + type of supply, MRP, reorder level, batch-wise, serial-wise, opening quantity/rate/value, godown/batch-wise opening, standard cost/selling rate, alias, description                                                                                                                                                                                                                                                                                        |
| `List of Currencies`                                                                                      | `currency_master`                                                                                                | name, symbol, formal name, decimal places, base-currency flag                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `List of Cost Centres`                                                                                    | `cost_centre`                                                                                                    | name, parent, GUID                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `List of Voucher Types`                                                                                   | `voucher_type`                                                                                                   | name, base voucher type, parent, numbering prefix/suffix/start/padding, active flag, GUID                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Stock-item standard selling price (`STANDARDPRICELIST.LIST`)                                              | `price_list` + `price_list_line`                                                                                 | materialised as a "Standard Selling" price list; Tally's price-level collections are not exported                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Self-defined voucher collection (same rows as `Day Book`, all voucher types, period = books-from → today) | `voucher`, `voucher_line`, `voucher_stock_line`, `bill_allocation`, `voucher_tax_line`, `cost_centre_allocation` | GUID, type + sub-type, number, date, effective date, narration, reference, party ledger/name/GSTIN, place of supply, round-off, cancelled/optional/post-dated flags, ledger lines (Dr/Cr/amount/party/bill-wise/cost centre/tax rate/tax amount), inventory lines (item, qty, billed qty, rate, amount, discount, godown, batch, serial, HSN, GST rate), bill allocations (name/type/amount/due date/credit days), GST detail lines. Period is applied only through typed `SVFROMDATE`/`SVTODATE`; the collection carries no TDL filter |
| Company object                                                                                            | `company`                                                                                                        | legal/trade name, address, state, GSTIN, PAN, books-from, FY start, base currency (existing path)                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## Identity, idempotency, resume

- Every staged record has `source_key`: the Tally `GUID` where present, else a deterministic key
  (`entity:name` or `entity:voucherType:number:date`). `UNIQUE (job_id, entity, source_key)` makes uploading the same
  XML twice a no-op, and makes a killed-and-resumed job converge to the same final state.
- Staged payloads carry a SHA-256 `payload_hash`; a re-upload with an identical hash is skipped before parsing.
- Canonical rows are matched by `(company_id, tally_guid)` or `(company_id, lower(name))`; the importer updates instead
  of duplicating. Vouchers are matched by `(company_id, source_guid)` or `(company_id, voucher_type_name,
voucher_number, date)`.
- Re-running the importer on a committed job produces zero new rows (asserted in `migration-idempotency.test.ts`).

## Reason codes (quarantine — never silent drops)

| Code                   | Meaning                                                                 |
| ---------------------- | ----------------------------------------------------------------------- |
| `MISSING_NAME`         | Record has no name/GUID and cannot be identified                        |
| `UNKNOWN_PARENT_GROUP` | Ledger/stock item parent not seen in the group set                      |
| `UNBALANCED_VOUCHER`   | Debit total ≠ credit total after decimal normalisation                  |
| `UNKNOWN_LEDGER`       | Voucher line references a ledger absent from the master set             |
| `NO_LEDGER_LINES`      | Voucher has no accounting entries                                       |
| `NO_STOCK_ITEM`        | Inventory line references an item absent from the master set            |
| `INVALID_DATE`         | Missing/unparseable voucher date                                        |
| `DUPLICATE_SOURCE_KEY` | Two different payloads claim the same Tally GUID                        |
| `MISSING_AMOUNT`       | Line has no parseable amount                                            |
| `UNSUPPORTED_ENTITY`   | Payload entity not in the contract                                      |
| `MISSING_PARENT_UNIT`  | Compound unit base/additional unit missing                              |
| `INVALID_NUMBER`       | Numeric field not parseable as a decimal string                         |
| `MISSING_CURRENCY`     | Currency reference absent from the currency set                         |
| `UNKNOWN_VOUCHER_TYPE` | Voucher type absent from the voucher-type set (imported as-is, flagged) |

Quarantined rows keep the full Tally payload and are listed in the Import Centre with the reason and a retry action.

## Control totals and reconciliation

1. `control:vouchers` — every staged voucher (including cancelled ones, which Tally still lists) vs the vouchers that
   reached the ledger. Any quarantined voucher therefore shows up here as a difference, so a job with quarantined rows
   never reads as "Balanced".
2. `control:debit` / `control:credit` — sum of `voucher_line.debit` / `.credit` computed from the source XML, compared
   with the same sums read back from the database. Cancelled vouchers and quarantined rows are excluded from both sides.
3. `ledger:<name>` — Tally's `CLOSINGBALANCE` vs our closing balance (`opening_balance` + all voucher movements).
   Tally exports balances debit-negative, so the tie-out negates its value first and stores Tally's raw figure in
   `detail.tallyRaw`; both sides of the comparison are debit-positive. Every ledger must match to the paisa;
   mismatches are listed as exceptions with the difference.
4. `control:stock_lines` — inventory lines declared in the source vouchers vs `voucher_stock_line` rows
   (cancelled vouchers excluded). Quantity/value valuation tie-out is deferred until inventory valuation lands.

The Import Centre shows the counts and the tie-out table; "Balanced" is only shown when every control total matches.

## Not importable (honest gaps, shown in the UI)

| Tally data                                       | Why                                                                                                                             | Status                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Payroll (employees, attendance, pay sheets)      | No destination tables yet                                                                                                       | UNRESOLVED — deferred, listed in the Import Centre |
| Bank reconciliation statements                   | Requires bank feed model                                                                                                        | UNRESOLVED — deferred                              |
| Budgets                                          | Not modelled                                                                                                                    | UNRESOLVED — deferred                              |
| Scenarios / memorandum / reversing journals      | Voucher sub-types are imported as vouchers with `voucher_subtype` and `is_optional`; Tally's scenario overlays are not modelled | PARTIAL                                            |
| Audit/edit log history                           | Tally's edit log is not in the XML export                                                                                       | NOT IMPORTABLE                                     |
| Tally proprietary data folder (`*.900`, `*.tsf`) | Encrypted/undocumented                                                                                                          | NOT IMPORTABLE                                     |
| e-Invoice IRN, e-Way bill, attachments           | Not exposed in XML masters/vouchers                                                                                             | NOT IMPORTABLE                                     |
| TDS/TCS deducted lines                           | Imported as ledger lines and tax fields; no TDS entity yet                                                                      | PARTIAL (Phase 3.7)                                |

## Guarantees asserted by tests

Run against Postgres as the `app` role (so `FORCE ROW LEVEL SECURITY` applies), in
`packages/kernel/src/__tests__/migration-import.test.ts`:

- Staging is idempotent: re-uploading the same bytes stages 0 rows and skips every record.
- Every master and every balanced, resolvable voucher lands in the kernel tables; counts are asserted per entity.
- A voucher with an unbalanced entry (`UNBALANCED_VOUCHER`) or an unknown ledger (`UNKNOWN_LEDGER`) is quarantined
  with a reason code and detail; no quarantined row ever has a null `reason_code`.
- Two-company isolation on every new table, plus a write aimed at another tenant is refused by `WITH CHECK`.
- Masters-only, then vouchers: a partial import resumes to the same final state; already-committed masters are not
  reprocessed.
- Import twice: totals and row counts are unchanged, and only records the user explicitly retried get re-attempted.
- Opening balances + voucher movements equal Tally's per-ledger closing balance to the paisa for all nine fixture ledgers.
- Source debit/credit totals equal the imported totals; cancelled vouchers are stored with `is_cancelled = true` and
  excluded from the money totals but still counted in `control:vouchers`.

## Verification status

| What                                                             | How                                                                              | Status                                                                                                                                                                  |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tally bridge ↔ TallyPrime (company list, company profile, GSTIN) | Live TallyPrime instance, commit 99c4735                                         | Verified live                                                                                                                                                           |
| Parser, mapping, staging, commit, tie-out, resume, tenancy       | Synthetic fixtures + Postgres test database                                      | Verified (30 kernel tests)                                                                                                                                              |
| Master/voucher export envelope                                   | Live TallyPrime 5.x, 2026-10-28                                                  | Fixed — TallyPrime rejects the Tally.ERP 9 `EXPORTDATA`/`REQUESTDESC` envelope with "Unknown Request"; now uses the documented `TALLYREQUEST=Export` + `TYPE=Collection | Data`+`ID` form (TallyHelp "Sample XML") |
| Full-company export → import against a live TallyPrime company   | `go run ./cmd/dump` + `migration-dump-replay` (env `TALLY_DUMP_DIR`), 2026-10-29 | Verified live — 710/711 ledgers (one predefined root ledger quarantined), 517 stock items, 94 groups, and a real Payment voucher that ties out to the paisa. See below  |

The fixture company is synthetic; the live run above is the parity evidence for masters and vouchers. Inventory valuation
(qty × rate) is imported as lines but not yet valued; that is tracked separately.

## Live TallyPrime verification (2026-10-29)

Company `Nav Bharat Trading Corporation (Demo)` on TallyPrime 5.x, exported through `cmd/dump` and replayed through
`stageTallyXml` + `runImport` against the test database as the `app` role (FORCE RLS active).
Command: `$env:TALLY_DUMP_DIR="D:\tally-dump\v3"; pnpm --filter @indisoftpro/kernel test migration-dump-replay`.
Dump: `go run ./cmd/dump -company "Nav Bharat Trading Corporation (Demo)" -out D:\tally-dump\v3 -from 2026-04-01 -to 2026-10-28`.

| Entity         | Received | Committed | Quarantined |
| -------------- | -------- | --------- | ----------- |
| account_group  | 94       | 94        | 0           |
| unit           | 17       | 17        | 0           |
| currency       | 1        | 1         | 0           |
| stock_group    | 40       | 40        | 0           |
| stock_category | 26       | 26        | 0           |
| godown         | 2        | 2         | 0           |
| cost_centre    | 0        | 0         | 0           |
| voucher_type   | 24       | 24        | 0           |
| account        | 711      | 710       | 1           |
| stock_item     | 517      | 517       | 0           |
| voucher        | 1        | 1         | 0           |

Control checks, all matched: `control:vouchers` 1 = 1, `control:debit` 1,000.00 = 1,000.00, `control:credit`
1,000.00 = 1,000.00, `control:stock_lines` 0 = 0. Per-ledger closing-balance tie-out: 2 ledgers, 2 matched, 0 mismatched
(`2K Design` Dr 1,000.00, `Cash` Cr 1,000.00 — the same figures Tally's Day Book shows for Payment #2, 1-Apr-26).

The one quarantine is Tally's predefined `Profit & Loss A/c` ledger, which sits directly under Tally's root and has
no group; every account in this schema requires a group, so it is quarantined with `UNKNOWN_PARENT_GROUP`
("sits directly under Tally's root with no group") rather than silently guessed.

### Defects found by the live run (all fixed)

| Symptom                                                         | Root cause                                                                                                                                                                                                               | Fix                                                                                                                                                                                                                      |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Every imported ledger had opening balance 0.00                  | Self-defined collections listed no `FETCH` fields. Tally still enumerates the objects but emits their element empty: `<LEDGER NAME="2K Design" RESERVEDNAME=""> </LEDGER>` - no `PARENT`, no `OPENINGBALANCE`, no `GUID` | `MasterCollections` now carries an explicit `FETCH` list per entity (verified live, no TDL dialog). `TestEveryMasterCollectionFetchesFields` + `TestLedgerCollectionFetchesBalances`                                     |
| No ledgers at all after import                                  | With no `PARENT`, every ledger failed parent resolution and was quarantined `UNKNOWN_PARENT_GROUP`                                                                                                                       | Same fix: `PARENT` is now fetched, so `account_group_id` resolves                                                                                                                                                        |
| All 15 primary groups quarantined                               | Tally writes the chart-of-accounts root as a parent sentinel: `<PARENT TYPE="String">&#4; Primary</PARENT>` (a literal EOT before "Primary")                                                                             | `parentNameOf()` treats the sentinel as "no parent"; primary groups commit at the root. Tested for encoded, literal, spaced and bare forms                                                                               |
| Voucher export returned nothing                                 | Two causes in sequence: the voucher collection had no `FETCH` (Tally returns **zero rows**, not empty objects), then a `SYSTEM TYPE="Formulae"` date filter that matched nothing                                         | `voucherTDL` fetches `DATE`, `GUID`, type/number/narration/party, flags and `ALLLEDGERENTRIES.LIST` + `ALLINVENTORYENTRIES.LIST`, and has **no TDL filter**; the period is applied only by typed `SVFROMDATE`/`SVTODATE` |
| A TDL date filter silently excluded every voucher               | `$Date >= $$Date:"1-Apr-2026" AND $Date <= $$Date:"30-Apr-2026"` returned 0 rows while the same period via static variables returned the voucher                                                                         | Filter removed. Verified live: April period returns the voucher, May period returns 0 — so the typed period does the slicing                                                                                             |
| Every ledger closing balance read as the wrong side             | Tally exports balances **debit-negative** (`2K Design` closing `-1000.00` for Dr 1,000; `Cash` `+1000.00` for Cr 1,000). The kernel stores debit-positive, so the tie-out compared +1,000 with -1,000                    | `mapLedger`/`commitLedgers` map negative opening to Dr; `reconcile` negates Tally's raw closing before comparing and keeps the raw value in `detail.tallyRaw`. Fixture signs flipped to the real convention              |
| A phantom voucher with no date was staged for every empty month | `<DESC><CMPINFO>` carries counters named like objects (`<VOUCHER>0</VOUCHER>`, `<GROUP>0</GROUP>`); parsing the whole envelope turned them into records                                                                  | Extraction now starts at `<DATA>` (`dataScope`)                                                                                                                                                                          |
| Dates/periods ignored                                           | Date static variables were sent as text, not `TYPE="Date"`                                                                                                                                                               | `exportEnvelope` emits `TYPE="Date"` for `*DATE` variables                                                                                                                                                               |
| "No company open" looked like a successful empty export         | Tally answers `STATUS=0` + `LINEERROR`; the dump tool still wrote 278-byte files                                                                                                                                         | `doRequest` names the cause; `cmd/dump` refuses to run unless the company is open and prints per-file object/GUID counts                                                                                                 |

### Corrected earlier conclusion about this company

An earlier run concluded "this company has no vouchers". That was wrong: the Day Book shows Payment #2, 1-Apr-26,
`2K Design`, ₹1,000, and the voucher has since been exported and imported. The zero rows came from the TDL date filter
listed above, not from the company. What remains true is narrower:

1. Every one of the 711 ledgers reports `<OPENINGBALANCE>0.00</OPENINGBALANCE>`, so there are no opening balances to
   import; balances come entirely from vouchers. The live run proves voucher movement reaches `account_balance`
   (`2K Design` Dr 1,000, `Cash` Cr 1,000).
2. A company with non-zero openings is still untested live; the synthetic fixture covers that path, and the sign
   convention is now taken from the live closing-balance evidence (`detail.tallyRaw` keeps Tally's raw value).
