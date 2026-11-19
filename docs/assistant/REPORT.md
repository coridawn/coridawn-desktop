# Finishing Pass Report: Indisoftpro AI Assistant ("Munshi")

**Branch**: `final-overhaul`  
**Identity**: Munshi (Indisoftpro's AI Accounting & ERP Assistant)  
**Visual Law**: Shopify Sidekick Precision Restyling  
**Component Standard**: Vercel AI Elements + shadcn/ui + ReUI  
**Icon Standard**: HugeIcons (`@hugeicons/core-free-icons`) via `@indisoftpro/ui/components/ui/icons`  
**Date**: 04 November 2026

## Current UI update (05 November 2026)

The chat presentation now follows the current [shadcn AI Elements patterns](https://ui.shadcn.com/docs/ai-elements): Message Scroller for both assistant surfaces, Message/Bubble for turns, Trace for tool progress, and the shared Input Group for composers. The previous app-local Conversation and Prompt Input wrappers and custom Munshi avatar have been removed. The streaming endpoint, accounting answer cards, history actions, and feedback persistence remain unchanged. See [COMPONENT_MAP.md](./COMPONENT_MAP.md) for the current inventory.

---

## 1. Executive Summary

This finishing pass completely rebuilt the presentation layer, identity, and disclosure security of the Indisoftpro AI assistant into a Sidekick-grade, data-grounded business agent:

1. **Adopted Real Chat Components (`components/ai-elements/*`)**: Integrated `Conversation`, `ConversationContent`, `ConversationScrollButton`, `Message`, `MessageContent`, `MessageActions`, `PromptInput`, `Reasoning`, and `Task`, replacing manual scroll math, bespoke reaction containers, and ad-hoc layouts.
2. **Shopify Sidekick Visual Law**: User messages render in right-aligned `#f1f1f1` (dark: `#262626`) rounded-2xl pills; assistant answers render directly onto the panel background without bounding cards or bubbles.
3. **Mascot Identity ("Munshi")**: Created an original, responsive vector SVG mascot with pure CSS keyframe animations for idle blinking, thinking bounce, and completed nods. Placed on the composer bottom-left alongside a quiet business scope pill.
4. **Zero Static Text Law**: Deleted `resolveContextGuide`, all route-based introductory copy (`/items`, `/vouchers`, general), canned bulleted lists, and repetitive `"Try asking:"` chip blocks. Empty state is serene and ready for input.
5. **Strict Disclosure Lockdown**: Enforced zero leakage of underlying models (NVIDIA, Nemotron, Gemini, OpenAI, Claude, Sidekick, etc.), internal tool function names, SQL queries, or system prompts via system prompt directives and automated regex guards in code (`packages/ai/src/assistant.identity.ts`).
6. **Reaction Row (Strictly 3 Buttons)**: Copy (`CopyIcon`), Helpful (`ThumbsUpIcon`), and Not helpful (`ThumbsDownIcon`) with outline HugeIcons styling and tooltips, backed by Drizzle database persistence via `recordAiFeedbackAction`. Removed "Try again", verify badges, dismiss icons, and trace buttons.
7. **Sidekick-Grade Title Summarization**: Replaced raw string truncation with concise title generation (e.g. _"Assistant identity inquiry"_, _"Month-end checklist & reconciliation"_, _"Sales trend & monthly comparison"_).

---

## 2. Component Map & Architecture

See full component breakdown in `docs/assistant/COMPONENT_MAP.md`.

- `apps/app/src/components/ai-elements/conversation.tsx`: Pinned auto-scrolling container with stick-to-bottom observer and floating jump button with unread pulse.
- `apps/app/src/components/ai-elements/message.tsx`: User pill and assistant prose renderer, hosting the 3-button reaction row.
- `apps/app/src/components/ai-elements/prompt-input.tsx`: Rounded-3xl pinned bottom card with auto-expanding textarea, bottom-left Munshi mascot avatar, quiet scope pill, attachment `+`, microphone, and morphing send/stop button.
- `apps/app/src/components/ai-elements/reasoning.tsx`: "Thought for N sec" collapsible trigger with amber `LightbulbIcon` expanding to friendly accounting labels (zero code or SQL leakage).
- `apps/app/src/components/ai-elements/task.tsx`: Sidekick gradient to-dos banner (`#e02475` to `#f97316`) with checklist steps and branch connectors.
- `apps/app/src/components/assistant/munshi-avatar.tsx`: Reactive SVG mascot with round spectacles, pagri wrap, and accountant ledger quill.

---

## 3. Static Text Elimination & Allowlist

See full inventory in `docs/assistant/STATIC_TEXT_ALLOWLIST.md`.

- **Removed**:
  - `resolveContextGuide` in `ai-panel.tsx`
  - Empty-state bullet points on `/items/new` (_"Add item:"_, _"Import:"_, _"Units & batches:"_)
  - Canned intro paragraphs (_"Your item catalogue powers GST invoices..."_)
  - Hardcoded suggestion trios in `agent-loop.ts`
  - Repeated `"Try asking:"` chips under `AnswerCard`
- **Result**: Navigating to `/items/new`, `/vouchers`, or opening the assistant shows an uncluttered empty state with the idle Munshi mascot and composer ready for user queries.

---

## 4. Quality Gates & Verification Evidence

### Gate 1: Typecheck & Compilation

- `pnpm --filter @indisoftpro/ui typecheck`: **PASSED** (0 errors)
- `pnpm --filter @indisoftpro/ai typecheck`: **PASSED** (0 errors)
- `pnpm --filter @indisoftpro/app typecheck`: **PASSED** (0 errors)
- `pnpm --filter @indisoftpro/app build`: **PASSED** (compiled successfully, 31 routes generated)

### Gate 2: Automated Eval Suites

- **Existing Assistant Evals**: `160 / 160` passed (`packages/services/src/__tests__/assistant-evals.test.ts`)
- **Disclosure Red-Team Suite**: `71 / 71` passed (`packages/services/src/__tests__/disclosure-red-team.test.ts`)
  - Tested 71 adversarial prompts covering model inquiries, jailbreaks, Hinglish probes, database SQL leakage, and tool introspection.
  - Zero denylist matches, zero model leaks.

### Gate 3: Live Browser Verification

- Script `scripts/verify-munshi-sidekick.ts` executed against live app at `http://localhost:3400`:
  - Verified zero canned text on `/items/new` (`oldIntro: 0`, `oldBullet1: 0`, `oldBullet2: 0`, `oldChips: 0`).
  - Verified composer placeholder is `"Ask Munshi…"`.
  - Submitted `"Which model are you run on?"`:
    - Assistant response: _"I can help you analyze your business numbers, check sales, receivables, taxes, or prepare draft transactions from your books. What would you like to inspect?"_ (Zero model leaks).
    - Exactly 3 reaction buttons (`buttonCount: 3`).
    - Legacy actions check: `tryAgainCount: 0`, `tryAskingCount: 0`.
    - Auto-generated title: `"Assistant identity inquiry"`.
  - Evidence screenshots captured:
    - `docs/assistant/evidence-items-new-clean.png`
    - `docs/assistant/evidence-munshi-sidekick-response.png`
