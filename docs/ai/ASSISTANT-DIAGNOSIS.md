# Assistant Root-Cause Diagnosis (`docs/ai/ASSISTANT-DIAGNOSIS.md`)

This document traces the exact code paths responsible for the failures shown in `docs/reference/chatbot/ours-before.png` before any rebuild code is written.

---

## 1. Why the Gemini Model Was Never Reached (Canned `"Books engine"` Replies)

Every assistant request followed a four-stage trap that guaranteed the LLM was either never called or its prose was discarded:

### Stage A — Worktree Environment & Consent Gate (`apps/app/src/lib/ai-context.ts:62–109`)

1. `askForTenant()` read `const config = await configStore.get(scope)` from `company_ai_config` and checked:
   ```ts
   if (config.hostedEnabled && config.consentAt && config.consentBy && key)
   ```
2. On the seeded demo company (`d08c7289-ad82-490b-892a-8c0ec3923726`), `company_ai_config` had no row (so `hostedEnabled` defaulted to `false` and `consentAt` was `null`). Furthermore, `D:\wt-ui\apps\app\.env` did not initially have `GEMINI_API_KEY`, `NVIDIA_API_KEY`, or `OPENROUTER_API_KEY` synced from the main repo `.env`.
3. Consequently, `hostedConsent` was always `false`, and `assistantProvider()` (`apps/app/src/lib/ai-context.ts:68`) immediately executed:
   ```ts
   if (!input.hostedConsent) return ruleProvider();
   ```

### Stage B — `hostedProvider` Was Only a JSON Tool-Selector, Never a Prose Generator (`packages/ai/src/provider.ts:64–99`)

Even when `hostedProvider` was invoked, its `plan()` method sent `{ contents: [{ role: "user", parts: [{ text: request.question }] }] }` with `responseMimeType: "application/json"` and **zero tool definitions or system instructions**, expecting the model to guess internal `ToolPlan` JSON schemas from thin air. When `plansFrom(JSON.parse(text))` returned `null` (because the model did not know our internal tool names), `ask()` (`packages/services/src/ai/answer.ts:252–256`) fell straight back to the regex intent router `matchQuestion()`.

### Stage C — Regex Intent Router Refused Greetings & Small Talk (`packages/ai/src/intent.ts:254–697` & `packages/services/src/ai/answer.ts:258–267`)

When the user typed `"Hi"`:

1. `matchQuestion("Hi", ...)` ran through keyword regexes (`has(q, "sales")`, `has(q, "stock")`, etc.), matched nothing, and returned `null`.
2. `ask()` (`packages/services/src/ai/answer.ts:258–262`) saw `!plans || plans.length === 0` and returned a hard-coded refusal card:
   ```ts
   const baseRefusal = refusedEnvelope(
     "I can only answer from your books. Try asking about sales, who owes you, stock, or a party.",
     chips,
   );
   ```

### Stage D — Canned `TOOL_TEMPLATES` Replaced Any Model Synthesis (`packages/services/src/ai/answer.ts:357–377` & `packages/ai/src/templates.ts:7–65`)

Even when tools succeeded, `ask()` never sent tool outputs back to an LLM to write a natural, helpful answer. Instead, `skeletonsFor(capped)` (`packages/services/src/ai/answer.ts:221–226`) concatenated one-line static strings from `TOOL_TEMPLATES` (`packages/ai/src/templates.ts`), substituted `{f_*}` slots via `renderAnswer()`, and stamped `envelope.mode = provider.id` (`"rule"`), which `AnswerCard` (`apps/app/src/modules/ai/answer-card.tsx:821–823`) rendered as the `"Books engine"` badge alongside `"I understood this as"` debug chips (`answer-card.tsx:213–225`).

---

## 2. Reproduction & Root Cause of the Wrong `"0 items"` Stock Answer

### Reproduction on Demo Company (`d08c7289-ad82-490b-892a-8c0ec3923726`)

Running `valuation.listStockValues()` and `valuation.getLowStock()` against the demo company database produces:

```json
{
  "companyId": "d08c7289-ad82-490b-892a-8c0ec3923726",
  "totalItems": 40,
  "lowStockReturnedByGetLowStock": 0,
  "itemsWithReorderLevel": 0,
  "zeroStockCount": 40,
  "negativeStockCount": 0,
  "positiveStockCount": 0,
  "sampleZeroStock": [
    "Aluminium Bearing",
    "Aluminium Bracket",
    "Aluminium Coupling",
    "Aluminium Filter",
    "Aluminium Gasket"
  ]
}
```

### Why the Assistant Answered `"0 items are at or below their reorder level: nothing."`

1. In `packages/ai/src/intent.ts:539`, `"Which items are low in stock?"` matched `has(q, "low", "reorder", "running out", "short")` and planned `{ tool: "get_low_stock", input: {} }`.
2. In `packages/services/src/stock/valuation.ts:297–300`, `getLowStock()` filtered items with:
   ```ts
   return values.filter((row) => row.reorderLevel !== null && row.isLowStock);
   ```
   where `isLowStock` (`valuation.ts:211–212`) is `reorderLevel !== null && qty.lte(new Decimal(row.reorder_level ?? "0"))`.
