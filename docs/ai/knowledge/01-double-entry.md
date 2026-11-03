# Double-Entry Bookkeeping & Indian Books (`docs/ai/knowledge/01-double-entry.md`)

- **Core Principle**: Every posted financial entry in Indisoftpro records equal total Debits (`Dr`) and Credits (`Cr`) across two or more accounts (`SUM(debit) = SUM(credit)`).
- **Account Natures**:
  - **Assets** (Cash, Bank Accounts, Sundry Debtors, Stock-in-Hand): Debit increases balance; Credit decreases balance.
  - **Liabilities** (Sundry Creditors, Duties & Taxes, Loans): Credit increases balance; Debit decreases balance.
  - **Income / Revenue** (Sales Accounts, Direct Incomes): Credit increases balance.
  - **Expenses** (Purchase Accounts, Indirect Expenses): Debit increases balance.
- **Draft vs Posted Entries**:
  - Draft entries (`status = 'draft'`) do not affect ledger balances, trial balance, or GST returns until reviewed and posted by an authorised user.
  - Cancelled entries are reversed via an offsetting entry (`status = 'reversed'`) to preserve an immutable audit trail.
- **Financial Year**: In India, the statutory financial year runs from **1 April to 31 March** (Section 2(41) of the Companies Act, 2013 & Section 3 of the Income-tax Act, 1961).
