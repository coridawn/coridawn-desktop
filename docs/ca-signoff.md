# CA/CMA Sign-off Log

This document tracks accounting rules, tax rates, statutory formats, vendor-behaviour claims and dates that need review before production approval.

Last updated: 2026-10-29 (AI research pass for P5). Owner: Indisoftpro engineering agent. A real human CA/CMA review is scheduled immediately before production launch (P16). Until then the agent proceeds on the AI-decision protocol below.

---

## 0. AI-decision protocol (how the agent proceeds before the human CA review)

The agent may build on an item once it is **AI-VERIFIED** under these rules. Nothing here is "CA-approved"; the launch gate in P16 stays blocked until a human reviews every AI-VERIFIED and ENGINEERING-VERIFIED item.

1. **Source grading.** Every entry carries a source grade:
   - **P** = primary (statute, rule, official notification, official government portal or official API/schema spec).
   - **V** = vendor documentation (Tally's own TallyHelp / Developer Reference), authoritative for _what Tally does_, not for what the law requires.
   - **S** = secondary (blogs, CA-firm articles, directories). Secondary sources alone never promote a statutory item to AI-VERIFIED; they need two or more concordant sources and a ticket to cross-check against a primary source (shown in the entry).
2. **Statuses.** UNRESOLVED -> AI-VERIFIED -> ENGINEERING-VERIFIED (tests exist and pass in CI, with the test file named) -> CA/CMA-REVIEWED (human, recorded with name and date) -> PRODUCTION-APPROVED (human, recorded).
3. **What the agent must never do**, whatever the status: invent rates, sections, thresholds, formats, dates; enable tax data for production (`prod_enabled` stays false until PRODUCTION-APPROVED); write "CA-approved" without a recorded review.
4. **UNRESOLVED means stop that item, not the phase.** Build everything that does not depend on it. If an UNRESOLVED item blocks a behaviour, ship the behaviour as disabled or as a warning, never as a silent guess.
5. **Product decisions are not statutory facts.** Where this log says DECISION, the agent has chosen a behaviour (usually safer than Tally's). A decision can be changed by the owner without a CA.
6. **Re-verification.** Vendor-doc entries expire after 90 days or on a TallyPrime major release; the agent re-reads the cited page before relying on it in a later phase and updates the access date.
7. **Entry template** for new items: ID, title, status, source grade, requirement, specification (verbatim facts, paraphrased), URLs with access date, implementation location, test file, open questions.

---

## 1. UNRESOLVED ITEMS

### UR-001 Proprietary desktop accounting formats (Busy, Vyapar, Zoho Books desktop, QuickBooks Desktop) and Tally's native data folder

- **Status**: UNRESOLVED
- **Requirement**: Native binary database/folder reading for non-cloud accounting systems.
- **Current status**: Proprietary storage structures are undocumented and unstable. Standard interchange formats (XML, Excel/CSV, ZIP) and the live Tally bridge are the supported alternatives. The UI and docs must say plainly that Tally's native data folder or backup cannot be read.
- **Re-open when**: a vendor publishes a documented import format.

### UR-002 Full list of TallyPrime's 24 predefined voucher types

- **Status**: UNRESOLVED (partially resolved, see CAS-005)
- **Requirement**: Complete, exact list and the accounting/inventory/order/payroll classification of the 24 predefined types.
- **Current status**: TallyHelp (Voucher Types page, updated 2026-09-22) states the count of 24 but the fetched page does not list them. Names confirmed from TallyHelp and Tally integration pages: see CAS-005. The remainder (job-work orders, material in/out, payroll, attendance and any others) are unverified.
- **Agent action in P5**: seed only the confirmed names; add the others after reading the in-app "List of Voucher Types" description in TallyHelp (Inventory and Payroll sections) or the Tally Developer Reference voucher-type enumeration. Until then they are not seeded.

### UR-003 GST registration types and special identifier formats on ledgers

- **Status**: UNRESOLVED (partially resolved, see CAS-006)
- **Requirement**: Exact enumeration of registration types (Regular, Composition, Unregistered/Consumer, Regular-SEZ, Deemed Export, Overseas, and any others) and formats for non-standard identifiers (UIN, TDS/TCS deductor IDs, NRTP, OIDAR).
- **Current status**: Tally documentation confirms Regular, Composition, Consumer/Unregistered and Regular-SEZ, and that Tally warns on formats it does not recognise but lets the user accept them. The full enumeration and the non-standard formats are not yet cited from a primary source.
- **DECISION until resolved**: store `gst_registration_type` as a constrained value limited to the confirmed ones plus `other`; for a GSTIN that fails the standard pattern show a warning with a recorded override (who, when, reason), never a hard block and never a silent accept.

### UR-004 Tax rates, HSN/SAC rate mapping, e-invoice/e-way bill thresholds

- **Status**: UNRESOLVED (scheduled for P9)
- **Requirement**: Effective-dated GST rates, HSN digit requirements by turnover, e-invoicing applicability threshold, e-way bill rules.
- **P5 scope**: masters may _store_ HSN/SAC codes and a taxability flag, but must not store or default any rate. Rate fields stay empty and `prod_enabled=false`.

### UR-005 Fiscal year, record retention and backup statutes

- **Status**: UNRESOLVED (citations to be added by P16, not blocking P5)
- **Requirement**: Primary-source citations for: Indian financial year 1 April to 31 March; retention period for books of account under the Companies Act; GST record retention; income-tax record rules.
- **P5 scope**: FY default of 1 April is already implemented; the agent adds primary citations (indiacode.nic.in / incometax.gov.in / cbic-gst.gov.in) when it next touches FY logic. Do not state a retention period anywhere in the product until cited.

### UR-006 Opening-balance difference handling

- **Status**: UNRESOLVED (engineering decision recorded below)
- **Requirement**: What happens when imported or entered opening balances do not net to zero.
- **DECISION**: the kernel never auto-plugs a difference. P5 shows an "Opening balances difference" banner with the amount and blocks "lock opening balances" until the difference is zero or the owner explicitly parks it in a visible suspense ledger. Imported data (from Tally) keeps the source difference visible in the tie-out report. This is a product rule, not a claim about Tally's behaviour.

---

## 2. AI-VERIFIED

### CAS-001 GSTIN structure, state-code consistency, PAN derivation and Mod-36 checksum

- **Status**: AI-VERIFIED (source grade S for the algorithm, P-pending; see caveat)
- **Requirement**: Validate GSTIN format, state code consistency, PAN derivation and checksum.
- **Specification**:
  - 15 characters, uppercase alphanumeric.
  - Characters 1-2: state/UT code. Accepted values: 01-38, 97 and 99 (see CAS-002). The earlier log entry listed only 01-38 and 97; 99 (centre jurisdiction/other countries category) appears in common validation patterns and must be accepted for GSTIN pattern checks. Confirm against the official e-invoice JSON schema in P9 (ticket P9-VERIFY-GSTIN-PATTERN).
  - Characters 3-12: PAN (5 letters, 4 digits, 1 letter).
  - Character 13: entity number for the PAN in that state, 1-9 then A-Z.
  - Character 14: literal `Z`.
  - Character 15: checksum.
  - Checksum: base-36 alphabet `0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ`. For each of the first 14 characters, `value = index in alphabet`; weight is 1 for even positions (0, 2, ...) and 2 for odd positions; `product = value * weight`; `term = floor(product / 36) + (product mod 36)`; `sum = total of terms`; `check = (36 - sum mod 36) mod 36`; character 15 must equal `alphabet[check]`.
- **Verification performed (2026-10-29)**: the algorithm was executed independently and reproduces the widely published sample `27AAPFU0939F1ZV` (check character V). This confirms the algorithm is the one in circulation; it does not prove the sample is an active registration.
- **Caveat (honest limit)**: gst.gov.in and cbic-gst.gov.in are portals, not a single published specification of the checksum. The algorithm is public and widely implemented, and Tally states that it validates GSTINs with a checksum (CAS-006), but the primary specification document has not been fetched. Ticket P9-VERIFY-GSTIN-PATTERN: cross-check the pattern and checksum against the official e-invoice schema and GST portal validation.
- **Test vectors (synthetic, computed with the algorithm; NOT real registrations)**:

| GSTIN                                                                             | Expected                                                     |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 27AAPFU0939F1ZV                                                                   | valid                                                        |
| 29AABCT1332L1ZA                                                                   | valid                                                        |
| 07AAACG0000A1ZU                                                                   | valid                                                        |
| 24AAACC1206D1ZM                                                                   | valid                                                        |
| 33AAAAA0000A1Z9                                                                   | valid                                                        |
| 27AAPFU0939F1ZX                                                                   | invalid (checksum)                                           |
| 27AAPFU0939F1AV                                                                   | invalid (char 14 not Z)                                      |
| 27AAPFU0939F1Z                                                                    | invalid (length 14)                                          |
| 27aapfu0939f1zv                                                                   | invalid (lowercase; normalise before validating, then valid) |
| 00AAPFU0939F1ZV, 39AAPFU0939F1ZV, 98AAPFU0939F1ZV                                 | invalid (state code)                                         |
| 27AAPFU0939F1ZV with PAN altered to violate the 5 letters/4 digits/1 letter shape | invalid (PAN)                                                |

- **Non-standard identifiers**: see UR-003 (warn with override, never silent).
- **Implementation**: `@indisoftpro/tax` (or the shared validation module); GSTIN-derived PAN and state code feed the ledger and onboarding forms.
- **Access date**: 2026-10-29. URLs: https://www.gst.gov.in/ , https://cbic-gst.gov.in/ , https://help.tallysolutions.com/docs/te9rel65/Tax_India/gst/creating_party_ledgers_for_gst.htm (Tally validates GSTIN with a checksum).

### CAS-002 GST state/UT code master

- **Status**: AI-VERIFIED (source grade S, multiple concordant sources; primary cross-check ticket P9-VERIFY-STATE-CODES)
- **Specification**: two-digit codes; Andhra Pradesh is 37 (28 is the pre-bifurcation code); Telangana 36; Ladakh 38; Jammu and Kashmir 01; Other Territory 97; code 26 covers the merged Dadra and Nagar Haveli and Daman and Diu (after the January 2020 merger); code 99 is used for centre jurisdiction/other-country contexts. Tally documents the Dadra and Nagar Haveli / Daman and Diu reorganisation and lets users view pre-reorganisation state and GSTIN, so legacy data exists in real books.
- **Seed table for the `gst_state` master** (agent seeds exactly this; any code missing or different from the GST portal state list is a bug to report, not to fix by guessing):

| Code | Name                                        | Active for new registrations                 |
| ---- | ------------------------------------------- | -------------------------------------------- |
| 01   | Jammu and Kashmir                           | yes                                          |
| 02   | Himachal Pradesh                            | yes                                          |
| 03   | Punjab                                      | yes                                          |
| 04   | Chandigarh                                  | yes                                          |
| 05   | Uttarakhand                                 | yes                                          |
| 06   | Haryana                                     | yes                                          |
| 07   | Delhi                                       | yes                                          |
| 08   | Rajasthan                                   | yes                                          |
| 09   | Uttar Pradesh                               | yes                                          |
| 10   | Bihar                                       | yes                                          |
| 11   | Sikkim                                      | yes                                          |
| 12   | Arunachal Pradesh                           | yes                                          |
| 13   | Nagaland                                    | yes                                          |
| 14   | Manipur                                     | yes                                          |
| 15   | Mizoram                                     | yes                                          |
| 16   | Tripura                                     | yes                                          |
| 17   | Meghalaya                                   | yes                                          |
| 18   | Assam                                       | yes                                          |
| 19   | West Bengal                                 | yes                                          |
| 20   | Jharkhand                                   | yes                                          |
| 21   | Odisha                                      | yes                                          |
| 22   | Chhattisgarh                                | yes                                          |
| 23   | Madhya Pradesh                              | yes                                          |
| 24   | Gujarat                                     | yes                                          |
| 25   | Daman and Diu (legacy)                      | no, accept on import with warning            |
| 26   | Dadra and Nagar Haveli and Daman and Diu    | yes                                          |
| 27   | Maharashtra                                 | yes                                          |
| 28   | Andhra Pradesh (legacy, before bifurcation) | no, accept on import with warning            |
| 29   | Karnataka                                   | yes                                          |
| 30   | Goa                                         | yes                                          |
| 31   | Lakshadweep                                 | yes                                          |
| 32   | Kerala                                      | yes                                          |
| 33   | Tamil Nadu                                  | yes                                          |
| 34   | Puducherry                                  | yes                                          |
| 35   | Andaman and Nicobar Islands                 | yes                                          |
| 36   | Telangana                                   | yes                                          |
| 37   | Andhra Pradesh                              | yes                                          |
| 38   | Ladakh                                      | yes                                          |
| 97   | Other Territory                             | yes (special)                                |
| 99   | Centre Jurisdiction / Other Country         | no for company state, valid in GSTIN pattern |

- **Rows 25, 28, 31, 04, 05 and the rest not named in the fetched sources** come from the agent-researcher's general knowledge plus the concordant lists; the P9 cross-check against the official GST portal state dropdown is mandatory before any GST return or e-invoice feature uses them.
- **Implementation**: `gst_state` reference table (global, read-only to tenants), searchable select in onboarding and ledger forms, intra-state versus inter-state decision in P9 uses code equality.
- **Access date**: 2026-10-29. Sources: https://mybillbook.in/blog/state-gst-codes/ , https://www.mastersindia.co/gst/list-of-state-code-under-gst/ , https://www.sahi.com/glossary/gst-state-codes , https://www.godrejcapital.com/media-blog/knowledge-centre/gst-state-code-list

### CAS-003 TallyPrime predefined account groups (the default chart of groups)

- **Status**: AI-VERIFIED (source grade V; Tally behaviour). Product decisions are listed separately and are marked DECISION.
- **Sources (accessed 2026-10-29)**:
  - https://help.tallysolutions.com/ledgers-and-groups-in-tallyprime/ (TallyPrime, last updated 2026-07-29 on the page)
  - https://help.tallysolutions.com/docs/te9rel49/02_CREATING_MASTERS_IN_TALLY/01_Accounts_Information/Ledgers_Groups/p.htm (Tally.ERP 9 table, identical list and parents)
- **Specification (Tally)**: 28 predefined groups: 15 primary, 13 subgroups. Of the 15 primary groups, 9 appear in the Balance Sheet (capital in nature) and 6 in the Profit and Loss account (revenue in nature). Users can create any number of primary groups and subgroups. Primary groups cannot be deleted. Tally recommends not renaming the default groups. Subgroups may be nested to any depth; ledgers sit at the lowest level.

| #   | Group                           | Kind    | Parent              | Statement       |
| --- | ------------------------------- | ------- | ------------------- | --------------- |
| 1   | Branch/Divisions                | Primary | none                | Balance Sheet   |
| 2   | Capital Account                 | Primary | none                | Balance Sheet   |
| 3   | Current Assets                  | Primary | none                | Balance Sheet   |
| 4   | Current Liabilities             | Primary | none                | Balance Sheet   |
| 5   | Direct Expenses                 | Primary | none                | Profit and Loss |
| 6   | Direct Incomes                  | Primary | none                | Profit and Loss |
| 7   | Fixed Assets                    | Primary | none                | Balance Sheet   |
| 8   | Indirect Expenses               | Primary | none                | Profit and Loss |
| 9   | Indirect Incomes                | Primary | none                | Profit and Loss |
| 10  | Investments                     | Primary | none                | Balance Sheet   |
| 11  | Loans (Liability)               | Primary | none                | Balance Sheet   |
| 12  | Misc. Expenses (ASSET)          | Primary | none                | Balance Sheet   |
| 13  | Purchase Accounts               | Primary | none                | Profit and Loss |
| 14  | Sales Accounts                  | Primary | none                | Profit and Loss |
| 15  | Suspense A/c                    | Primary | none                | Balance Sheet   |
| 16  | Bank Accounts                   | Sub     | Current Assets      | Balance Sheet   |
| 17  | Bank OD A/c (Bank OCC Accounts) | Sub     | Loans (Liability)   | Balance Sheet   |
| 18  | Cash-in-hand                    | Sub     | Current Assets      | Balance Sheet   |
| 19  | Deposits (Asset)                | Sub     | Current Assets      | Balance Sheet   |
| 20  | Duties & Taxes                  | Sub     | Current Liabilities | Balance Sheet   |
| 21  | Loans & Advances (Asset)        | Sub     | Current Assets      | Balance Sheet   |
| 22  | Provisions                      | Sub     | Current Liabilities | Balance Sheet   |
| 23  | Reserves & Surplus              | Sub     | Capital Account     | Balance Sheet   |
| 24  | Secured Loans                   | Sub     | Loans (Liability)   | Balance Sheet   |
| 25  | Stock-in-hand                   | Sub     | Current Assets      | Balance Sheet   |
| 26  | Sundry Creditors                | Sub     | Current Liabilities | Balance Sheet   |
| 27  | Sundry Debtors                  | Sub     | Current Assets      | Balance Sheet   |
| 28  | Unsecured Loans                 | Sub     | Loans (Liability)   | Balance Sheet   |

- **Tally semantics the agent must reproduce or consciously deviate from**:
  - Sundry Debtors and Sundry Creditors hold customers and suppliers (parties); Tally says not to create customer accounts under Sales Accounts.
  - Duties & Taxes holds GST and other tax ledgers; the balance can be a liability or, for advances, an asset.
  - Direct Incomes and Direct Expenses affect gross profit; trade income belongs in Sales Accounts; Purchase Accounts mirror Sales Accounts.
  - Bank OD A/c (Bank OCC) ledgers are overdraft/cash-credit style accounts; Tally prints them as a separate cash book.
  - Stock-in-hand balance: when accounts are integrated with inventory the closing stock value is derived from inventory and cannot be edited manually; when not integrated, only opening and closing balances can be edited and no vouchers can be passed for those ledgers.
  - Suspense A/c is on the Balance Sheet; expenses merely named "suspense" belong under Indirect Expenses.
  - Misc. Expenses (ASSET) exists mainly for Schedule VI style disclosure (preliminary/pre-operative expenses written off over time); the Profit and Loss balance is shown separately.
  - Branch/Divisions holds accounts of branches, divisions, affiliates; full branch books need a separate company.
  - Predefined ledgers: Cash (under Cash-in-hand) and Profit & Loss A/c (under primary, carries previous years' profit or loss). TallyHelp is internally inconsistent on whether Cash may be deleted (the text says predefined ledgers cannot be deleted; the table says Cash can be altered and deleted).
- **Derived engineering classification (not stated by Tally in this form)**: nature column for reports: Assets (Current Assets and its subgroups except Duties-related balances, Fixed Assets, Investments, Misc. Expenses (ASSET)); Liabilities (Capital Account, Reserves & Surplus, Current Liabilities and subgroups, Loans (Liability) and subgroups); Income (Sales Accounts, Direct Incomes, Indirect Incomes); Expense (Purchase Accounts, Direct Expenses, Indirect Expenses); Branch/Divisions and Suspense A/c are either-side (balance decides). "Trading section" membership (affects gross profit): Sales Accounts, Purchase Accounts, Direct Incomes, Direct Expenses, plus stock values. Mark `nature_source = derived` in the seed so a CA can review it.
- **DECISIONS (product, not Tally parity)**:
  1. Seed the 28 groups per company on creation with a stable immutable key (`reserved_key`, for example `current_assets`) separate from the display name. Reports and the kernel reference `reserved_key`, never the name. This avoids Tally's own warning about renamed defaults breaking classification, and keeps import mapping from Tally by name straightforward.
  2. Predefined groups: not deletable (matches Tally for primary; stricter for subgroups), parent immutable, `reserved_key` immutable, display name editable only for localisation labels (a separate `label_hi`/alias), not the canonical English name.
  3. User groups: unlimited depth with cycle prevention, parent chosen from any group, nature inherited from the parent chain, deletion blocked when it has children or ledgers.
  4. Predefined ledgers `Cash` and `Profit & Loss A/c` are created per company, not deletable, name alterable. (Resolves the TallyHelp inconsistency conservatively.)
  5. Group copy between companies is out of scope for P5.
- **Implementation**: `account_group` table in `@indisoftpro/db` with seed in the company-creation transaction; kernel validates ledger-to-group assignment; tests listed in the P5 entry gate.
- **Test requirement**: seed produces exactly 28 groups with the parents above; a Tally Prime XML export of a fresh company (synthetic fixture) maps to our groups with zero unmapped.

### CAS-004 TallyPrime ledger master behaviour used by P5

- **Status**: AI-VERIFIED (source grade V)
- **Sources (accessed 2026-10-29)**: https://help.tallysolutions.com/ledgers-and-groups-in-tallyprime/ ; https://help.tallysolutions.com/set-up-party-ledger/ (page updated 2026-10-12).
- **Specification (Tally)**:
  - Ledgers are the accounts where transactions are recorded; they can be created from the master menu, on the fly during voucher entry, or in bulk from the Chart of Accounts; they can be altered or deleted, with changes visible in an Edit Log.
  - Party ledgers sit under Sundry Debtors or Sundry Creditors. Bill-by-bill balance tracking is a company feature plus a per-ledger setting; each party can carry a default credit period and a "check for credit days during voucher entry" prompt.
  - Contact details on a party: contact name, phone, primary mobile, fax, e-mail, CC e-mail, website; multiple mobile numbers with names; a default WhatsApp number chosen from them.
  - Ledger contact details can be bulk-edited by group.
- **Fields the P5 ledger master stores** (agent builds exactly these; extra fields need a new log entry): name, alias, group (reserved or user), opening balance amount and Dr/Cr, `maintain_bill_by_bill`, `default_credit_period_days`, `check_credit_days`, party type (customer/supplier/both derived from group, editable), address block, state (FK to `gst_state`), PAN, GSTIN with registration type (UR-003 rules), contacts (multiple), default WhatsApp number, bank details (account holder, account number, IFSC, branch) for bank/party ledgers, `is_active`, created/updated metadata. Account numbers are sensitive: encrypt at rest, never log, never send to AI providers.
- **DECISION**: delete is soft-blocked whenever the ledger has any voucher, opening balance or reference; "inactivate" replaces delete in the UI.
- **Test requirement**: group assignment constraints, bill-by-bill flag only on debtor/creditor-nature groups unless explicitly enabled by the owner, credit period validation, delete-blocked-when-used.

### CAS-005 TallyPrime voucher types (master-level facts)

- **Status**: AI-VERIFIED for the facts below; the full list is UR-002.
- **Sources (accessed 2026-10-29)**: https://help.tallysolutions.com/voucher-types-tally/ (page updated 2026-09-22); https://help.tallysolutions.com/?p=149538 (Tally integration of inventory masters).
- **Specification (Tally)**:
  - 24 predefined voucher types; users create new types as children of a predefined type and the child inherits its behaviour.
  - Confirmed predefined names: Contra, Payment, Receipt, Journal, Sales, Purchase, Credit Note, Debit Note, Memorandum, Reversing Journal, Delivery Note, Receipt Note, Rejection In, Rejection Out, Stock Journal, Physical Stock, Purchase Order, Sales Order. Point-of-sale invoicing is a Sales-based voucher type with a POS setting.
  - Numbering methods: Automatic, Automatic (Manual Override), Manual, Multi-user Auto. Optional prefix/suffix, restart numbering, and a "prevent duplicate voucher numbers" setting for the override and multi-user methods.
  - Per-type options include: effective dates, allow zero-valued transactions, optional by default (not for Memorandum and Reversing Journal), narration per ledger, default accounting allocations, additional purchase costs, print/WhatsApp after saving, default print template, default bank, jurisdiction, declaration, terms and conditions, abbreviation (for example CN for Credit Note).
  - Voucher classes automate recurring entries per voucher type.
- **P5 scope (voucher type MASTER only; entry is P6)**: store the voucher type tree (predefined parent, user-defined children), abbreviation, numbering method, prefix/suffix, restart rule, optional-by-default, allow-zero-value, active flag. Print and WhatsApp options are stored as settings but do nothing until P11.
- **DECISION on numbering**: statutory invoice series for GST (Rule on serial numbers) is a P9 UNRESOLVED item (cite CGST Rules). Until then the kernel's gapless numbering is the only supported method for posted sales/purchase/credit/debit note vouchers; "Manual" is available only for non-invoice types; "Automatic (Manual Override)" with duplicate prevention is allowed for non-invoice types only.
- **Test requirement**: gapless allocation under 50 concurrent posts per series; restart on FY; duplicate prevention for manual numbers.

### CAS-006 Party GST registration types and GSTIN handling in Tally

- **Status**: AI-VERIFIED for the confirmed values; remainder UR-003.
- **Sources (accessed 2026-10-29)**: https://tallysolutions.com/gst/common-mistakes-to-avoid-in-gst-part-4/ ; https://help.tallysolutions.com/recipient-cannot-be-sez/ ; https://help.tallysolutions.com/docs/te9rel65/Tax_India/gst/creating_party_ledgers_for_gst.htm ; https://help.tallysolutions.com/gst-master-setup/india-gst-creating-party-ledgers-for-gst-tally/
- **Specification (Tally)**: registration type values include Regular, Composition, Consumer/Unregistered and Regular - SEZ (newer TallyPrime) with Deemed Export handled as a party type; GSTIN is entered for Regular and Composition parties; Tally validates GSTIN format with a checksum, warns if the format is unrecognised (for example a newly prescribed format), and lets the user accept it; Tally can fetch party details from the GST portal by GSTIN (we do not replicate this in P5; it needs an official API and credentials, P9 UNRESOLVED); a party whose GST registration is cancelled should be moved to Unregistered/Consumer.
- **DECISION**: P5 stores registration type and GSTIN but computes no tax. A cancelled or inactive GSTIN status field exists but is manual until the official taxpayer-search API is cited.
- **Test requirement**: GSTIN required for Regular/Composition/Regular-SEZ, forbidden or ignored for Consumer/Unregistered, warning-with-override audit entry for non-standard formats.

### CAS-007 TallyPrime inventory masters (units, stock groups, categories, items, godowns)

- **Status**: AI-VERIFIED (source grade V)
- **Sources (accessed 2026-10-29)**: https://help.tallysolutions.com/manage-stock-item-tally/ ; https://help.tallysolutions.com/stock-item-management-tally/ ; https://help.tallysolutions.com/?p=193517 (create and alter units) ; https://help.tallysolutions.com/?p=149538 (inventory masters XML) ; https://help.tallysolutions.com/ledgers-and-groups-in-tallyprime/ (stock-in-hand integration).
- **Specification (Tally)**:
  - Units: Simple (single measure such as pcs, kg, litre; with a number of decimal places); Compound (a conversion between two existing simple units, for example 1 Dozen = 12 Nos; compound units can be nested to any level; the name is generated from the base unit, the conversion and the second unit); Alternate (an extra unit on a stock item with a conversion factor to the item's base unit, for use in vouchers and reports).
  - Alteration rules: a compound unit can be altered only if no transaction uses it; once an alternate unit is set on a stock item it cannot be altered.
  - Stock group is optional; ungrouped items sit under an internal group called Primary. Stock category gives a second, independent classification (for example by price band). Reorder levels can be set for items, groups and categories. Cost tracking can be enabled for items and ledgers.
  - Godowns are locations; stock items are held per godown.
  - Stock-in-hand ledger integration with inventory: see CAS-003.
- **Fields the P5 stock master stores**: stock group (self-referencing tree, optional), stock category (tree, optional), unit (simple/compound), alternate unit with conversion, item name/alias/part number, HSN/SAC and taxability flag (no rates, UR-004), item type (goods/service), reorder level and minimum order quantity, batch flag, expiry flag, serial flag (behaviour in P8), opening quantity/rate/value per godown, godown tree, `is_active`.
- **DECISIONS**: (1) quantities are `numeric(18,4)` decimal strings, rates `numeric(18,4)`, values `numeric(18,2)`; never floats. (2) A unit used by any item or voucher is immutable except its display symbol. (3) Alternate units are immutable once set, matching Tally, to protect historical quantities. (4) Opening stock value must equal quantity times rate within rounding policy `round-half-up to 2 dp`, flagged if not. (5) Valuation method is a company-level setting stored now, applied in P8 (UR-004 style rule: list the supported methods in P8 with citations).
- **Test requirement**: compound/alternate conversion round-trips with exact decimals; blocked alteration when used; Tally unit XML fixture maps to our units (compound name ignored on import, as Tally ignores the NAME tag on compound units).

### CAS-008 Audit trail / edit log for books of account (design requirement for all masters and vouchers)

- **Status**: AI-VERIFIED (source grade S, concordant professional sources; primary text to be quoted by the human CA at P16)
- **Requirement**: Proviso to Rule 3(1) of the Companies (Accounts) Rules, 2014 (inserted by amendment notifications G.S.R. 205(E) of 24.03.2021, G.S.R. 247(E) of 01.04.2021 and G.S.R. 235(E) of 31.03.2022): for financial years commencing on or after 1 April 2023, a company using accounting software must use only software that records an audit trail of each and every transaction, creates an edit log of each change made in the books of account with the date of the change, and ensures the audit trail cannot be disabled. Rule 11(g) of the Companies (Audit and Auditors) Rules, 2014 requires the statutory auditor to report on it. ICAI guidance states that only changes to the books of account need the trail, not every change in the software.
- **Sources (accessed 2026-10-29)**: https://taxguru.in/company-law/demystifying-audit-trail-edit-log.html ; https://cajournal.icai.org/article-details/audit-trail-requirements-responsibilities ; https://www.taxscan.in/?p=262060 ; https://taxguru.in/?p=1078377
- **DECISION (conservative, applies from P5)**: every create/alter/delete/merge/inactivate on any master that can affect books (groups, ledgers, stock items, units, godowns, voucher types, cost centres, currencies, price lists) writes an append-only `audit_log` row in the same transaction with: company, user, UTC timestamp and local date, entity type and id, action, before/after JSON (sensitive fields redacted), request id, source (UI, API, import, AI draft approval). Rules: not disableable by any setting or role (including owner), no UPDATE/DELETE privileges for the application role (enforced by DB grants and a test), visible in an Edit Log report per company, exportable, retained as long as the books.
- **Test requirement**: audit row exists for each master mutation; application role cannot update or delete audit rows; disabling is impossible (no flag exists); import and bulk operations produce per-record rows.

### CAS-009 Electronic books: backup location and daily backup

- **Status**: AI-VERIFIED (source grade S, one concordant summary; primary text for the human CA)
- **Requirement**: Rule 3(5) of the Companies (Accounts) Rules, 2014, as amended with effect from 5 August 2022, requires companies keeping books in electronic form to maintain a back-up on a server physically located in India on a daily basis. (Source: summary table at https://taxguru.in/?p=1078377, accessed 2026-10-29.)
- **DECISION (hosting)**: production database, file storage (logos, uploads, import files) and backups must be in an India region. Record the chosen provider and region in `docs/NOTES.md` before P14; add a startup check that fails production boot if the configured DB region variable is not an India region. For development, any region is acceptable with synthetic data.
- **P5 relevance**: none functionally; recorded now so storage choices made in P5 (attachments, bulk import files) use the same bucket policy.

### CAS-010 Tally XML over HTTP (facts used by the R3 bridge and the P15 importer)

- **Status**: AI-VERIFIED (source grade V)
- **Sources (accessed 2026-10-29)**: https://help.tallysolutions.com/developer-reference/integration-capabilities/method-specific-integration/xml/ ; https://help.tallysolutions.com/developer-reference/introduction/integration-with-tallyprime/ ; https://help.tallysolutions.com/?p=149538
- **Specification (Tally)**: TallyPrime can act as an HTTP server that accepts an XML request and returns an XML response; the default port is 9000 (configurable); requests are HTTP POST with an XML body inside an envelope whose request type is Import, Export or Execute (export types: Data, Collection, Object, Function); `FETCHLIST` selects fields; an ODBC server can be enabled separately; file-based XML import from a Tally import directory is also supported. Unit creation XML for compound units ignores the NAME tag.
- **Secondary (S) notes, treat as guidance, not fact**: the interface is synchronous, has no webhooks, and the port should be firewalled to the integration host.
- **DECISIONS for our bridge**: bind outbound only; never expose Tally's port beyond localhost unless the owner configures it; the bridge reads only (Export) in R3/P15 and never writes to Tally; every request and response size-capped and logged without business data; connection errors map to typed user messages with the exact Tally setting to change.
- **Re-verify**: before P15, re-read the page for version differences (TallyPrime 7.x).

### CAS-011 Voucher Entry, Gapless Numbering, Period Locking & Bill Allocations (P6)

- **Status**: AI-VERIFIED (source grade V for Tally entry/shortcuts, P for CGST Rule 46 invoice consecutive numbering)
- **Sources (accessed 2026-10-29)**:
  - TallyPrime shortcuts & voucher types: https://help.tallysolutions.com/tally-prime/shortcut-keys-tally-prime/ ; https://help.tallysolutions.com/voucher-types-tally/
  - CGST Rules, 2017 Rule 46(b) (Tax invoice serial numbers): https://cbic-gst.gov.in/ (Consecutive serial number not exceeding sixteen characters, in one or multiple series, unique for a financial year).
  - Tally Bill-by-bill tracking: https://help.tallysolutions.com/set-up-party-ledger/
- **Specification**:
  - Voucher types: sales, purchase, receipt, payment, journal, contra, credit_note, debit_note, delivery_note, receipt_note, stock_journal, memorandum.
  - Numbering: gapless consecutive per series within company/type using row-level locking (`SELECT ... FOR UPDATE` on numbering sequence). Zero gaps under concurrent posting.
  - Period lock: transactions with date <= `locked_upto_date` must be rejected at draft creation and post time.
  - Bill allocation: four types (New Ref, Against Ref, Advance, On Account) tracking invoices and settlements.
  - Ledger effect: posted vouchers atomically update debitTotal/creditTotal and netBalance on account_balance table using exact 18,2 decimals. Optional and post-dated vouchers do not affect ledger balances until made regular / effective date reached.
- **DECISION**: Reversal creates a linked journal entry and flags original voucher as `reversed`; amending a posted voucher reverses the original and posts the replacement with audit trail links. Single-entry mode converts to canonical double-entry balanced lines prior to kernel persistence.

---

## 3. ENGINEERING-VERIFIED

None. (The agent moves CAS items here only after naming the passing CI test file and run date in the entry.)

## 4. CA/CMA-REVIEWED

None.

## 5. PRODUCTION-APPROVED

None.

---

## 6. P5 entry gate (the agent must complete and report these before writing any masters code)

Branch `p5-masters` exists and is clean. Do these in order on that branch, commit each, evidence in the session report. Anything not run is NOT RUN and blocks P5.

1. **Create the missing documents.** `docs/AUDIT.md` and `docs/PARITY.md` do not exist (agent's own report). Create both. AUDIT.md must list, for P0 to R3, each claim as VERIFIED (command output) or UNVERIFIED. If R0, R1 or R2 were not actually executed, say so and execute their gates now (tenancy concurrency test, redirect matrix, icon migration) before P5.
2. **Prove the tenancy fix.** Show the test file name and run output for: transaction-local `set_config(..., true)`; app DB role without superuser and without BYPASSRLS; `FORCE ROW LEVEL SECURITY` on every company table; the 50-parallel-transaction cross-company test run 20 times. If the earlier skipped cross-tenant test is still skipped, unskip it.
3. **Skipped tests.** The kernel has one skipped test (dump replay needs `TALLY_DUMP_DIR`). DECISION: acceptable as known gap KG-001 only if (a) it uses an explicit conditional skip, (b) a committed synthetic Tally dump fixture lets CI run the same code path with the environment variable pointing at it, and (c) it is recorded in `docs/known-gaps.md`. Otherwise it is a failed gate.
4. **Lint memory workaround.** `NODE_OPTIONS=--max-old-space-size=4096` is needed to lint. Record as tech debt in STATE.md with a likely cause (type-aware rules over the whole monorepo); not a P5 blocker.
5. **Seed data modules** (new, tested): `gst_state` per CAS-002; the 28 predefined groups per CAS-003 with `reserved_key`; predefined ledgers Cash and Profit & Loss A/c; confirmed voucher types per CAS-005; default units (Nos, Pcs, Kg, Gm, Ltr, Mtr, Box, Dozen as compound of 12 Nos) marked `seed_source = product_default` (these are product defaults, not Tally parity claims).
6. **Audit log hardening** per CAS-008: DB grants make `audit_log` insert-only for the app role; a test proves update/delete fails.
7. **GSTIN module** per CAS-001 with all test vectors above, wired into the onboarding form and the ledger form (single module, no copies).
8. **Re-run all gates** after the above: typecheck, lint, unit, integration, e2e route crawl; zero skipped except KG-001; zero Next dev-overlay issues; zero console errors.
9. **Update `docs/STATE.md`** with a single P5 section and move CAS items to ENGINEERING-VERIFIED only with the test file names.

## 7. Research backlog (cite before the phase that needs it; do not guess)

| Item                                                            | Needed by                                                  | Primary source to use                 |
| --------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------- |
| Official GST state code list and GSTIN/e-invoice schema pattern | P9 (ticket P9-VERIFY-STATE-CODES, P9-VERIFY-GSTIN-PATTERN) | GST portal, NIC e-invoice schema      |
| GST rates by HSN/SAC and effective dates                        | P9                                                         | CBIC notifications                    |
| E-invoice applicability threshold and cancellation window       | P9                                                         | CBIC notifications, IRP documentation |
| E-way bill rules and API                                        | P9                                                         | NIC e-way bill documentation          |
| Invoice serial-number rules under GST                           | P9 (before invoice numbering is declared compliant)        | CGST Rules                            |
| TDS/TCS sections and rates                                      | later phase                                                | Income-tax Act, CBDT                  |
| Inventory valuation methods used in India (accounting standard) | P8                                                         | ICAI AS 2 / Ind AS 2                  |
| Retention periods for books and GST records                     | P16                                                        | Companies Act s.128, CGST Act         |
| Financial year definition                                       | P16                                                        | Companies Act, Income-tax Act         |
| Rule 3(1) and 3(5) exact notification text                      | P16 (human CA)                                             | MCA gazette notifications             |

## 8. Change log of this file

- 2026-10-27: GSTIN checksum entry added (previous version).
- 2026-10-29: Added AI-decision protocol, source grading, CAS-002 to CAS-010, UR-002 to UR-006, P5 entry gate, research backlog. Corrected GSTIN state-code range (added 99), downgraded GSTIN source claims to reflect that the cited URLs are portals rather than a specification, added independently computed test vectors.

## 9. Lane E (GST + e-invoice) — engineering status, nothing approved

- **GST rates**: seeded 0% and 18% rows are `dev_placeholder = true` and `verified = false`; every screen and the summary banner says "Rates not verified" until a human flips it in /gst/rates. Rate values and effective dates must be checked against CBIC notifications before any filing claim. Source URLs stored per row.
- **E-invoice applicability threshold**: UNRESOLVED. Stored only as a manual owner setting (amount + source note) in /gst/settings; the app never infers the statutory threshold.
- **E-way bill threshold / rules**: UNRESOLVED. Same manual setting; mock provider only.
- **NIC e-invoice / e-way bill APIs**: UNRESOLVED. Schema, auth and IRN/QR response shapes are not implemented; `provider = "nic"` is a disabled skeleton.
- **Cancellation windows** (24h e-invoice, 24h e-way bill): not enforced — mock cancels locally at any time.
- **IRN + QR on PDF**: no PDF pipeline exists; the voucher detail page prints the browser view, which shows mock IRN and mock QR. Open item.
- Mock IRN/ack/QR are deterministic sandbox values, visibly marked MOCK; nothing is filed with any government system.

## 10. Lane F (automation + bank import) — engineering status, nothing approved

- **Reminder wording**: templates are owner-entered or the built-in plain-English text; each rule's wording must be approved once by the owner before any send. Nothing is auto-sent. `{invoice}`, `{amount}` and `{party}` are replaced from real book data; no statutory wording is claimed.
- **GST due-date notices**: not seeded. There is no official due-date table in the app; any GST reminder rule is owner-entered text and is not a filing or payment claim. UNRESOLVED which dates apply per state/return type.
- **Bank matching**: suggestions use exact amount, a ±14-day window and reference/party text. A match only becomes a draft entry after the owner confirms; nothing posts automatically. Matching is not a reconciliation certificate.
- **Recurring entries**: runs create a draft (or post if the owner explicitly chose that) through the kernel. The app never invents amounts, rates or dates; the schedule only repeats what the owner entered.
- **Job runner**: an authenticated endpoint with a shared secret or a verified QStash signature; no provider or secret is configured in docs. Dead runs are listed and retried by hand.