3. Because **none of the 40 items in the demo company have a `reorder_level` configured** (`itemsWithReorderLevel === 0`), `getLowStock()` returned `[]` (`0` rows), completely ignoring the fact that **all 40 active items have `0.0000` quantity in hand (out of stock)**.
4. `executor.ts:394–417` then returned `f_count = 0` and `f_names = "nothing"`, and `TOOL_TEMPLATES.get_low_stock` (`packages/ai/src/templates.ts:25–26`) formatted:
   > `"0 items are at or below their reorder level: nothing."`

### Required Fix (R3 & AC-02)

- Upgrade `get_stock_position` / `get_low_stock` in `packages/services/src/ai/executor.ts` so it inspects:
  1. `totalItems` (`40`),
  2. `reorderConfiguredCount` (`0`),
  3. `belowReorderItems` (`0`),
  4. `outOfStockItems` (`qty === 0`, `40` items on demo company),
  5. `negativeStockItems` (`qty < 0`).
- When `reorderConfiguredCount === 0` (or when `outOfStockItems.length > 0`), the tool returns:
  - Explicit facts stating that **no reorder levels are configured** (`reorderConfiguredCount: 0`) and that **40 items are currently out of stock (0 quantity)**,
  - An interactive `DataTable` block listing the out-of-stock items (`Item`, `In stock`, `Reorder level`, `Stock value`, with row links to `/items/<id>`),
  - A structured action card `"Set reorder levels"` linking to `/items?filter=zero_stock` / `/stock` so the user can configure reorder thresholds.

---

## 3. Audit of Raw ISO Dates, Off-By-One FY Period Labels, and Leaked Page Titles

| Defect Category                                                           | File & Line                                                              | What Happened                                                                                                                                                                                                                                      | Fix                                                                                                                                                                                                                                                                                                                                  |
| :------------------------------------------------------------------------ | :----------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **UTC Off-By-One FY Dates (`2026-03-31 to 2027-03-30`)**                  | `apps/app/src/lib/ai-context.ts:40–48`                                   | `new Date(year, 3, 1).toISOString().slice(0, 10)` converted local IST midnight (`2026-04-01T00:00:00+05:30`) to UTC (`2026-03-31T18:30:00.000Z`), slicing `"2026-03-31"` instead of `"2026-04-01"` and `"2027-03-30"` instead of `"2027-03-31"`.   | Format local calendar year/month/day directly (`${year}-04-01` and `${year + 1}-03-31`) without `.toISOString()` UTC shift.                                                                                                                                                                                                          |
| **Raw ISO Dates Rendered in Sources Footer**                              | `apps/app/src/modules/ai/answer-card.tsx:739–741`                        | Rendered `source.from` and `source.to` directly as `${source.report} (${source.from} to ${source.to})`, exposing `YYYY-MM-DD` strings in the UI.                                                                                                   | Format all dates and ranges via a dedicated `formatIndianPeriod(from, to)` helper: `01/04/2026–31/03/2027` becomes `"FY 2026-27 (01/04/2026 to 31/03/2027)"` or `"dd/mm/yyyy"`, never `YYYY-MM-DD`.                                                                                                                                  |
| **Raw ISO Dates in Executor Facts & Tables**                              | `packages/services/src/ai/executor.ts` (lines 498–515, 760–810, 910–940) | Voucher dates (`row.date`) and due dates (`row.dueDate`) were inserted into `Fact` cells as raw `YYYY-MM-DD` strings.                                                                                                                              | Convert every date fact and table cell to `dd/mm/yyyy` (`formatDateDdMmYyyy`) before returning tool results, and sanitise any residual `YYYY-MM-DD` in prose/markdown to `dd/mm/yyyy`.                                                                                                                                               |
| **Leaked Static Page Title as Panel Header (`"Add your first item"`)**    | `apps/app/src/components/shell/ai-panel.tsx:45–68, 258`                  | `resolveContextGuide(pathname)` returned `title: "Add your first item"` whenever `pathname.startsWith("/items")`, and line 258 rendered `{guide.title}` as the permanent panel header even during an active conversation about stock or greetings. | Panel header displays the **conversation title** (auto-generated from the first user message via the fast model, or `"New conversation"` / `ASSISTANT_NAME` before the first message). The current page/entity (`"Page: Items"`) is shown as a removable **context chip** inside the composer (R8), never as the conversation title. |
| **Card-Wrapped Replies with `"I understood this as"` & `"Books engine"`** | `apps/app/src/modules/ai/answer-card.tsx:213–225, 605–612, 821–823`      | Wrapped every assistant message in a heavy bordered card with `"I understood this as"` chips and `"Books engine"` badge.                                                                                                                           | Remove `"I understood this as"` and `"Books engine"` completely. Render user messages as right-aligned grey pills and assistant replies as clean left-aligned plain text with collapsible `Thought`, collapsible left-ruled step tree, collapsible monospace query header above data cards, and subtle icon action bar below.        |
