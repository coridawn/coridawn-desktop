# Indisoftpro AI Catalogue

This document catalogs all AI-powered features, their prompts, models, and evaluation criteria.

---

## 1. AI Provider Architecture

- **Provider:** Vercel AI SDK with `AiProvider` wrapper
- **Model:** Google Gemini (configurable per feature)
- **Location:** `packages/ai/` (to be created)
- **Streaming:** All responses streamed via `useChat` / `streamText`
- **Rate limiting:** QStash-backed per-company quotas

---

## 2. Feature Catalogue

### 2.1 Onboarding Assistant

- **Trigger:** R3 onboarding wizard step
- **Input:** User answers (business type, size, industry, existing software)
- **Output:** Suggested chart of accounts, tax config, number series
- **Model:** Gemini 1.5 Flash
- **Prompt template:** `prompts/onboarding-assistant.md`
- **Evaluation:** CA review of suggested CoA for 10 business types

### 2.2 Voucher Draft from Narrative

- **Trigger:** "Create draft" in voucher entry, or AI panel
- **Input:** Free text ("Sold 100 pcs to Sharma Traders at 500 each plus 18% GST")
- **Output:** Voucher draft (party, items, tax, amounts) with confidence score
- **Model:** Gemini 1.5 Pro
- **Prompt template:** `prompts/voucher-draft.md`
- **Guardrails:** Never posts, only creates DRAFT; amounts validated by kernel
- **Evaluation:** 200 test narratives → 95% field accuracy, 100% balanced entries

### 2.3 Party Enrichment

- **Trigger:** Party create/edit, or "Enrich" action
- **Input:** GSTIN, PAN, or company name
- **Output:** Legal name, address, state code, constitution, business type
- **Model:** Gemini 1.5 Flash + MCA API (when available)
- **Prompt template:** `prompts/party-enrichment.md`
- **Evaluation:** 500 known GSTINs → 90% match on legal name/address

### 2.4 Smart Categorization (Items/Accounts)

- **Trigger:** Item/Account create, or bulk "Categorize" action
- **Input:** Name, description, HSN/SAC (for items)
- **Output:** Suggested group/category with confidence
- **Model:** Gemini 1.5 Flash
- **Prompt template:** `prompts/smart-categorization.md`
- **Evaluation:** 1000 items → 85% correct group, 95% correct tax rate

### 2.5 Reconciliation Suggestions

- **Trigger:** Bank reconciliation screen, "Suggest matches"
- **Input:** Unreconciled bank lines + open invoices/bills
- **Output:** Ranked match suggestions with reasoning
- **Model:** Gemini 1.5 Pro
- **Prompt template:** `prompts/reconciliation.md`
- **Evaluation:** 100 bank statements → 80% correct auto-match, 0 false posts

### 2.6 Anomaly Detection

- **Trigger:** Period close, "Run anomaly check"
- **Input:** Voucher data for period (amounts, parties, accounts, dates)
- **Output:** Flagged entries with reason (round numbers, weekend posts, duplicate refs, etc.)
- **Model:** Gemini 1.5 Pro
- **Prompt template:** `prompts/anomaly-detection.md`
- **Evaluation:** Injected anomalies in test data → 90% recall, <5% false positive

### 2.7 Natural Language Filter (Query Kit)

- **Trigger:** DataGrid filter bar, "Ask AI"
- **Input:** "Show sales invoices > 1 lakh for March from Maharashtra parties"
- **Output:** QueryKit AST (filter + sort + columns)
- **Model:** Gemini 1.5 Flash
- **Prompt template:** `prompts/nl-filter.md`
- **Evaluation:** 200 NL queries → 95% syntactically valid, 85% semantically correct

### 2.8 Report Narrative

- **Trigger:** Report view, "Generate summary"
- **Input:** Report data (rows, totals, trends)
- **Output:** 3-paragraph executive summary in English
- **Model:** Gemini 1.5 Flash
- **Prompt template:** `prompts/report-narrative.md`
- **Evaluation:** CA review of 20 report types → "usable without editing" ≥ 80%

