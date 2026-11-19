# Static Text Allowlist (`docs/assistant/STATIC_TEXT_ALLOWLIST.md`)

This document defines the strict inventory of permitted static strings in the Indisoftpro AI assistant UI. All user-facing explanations, answers, advice, recommendations, summaries, and follow-ups MUST be dynamically generated from tenant accounting data and the autonomous agent loop.

---

## 1. Allowed Static UI Strings

| String                                                                      | Location                                  | Purpose                                                                |
| :-------------------------------------------------------------------------- | :---------------------------------------- | :--------------------------------------------------------------------- |
| `"Munshi"`                                                                  | Panel Header, Assistant identity, Persona | The assistant's persona name and brand mark.                           |
| `"Ask Munshi…"`                                                             | Composer textarea placeholder             | Invites input in Sidekick style without prescribing answers.           |
| `"This business"` / `"All businesses"`                                      | Composer scope pill                       | Lets user toggle company scope.                                        |
| `"Thinking…"` / `"Tallying accounts…"` / `"Checking GST schedules…"` / etc. | Working status rotator                    | Transient spinner labels during multi-step tool calls.                 |
| `"Thought for N sec"`                                                       | Reasoning collapse row                    | Duration summary matching Sidekick thought specification.              |
| `"Working on it"`                                                           | Shimmer line                              | Temporary active indicator while executing tools.                      |
| `"To-dos"` / `"0/5"`                                                        | Plan card header                          | Sidekick multi-step plan header and completion ratio.                  |
| `"Copy"` / `"Copied!"`                                                      | Reaction action tooltip                   | Action to copy prose to clipboard.                                     |
| `"Helpful"`                                                                 | Reaction action tooltip                   | Positive feedback sentiment button.                                    |
| `"Not helpful"`                                                             | Reaction action tooltip                   | Negative feedback sentiment button.                                    |
| `"New chat"`                                                                | Header action tooltip                     | Clears turn state and starts fresh conversation.                       |
| `"Full page assistant"`                                                     | Header action tooltip                     | Expands docked panel to `/assistant`.                                  |
| `"Close (Ctrl+J)"`                                                          | Header action tooltip                     | Closes the docked assistant panel.                                     |
| `"Drop invoice or bill here"`                                               | Drag-and-drop overlay                     | User drag affordance for file attachment.                              |
| `"Images or PDF up to 10MB to scan and create purchase draft"`              | Drag-and-drop subtitle                    | Technical upload constraints.                                          |
| `"Ask Munshi anything about your books, sales, GST, or inventory."`         | Empty state placeholder                   | Quiet, neutral caption under idle mascot before any prompt is entered. |

---

## 2. Strictly Prohibited Static Text (Disallowed & Removed)

1. **Route-Specific Canned Greetings**:
   - `if (pathname.startsWith("/items"))` intro text: _"Your item catalogue powers GST invoices..."_ — **REMOVED**.
   - `if (pathname.startsWith("/vouchers"))` intro text: _"Every sales invoice, purchase bill..."_ — **REMOVED**.
   - General intro text: _"I read your actual accounting records..."_ — **REMOVED**.

2. **Canned Bulleted Guidance Lists**:
   - Fixed bullets like _"Add item: Create an item manually..."_, _"Import: Bring in an existing item list..."_, _"Units & batches: Set alternate unit conversions..."_ — **REMOVED**.

3. **Repetitive Suggestion Trios**:
   - Unconditional hardcoded suggestions like `["Show my sales for this FY", "Who owes me money?", "Which items are low in stock?"]` under every answer — **REMOVED**.

4. **Underlying Infrastructure or Model Names**:
   - Any mention of Google, Gemini, NVIDIA, Nemotron, OpenAI, ChatGPT, Claude, Anthropic, Llama, Meta, Mistral, Sidekick — **PROHIBITED & REGEX-BLOCKED**.

5. **Internal Code & Tool Signatures**:
   - Any raw function names (`get_gst_summary`, `post_voucher_draft`), SQL queries, or schema metadata — **PROHIBITED**.
