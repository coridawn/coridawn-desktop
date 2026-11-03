# UI Copy Rules & Banned-Word Dictionary (`U7` / `M3`)

Used by `pnpm ui:lint` (`M1`–`M3`) to check visible UI text across all routes (including `/dev/ui`, `/sign-in`, and `/onboarding`).

```json
{
  "bannedWords": [
    "ledger",
    "ledgers",
    "voucher",
    "vouchers",
    "narration",
    "kernel",
    "decimal",
    "float",
    "tenant",
    "rls",
    "idempotent",
    "job",
    "sweep",
    "run history",
    "preview",
    "coming soon",
    "later phase",
    "vyapar",
    "tally",
    "tallyprime",
    "tally prime",
    "busy",
    "zoho",
    "posthog",
    "shopify",
    "sidekick",
    "erpnext",
    "quickbooks"
  ],
  "bannedCaseSensitiveTokens": [
    "Soon",
    "Bdl",
    "Brl",
    "Cft",
    "Mlt",
    "Unt",
    "this_month",
    "last_month",
    "this_quarter",
    "this_year",
    "custom_range"
  ],
  "bannedPatterns": [
    "\\b[a-z]+_[a-z]+\\b"
  ],
  "preferredReplacements": {
    "ledger": "account / account history",
    "voucher": "entry",
    "narration": "description / notes",
    "receivables": "Customers owe you",
    "payables": "You owe suppliers",
    "receipt": "Money in",
    "payment": "Money out",
    "journal": "Adjustment",
    "profit and loss": "Did I make money?",
    "recurring entry": "Repeat an entry",
    "job / sweep / run history": "Recipes / Waiting for you / History",
    "sidekick": "Assistant"
  }
}
```