### 2.9 Tax Return Assistant

- **Trigger:** GSTR-1/3B preparation
- **Input:** B2B, B2C, CDNR, EXP, HSN summary data
- **Output:** Section-wise validation errors, missing docs checklist, draft JSON
- **Model:** Gemini 1.5 Pro
- **Prompt template:** `prompts/tax-return.md`
- **Evaluation:** 50 real returns → 0 missed mandatory fields, 90% error detection

---

## 3. Prompt Management

### 3.1 Structure

```
packages/ai/
├── prompts/
│   ├── onboarding-assistant.md
│   ├── voucher-draft.md
│   ├── party-enrichment.md
│   ├── smart-categorization.md
│   ├── reconciliation.md
│   ├── anomaly-detection.md
│   ├── nl-filter.md
│   ├── report-narrative.md
│   └── tax-return.md
├── schemas/
│   ├── voucher-draft.zod.ts
│   ├── party-enrichment.zod.ts
│   └── ...
├── eval/
│   ├── datasets/
│   │   ├── onboarding-10-cases.json
│   │   ├── voucher-draft-200.json
│   │   └── ...
│   └── run-eval.ts
├── AiProvider.tsx
└── index.ts
```

### 3.2 Prompt Template Format

```markdown
---
feature: voucher-draft
model: gemini-1.5-pro
temperature: 0.1
maxTokens: 4096
system: |
  You are an expert Indian accountant. Convert narratives to balanced voucher drafts.
  Never post. Only output JSON matching the schema.
  Use decimal strings for all amounts.
  GST rates: 0, 5, 12, 18, 28. CESS where applicable.
---

{{#if fewShot}}
### Examples
{{#each examples}}
**Input:** {{input}}
**Output:** {{output}}
{{/each}}
{{/if}}

### Task
{{input}}
```

### 3.3 Output Schemas (Zod)

```typescript
// packages/ai/schemas/voucher-draft.zod.ts
import { z } from "zod";

export const VoucherDraftSchema = z.object({
  voucherType: z.enum([
    "sales",
    "purchase",
    "receipt",
    "payment",
    "journal",
    "credit-note",
    "debit-note",
  ]),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), // ISO
  partyId: z.string().uuid().nullable(),
  partyName: z.string().optional(), // if new party
  lines: z
    .array(
      z.object({
        accountId: z.string().uuid(),
        debit: z.string().optional(), // decimal string
        credit: z.string().optional(),
        narration: z.string().optional(),
      }),
    )
    .min(2),
  taxLines: z
    .array(
      z.object({
        taxId: z.string().uuid(),
        base: z.string(),
        rate: z.number(),
        amount: z.string(),
      }),
    )
    .optional(),
  confidence: z.number().min(0).max(1),
  warnings: z.array(z.string()).optional(),
});

export type VoucherDraft = z.infer<typeof VoucherDraftSchema>;
```

---

## 4. Evaluation Framework

### 4.1 Metrics per Feature

| Feature              | Primary Metric         | Target          |
| -------------------- | ---------------------- | --------------- |
| Voucher Draft        | Field accuracy         | ≥ 95%           |
| Party Enrichment     | Legal name match       | ≥ 90%           |
| Smart Categorization | Group accuracy         | ≥ 85%           |
| Reconciliation       | Correct match rate     | ≥ 80%           |
| Anomaly Detection    | Recall / Precision     | ≥ 90% / ≤ 5% FP |
| NL Filter            | Semantic accuracy      | ≥ 85%           |
| Report Narrative     | "Usable" rating        | ≥ 80%           |
| Tax Return           | Mandatory field recall | 100%            |

### 4.2 Running Evaluations

