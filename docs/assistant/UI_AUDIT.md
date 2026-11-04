# UI & Static Copy Audit (`docs/assistant/UI_AUDIT.md`)

This document audits all hand-crafted chat UI files, components, and static text in the Indisoftpro repository prior to adopting shadcn-based chat components and Sidekick styling.

---

## 1. Custom Chat UI Components Inventory

| File Path | Current Hand-Built Implementation | Replacement Library Component | Disposal Action |
|:---|:---|:---|:---|
| `apps/app/src/components/shell/ai-panel.tsx` | Hand-rolled docked panel container, manual scroll height math, custom braille spinner, custom step tree, raw textarea with auto-grow logic, manual history tab view. | `ai-elements` (`Conversation`, `ConversationContent`, `ConversationScrollButton`, `PromptInput`, `PromptInputTextarea`, `PromptInputActions`) + shadcn `Popover`/`Command` for title history. | Refactor panel shell to host AI Elements and shadcn components. Delete manual scroll and history sub-views. |
| `apps/app/src/modules/ai/answer-card.tsx` | Custom response container, manual feedback buttons (Copy, Up, Down, Try Again, Trace Collapsible), hardcoded "Try asking:" chip row. | `ai-elements` (`MessageContent`, `MessageActions`) styled to Sidekick spec: exactly 3 actions (Copy, Helpful, Not helpful). | Delete extra reaction buttons ("Try again", "View trace", verify icons) and static chips. |
| `apps/app/src/components/assistant/streaming-text.tsx` | Custom regex block/inline parser, custom word splitter, manual word-by-word animation wrapper. | AI Elements / Streamdown markdown pipeline with integrated blur-to-sharp CSS keyframe animation plugin. | Consolidate into streaming markdown pipeline. |
| `apps/app/src/modules/ai/assistant-screen.tsx` | Duplicate full-page chat implementation with redundant history sidebar and custom message loop. | Shares the unified `ai-elements` chat thread and composer components. | Remove duplicated chat logic. |
| `apps/app/src/components/assistant/cards/gradient-plan-card.tsx` | Custom gradient to-do card. | Reusable Task / Plan card adhering to Sidekick to-do specification. | Retain and adapt into library Task/Plan interface. |

---

## 2. Static Assistant Copy Audit (To Be Completely Removed)

| Location | Canned / Static Text Description | Cause | Phase 4 Action |
|:---|:---|:---|:---|
| `apps/app/src/components/shell/ai-panel.tsx:74–99` | `/items` context guide: *"Your item catalogue powers GST invoices..."* + 3 bullet points (*"Add item:"*, *"Import:"*, *"Units & batches:"*) + fixed suggestions. | Hardcoded `if (pathname.startsWith("/items"))`. | **DELETE completely**. Silent route context passed to model; empty state shows avatar + composer only. |
| `apps/app/src/components/shell/ai-panel.tsx:100–124` | `/vouchers` context guide: *"Every sales invoice, purchase bill..."* + 3 bullet points + fixed suggestions. | Hardcoded `if (pathname.startsWith("/vouchers"))`. | **DELETE completely**. |
| `apps/app/src/components/shell/ai-panel.tsx:125–148` | General context guide: *"I read your actual accounting records..."* + 3 bullet points + fixed suggestions. | Hardcoded default context guide. | **DELETE completely**. |
| `apps/app/src/components/shell/ai-panel.tsx:681–709` | Empty state markup rendering `guide.intro`, `guide.bullets`, and `guide.suggestions`. | Conditional `turns.length === 0`. | **DELETE completely**. Replaced by quiet Munshi mascot + composer. |
| `packages/ai/src/agent-loop.ts:362–372` | Hardcoded suggestion trio: `["Show my sales for this FY", "Who owes me money?", "Which items are low in stock?"]` and sales trios. | Hardcoded `suggestions.push(...)` if-else branches. | **DELETE completely**. Replace with dynamic model-generated follow-up suggestions only. |
| `apps/app/src/modules/ai/answer-card.tsx:780–792` | Canned `"Try asking:"` label and fixed chip rendering under every message. | Repeated chip block. | Remove unless model produced specific contextual follow-ups. |
| `packages/ai/src/guard.ts:69` | Hardcoded refusal `"I can only answer from your books."`. | Old refusal fallback string. | Remove / update to persona response. |
| `apps/app/src/components/shell/ai-panel.tsx:359` | Conversation title truncated from raw user input: `clean.slice(0, 36)`. | Fallback title. | Replace with concise model-generated summary (e.g. `"Greeting with no topic raised"`). |

---

## 3. Technology Exposure Audit

| Source | Exposed Detail | Sidekick Law |
|:---|:---|:---|
| Model Responses | Explaining underlying architecture, mentioning "Google Gemini", "NVIDIA NIM", "Nemotron", or "OpenAI". | **Strictly prohibited**. Munshi only identifies as Indisoftpro's built-in assistant. |
| Reasoning Trace | Displaying internal tool names (`get_gst_summary`), SQL queries, table names, or error objects in UI. | **Prohibited**. Map tool executions to human-friendly accounting labels only (e.g. *"Checked GST filing deadlines"*). |
| API Headers / Payloads | `provider: "nvidia"` or `model: "nemotron-..."` exposed to client. | Remove model/provider identifiers from client-facing payloads. |
