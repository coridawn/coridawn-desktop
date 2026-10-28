# TallyPrime migration — canonical import contract

Status: AI-verified + engineering-verified (synthetic fixtures; live Tally run pending).
Owner sign-off: pending.

## Sources (accessed 2026-10-28)

| Topic | URL |
| --- | --- |
| XML/HTTP integration overview, envelope + `TALLYREQUEST` semantics | https://help.tallysolutions.com/tally-prime/integration-tally-prime/xml-tally-prime/ |
| Sample XML: master tags (Group/Ledger/Stock Item/Unit/Godown), voucher tags (`LEDGERENTRIES.LIST`, `ALLINVENTORYENTRIES.LIST`, `BILLALLOCATIONS.LIST`, `BATCHALLOCATIONS.LIST`), collection export, Day Book, Trial Balance | https://help.tallysolutions.com/sample-xml/ |
| Export Data in TallyPrime: masters "with ledger balances", dependent masters, transaction period | https://help.tallysolutions.com/export-data-in-tally/ |
| 28 predefined groups, their primary group and subgroup parent | https://help.tallysolutions.com/ledgers-and-groups-in-tallyprime/ |
| Voucher types | https://help.tallysolutions.com/voucher-types-tally/ |
| Cost centre allocation | https://help.tallysolutions.com/cost-centre-or-profit-centre-tally/ |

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

| Tally collection | Canonical entity | Imported fields |
| --- | --- | --- |
| `List of Groups` | `account_group` | name, parent, Tally GUID, alias, description, primary/subgroup flag, mapped nature |
| `List of Ledgers` | `account` (+ party fields) | name, parent group, GUID, alias, opening balance + Dr/Cr, closing balance (reconciliation only), GSTIN, PAN, GST registration type, state, party type, bill-wise flag, credit period/limit, address, email, phone, contact, bank name/account/IFSC/branch, is-predefined |
| `List of Units` | `unit` | name, symbol, original name, simple/compound, decimal places, base unit, additional unit, conversion |
| `List of Stock Groups` | `stock_group` | name, parent, GUID, alias |
| `List of Stock Categories` | `stock_category` | name, parent, GUID, alias |
| `List of Godowns` | `godown` | name, parent, GUID, alias |
| `List of Stock Items` | `stock_item` + `stock_opening` | name, parent group/category, base unit, alternate units, HSN/SAC, GST rate + type of supply, MRP, reorder level, batch-wise, serial-wise, opening quantity/rate/value, godown/batch-wise opening, standard cost/selling rate, alias, description |
| `List of Currencies` | `currency_master` | name, symbol, formal name, decimal places, base-currency flag |
| `List of Cost Centres` | `cost_centre` | name, parent, GUID |
| `List of Voucher Types` | `voucher_type` | name, base voucher type, parent, numbering prefix/suffix/start/padding, active flag, GUID |
| Stock-item standard selling price (`STANDARDPRICELIST.LIST`) | `price_list` + `price_list_line` | materialised as a "Standard Selling" price list; Tally's price-level collections are not exported |
| `Day Book` (all voucher types, period = books-from → today) | `voucher`, `voucher_line`, `voucher_stock_line`, `bill_allocation`, `voucher_tax_line`, `cost_centre_allocation` | GUID, type + sub-type, number, date, effective date, narration, reference, party ledger/name/GSTIN, place of supply, round-off, cancelled/optional/post-dated flags, ledger lines (Dr/Cr/amount/party/bill-wise/cost centre/tax rate/tax amount), inventory lines (item, qty, billed qty, rate, amount, discount, godown, batch, serial, HSN, GST rate), bill allocations (name/type/amount/due date/credit days), GST detail lines |
| Company object | `company` | legal/trade name, address, state, GSTIN, PAN, books-from, FY start, base currency (existing path) |

## Identity, idempotency, resume

* Every staged record has `source_key`: the Tally `GUID` where present, else a deterministic key
  (`entity:name` or `entity:voucherType:number:date`). `UNIQUE (job_id, entity, source_key)` makes uploading the same
  XML twice a no-op, and makes a killed-and-resumed job converge to the same final state.
* Staged payloads carry a SHA-256 `payload_hash`; a re-upload with an identical hash is skipped before parsing.
* Canonical rows are matched by `(company_id, tally_guid)` or `(company_id, lower(name))`; the importer updates instead
  of duplicating. Vouchers are matched by `(company_id, source_guid)` or `(company_id, voucher_type_name,
  voucher_number, date)`.
* Re-running the importer on a committed job produces zero new rows (asserted in `migration-idempotency.test.ts`).

## Reason codes (quarantine — never silent drops)