```bash
# Run all evaluations
pnpm --filter @indisoftpro/ai eval:all

# Run single feature
pnpm --filter @indisoftpro/ai eval:voucher-draft

# Update golden datasets (after CA review)
pnpm --filter @indisoftpro/ai eval:update-golden
```

### 4.3 CI Integration

- Run on PR for changed prompts/schemas
- Block merge if primary metric drops >2%
- Nightly full eval with drift detection

---

## 5. Guardrails & Safety

### 5.1 Universal Rules

- **No writes:** AI never mutates data; only creates drafts/suggestions
- **Validation:** All outputs validated by Zod schema + kernel rules
- **Human in loop:** User must review and confirm every AI output
- **Audit:** All AI interactions logged with input/output/hash
- **Quota:** Per-company daily/monthly limits via QStash

### 5.2 Feature-Specific

- **Voucher Draft:** Kernel validates balanced entry, valid accounts, tax rates
- **Party Enrichment:** MCA/GST portal verification before save
- **Tax Return:** Schema validation against GSTN XSD

---

## 6. Adding a New AI Feature

1. Create prompt in `packages/ai/prompts/<feature>.md`
2. Create output schema in `packages/ai/schemas/<feature>.zod.ts`
3. Add eval dataset in `packages/ai/eval/datasets/<feature>.json`
4. Implement in `packages/ai/src/features/<feature>.ts`
5. Add to `AiProvider` and export from `packages/ai/index.ts`
6. Wire into UI (button, panel, command palette action)
7. Add to this catalogue
8. Run evaluation, get CA sign-off for accounting features
9. Document in `docs/ca-signoff.md` if accounting-critical

---

## 7. Cost Tracking

| Feature              | Est. tokens/call | Est. calls/day/company | Monthly cost (100 companies) |
| -------------------- | ---------------- | ---------------------- | ---------------------------- |
| Voucher Draft        | 2,000            | 50                     | ~$150                        |
| Party Enrichment     | 1,500            | 20                     | ~$30                         |
| Smart Categorization | 1,000            | 100                    | ~$100                        |
| Reconciliation       | 3,000            | 10                     | ~$90                         |
| Anomaly Detection    | 5,000            | 2                      | ~$100                        |
| NL Filter            | 800              | 200                    | ~$160                        |
| Report Narrative     | 1,500            | 30                     | ~$45                         |
| Tax Return           | 8,000            | 5                      | ~$400                        |

_Estimates at Gemini 1.5 Flash/Pro pricing. Actuals tracked in billing dashboard._

---

## 8. Status Tracker

| Feature              | Spec | Prompt | Schema | Eval | UI  | CA Review | Prod |
| -------------------- | ---- | ------ | ------ | ---- | --- | --------- | ---- |
| Onboarding Assistant | ✅   | ⏳     | ⏳     | ⏳   | ⏳  | N/A       | ⏳   |
| Voucher Draft        | ✅   | ⏳     | ⏳     | ⏳   | ⏳  | Required  | ⏳   |
| Party Enrichment     | ✅   | ⏳     | ⏳     | ⏳   | ⏳  | Optional  | ⏳   |
| Smart Categorization | ✅   | ⏳     | ⏳     | ⏳   | ⏳  | N/A       | ⏳   |
| Reconciliation       | ✅   | ⏳     | ⏳     | ⏳   | ⏳  | N/A       | ⏳   |
| Anomaly Detection    | ✅   | ⏳     | ⏳     | ⏳   | ⏳  | N/A       | ⏳   |
| NL Filter            | ✅   | ⏳     | ⏳     | ⏳   | ⏳  | N/A       | ⏳   |
| Report Narrative     | ✅   | ⏳     | ⏳     | ⏳   | ⏳  | Optional  | ⏳   |
| Tax Return           | ✅   | ⏳     | ⏳     | ⏳   | ⏳  | Required  | ⏳   |

**Legend:** ✅ Done, ⏳ In Progress, ⬜ Not Started, N/A Not Required
