# UI & Static Copy Audit (`docs/assistant/UI_AUDIT.md`)

This document tracks the assistant UI migration to the current shadcn AI Elements patterns. The component inventory below reflects the implementation; the static-copy section remains a separate audit checklist.

---

## 1. Current Chat UI Components

| File Path                                                  | Current Implementation                                              | shadcn AI Elements Pattern                                                                    | Status                                                               |
| :--------------------------------------------------------- | :------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- |
| `apps/app/src/components/shell/ai-panel.tsx`               | Docked assistant panel, history, streaming state, and composer.     | Message Scroller, Message/Bubble, Trace/Reasoning, and Input Group.                           | Migrated; history and accounting actions remain app-specific.        |
| `apps/app/src/modules/ai/assistant-screen.tsx`             | Full-page assistant thread, history controls, and composer.         | Same Message Scroller, Message/Bubble, Suggestion, Trace/Reasoning, and Input Group patterns. | Migrated; streaming endpoint and conversation behavior preserved.    |
| `apps/app/src/modules/ai/answer-card.tsx`                  | Accounting-specific answer blocks, actions, and tool trace display. | Message Actions and Trace.                                                                    | Migrated trace presentation; accounting-specific renderers retained. |
| `apps/app/src/components/ai-elements/message-scroller.tsx` | Thread scroll-follow and unread handling.                           | Message Scroller pattern.                                                                     | Added and shared by both chat surfaces.                              |
| `apps/app/src/components/ai-elements/trace.tsx`            | Trace layout and collapsible steps.                                 | Trace pattern.                                                                                | Added and used by reasoning and answer traces.                       |
| `apps/app/src/components/ai-elements/reasoning.tsx`        | Friendly accounting progress labels.                                | Reasoning pattern composed from Trace.                                                        | Migrated; internal tool labels remain hidden.                        |
| `apps/app/src/components/ai-elements/suggestion.tsx`       | Suggested prompt buttons.                                           | Suggestion pattern.                                                                           | Uses the shared UI button primitive.                                 |
| `apps/app/src/components/assistant/streaming-text.tsx`     | Incremental rendering for streamed accounting prose.                | Not a generic AI Elements primitive.                                                          | Retained for the existing response format.                           |

---

## 2. Static Assistant Copy Audit (To Be Completely Removed)

| Location                                             | Canned / Static Text Description                                                                                                                                 | Cause                                               | Phase 4 Action                                                                                         |
| :--------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| `apps/app/src/components/shell/ai-panel.tsx:74–99`   | `/items` context guide: _"Your item catalogue powers GST invoices..."_ + 3 bullet points (_"Add item:"_, _"Import:"_, _"Units & batches:"_) + fixed suggestions. | Hardcoded `if (pathname.startsWith("/items"))`.     | **DELETE completely**. Silent route context passed to model; empty state shows avatar + composer only. |
| `apps/app/src/components/shell/ai-panel.tsx:100–124` | `/vouchers` context guide: _"Every sales invoice, purchase bill..."_ + 3 bullet points + fixed suggestions.                                                      | Hardcoded `if (pathname.startsWith("/vouchers"))`.  | **DELETE completely**.                                                                                 |
| `apps/app/src/components/shell/ai-panel.tsx:125–148` | General context guide: _"I read your actual accounting records..."_ + 3 bullet points + fixed suggestions.                                                       | Hardcoded default context guide.                    | **DELETE completely**.                                                                                 |
| `apps/app/src/components/shell/ai-panel.tsx:681–709` | Empty state markup rendering `guide.intro`, `guide.bullets`, and `guide.suggestions`.                                                                            | Conditional `turns.length === 0`.                   | **DELETE completely**. Replaced by quiet Munshi mascot + composer.                                     |
| `packages/ai/src/agent-loop.ts:362–372`              | Hardcoded suggestion trio: `["Show my sales for this FY", "Who owes me money?", "Which items are low in stock?"]` and sales trios.                               | Hardcoded `suggestions.push(...)` if-else branches. | **DELETE completely**. Replace with dynamic model-generated follow-up suggestions only.                |
| `apps/app/src/modules/ai/answer-card.tsx:780–792`    | Canned `"Try asking:"` label and fixed chip rendering under every message.                                                                                       | Repeated chip block.                                | Remove unless model produced specific contextual follow-ups.                                           |
| `packages/ai/src/guard.ts:69`                        | Hardcoded refusal `"I can only answer from your books."`.                                                                                                        | Old refusal fallback string.                        | Remove / update to persona response.                                                                   |
| `apps/app/src/components/shell/ai-panel.tsx:359`     | Conversation title truncated from raw user input: `clean.slice(0, 36)`.                                                                                          | Fallback title.                                     | Replace with concise model-generated summary (e.g. `"Greeting with no topic raised"`).                 |

---

## 3. Technology Exposure Audit

| Source                 | Exposed Detail                                                                                         | Sidekick Law                                                                                                          |
| :--------------------- | :----------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| Model Responses        | Explaining underlying architecture, mentioning "Google Gemini", "NVIDIA NIM", "Nemotron", or "OpenAI". | **Strictly prohibited**. Munshi only identifies as Indisoftpro's built-in assistant.                                  |
| Reasoning Trace        | Displaying internal tool names (`get_gst_summary`), SQL queries, table names, or error objects in UI.  | **Prohibited**. Map tool executions to human-friendly accounting labels only (e.g. _"Checked GST filing deadlines"_). |
| API Headers / Payloads | `provider: "nvidia"` or `model: "nemotron-..."` exposed to client.                                     | Remove model/provider identifiers from client-facing payloads.                                                        |