| Code | Meaning |
| --- | --- |
| `MISSING_NAME` | Record has no name/GUID and cannot be identified |
| `UNKNOWN_PARENT_GROUP` | Ledger/stock item parent not seen in the group set |
| `UNBALANCED_VOUCHER` | Debit total ≠ credit total after decimal normalisation |
| `UNKNOWN_LEDGER` | Voucher line references a ledger absent from the master set |
| `NO_LEDGER_LINES` | Voucher has no accounting entries |
| `NO_STOCK_ITEM` | Inventory line references an item absent from the master set |
| `INVALID_DATE` | Missing/unparseable voucher date |
| `DUPLICATE_SOURCE_KEY` | Two different payloads claim the same Tally GUID |
| `MISSING_AMOUNT` | Line has no parseable amount |
| `UNSUPPORTED_ENTITY` | Payload entity not in the contract |
| `MISSING_PARENT_UNIT` | Compound unit base/additional unit missing |
| `INVALID_NUMBER` | Numeric field not parseable as a decimal string |
| `MISSING_CURRENCY` | Currency reference absent from the currency set |
| `UNKNOWN_VOUCHER_TYPE` | Voucher type absent from the voucher-type set (imported as-is, flagged) |

Quarantined rows keep the full Tally payload and are listed in the Import Centre with the reason and a retry action.

## Control totals and reconciliation

1. `control:vouchers` — every staged voucher (including cancelled ones, which Tally still lists) vs the vouchers that
   reached the ledger. Any quarantined voucher therefore shows up here as a difference, so a job with quarantined rows
   never reads as "Balanced".
2. `control:debit` / `control:credit` — sum of `voucher_line.debit` / `.credit` computed from the source XML, compared
   with the same sums read back from the database. Cancelled vouchers and quarantined rows are excluded from both sides.
3. `ledger:<name>` — Tally's `CLOSINGBALANCE` (as reported by the bridge/export) vs our closing balance
   (`opening_balance` + all voucher movements). Every ledger must match to the paisa; mismatches are listed as
   exceptions with the difference.
4. `control:stock_lines` — inventory lines declared in the source vouchers vs `voucher_stock_line` rows
   (cancelled vouchers excluded). Quantity/value valuation tie-out is deferred until inventory valuation lands.

The Import Centre shows the counts and the tie-out table; "Balanced" is only shown when every control total matches.

## Not importable (honest gaps, shown in the UI)

| Tally data | Why | Status |
| --- | --- | --- |
| Payroll (employees, attendance, pay sheets) | No destination tables yet | UNRESOLVED — deferred, listed in the Import Centre |
| Bank reconciliation statements | Requires bank feed model | UNRESOLVED — deferred |
| Budgets | Not modelled | UNRESOLVED — deferred |
| Scenarios / memorandum / reversing journals | Voucher sub-types are imported as vouchers with `voucher_subtype` and `is_optional`; Tally's scenario overlays are not modelled | PARTIAL |
| Audit/edit log history | Tally's edit log is not in the XML export | NOT IMPORTABLE |
| Tally proprietary data folder (`*.900`, `*.tsf`) | Encrypted/undocumented | NOT IMPORTABLE |
| e-Invoice IRN, e-Way bill, attachments | Not exposed in XML masters/vouchers | NOT IMPORTABLE |
| TDS/TCS deducted lines | Imported as ledger lines and tax fields; no TDS entity yet | PARTIAL (Phase 3.7) |

## Guarantees asserted by tests

Run against Postgres as the `app` role (so `FORCE ROW LEVEL SECURITY` applies), in
`packages/kernel/src/__tests__/migration-import.test.ts`:

* Staging is idempotent: re-uploading the same bytes stages 0 rows and skips every record.
* Every master and every balanced, resolvable voucher lands in the kernel tables; counts are asserted per entity.
* A voucher with an unbalanced entry (`UNBALANCED_VOUCHER`) or an unknown ledger (`UNKNOWN_LEDGER`) is quarantined
  with a reason code and detail; no quarantined row ever has a null `reason_code`.
* Two-company isolation on every new table, plus a write aimed at another tenant is refused by `WITH CHECK`.
* Masters-only, then vouchers: a partial import resumes to the same final state; already-committed masters are not
  reprocessed.
* Import twice: totals and row counts are unchanged, and only records the user explicitly retried get re-attempted.
* Opening balances + voucher movements equal Tally's per-ledger closing balance to the paisa for all nine fixture ledgers.
* Source debit/credit totals equal the imported totals; cancelled vouchers are stored with `is_cancelled = true` and
  excluded from the money totals but still counted in `control:vouchers`.

## Verification status

| What | How | Status |
| --- | --- | --- |
| Tally bridge ↔ TallyPrime (company list, company profile, GSTIN) | Live TallyPrime instance, commit 99c4735 | Verified live |
| Parser, mapping, staging, commit, tie-out, resume, tenancy | Synthetic fixtures + Postgres test database | Verified (30 kernel tests) |
| Master/voucher export envelope | Live TallyPrime 5.x, 2026-10-28 | Fixed — TallyPrime rejects the Tally.ERP 9 `EXPORTDATA`/`REQUESTDESC` envelope with "Unknown Request"; now uses the documented `TALLYREQUEST=Export` + `TYPE=Collection|Data` + `ID` form (TallyHelp "Sample XML") |
| Full-company export → import against a live TallyPrime company | `go run ./cmd/dump` + the import test | NOT RUN — TallyPrime stopped responding after the rejected request (needs the machine's Tally window restarted); re-run `cmd/dump` then the live import once it answers |

The fixture company is synthetic; parity with a real Tally company's full voucher and inventory set is not claimed until
the last row above is recorded.
