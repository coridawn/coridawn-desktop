# Component Map (`docs/assistant/COMPONENT_MAP.md`)

This document tracks all shadcn-based chat components adopted from Vercel AI Elements / shadcn ecosystem, their implementation file paths, and the exact Sidekick modifications applied.

---

## 1. Adopted Chat Components

| Library Component | Indisoftpro Implementation | Purpose | Sidekick Law & Adaptations Applied |
|:---|:---|:---|:---|
| `Conversation` | `apps/app/src/components/ai-elements/conversation.tsx` | Thread scrolling container with auto stick-to-bottom and unread detection. | Pinned scroll container, threshold auto-scroll during token streaming, no page layout jump. |
| `ConversationContent` | `apps/app/src/components/ai-elements/conversation.tsx` | Message list content stack. | `space-y-5`, bottom-aligned turn list. |
| `ConversationScrollButton` | `apps/app/src/components/ai-elements/conversation.tsx` | Floating circular jump-to-bottom button. | Floating pill with `ArrowDownIcon`, animated pulsating dot for unread streaming tokens. |
| `Message` | `apps/app/src/components/ai-elements/message.tsx` | Individual turn wrapper (user or assistant). | User right-aligned; assistant full-width left-aligned with zero container margins. |
| `MessageContent` | `apps/app/src/components/ai-elements/message.tsx` | Message prose or body. | **User**: `#f1f1f1` (dark: `#262626`) pill, `rounded-2xl`, max 85% width. **Assistant**: Plain text directly on panel background; NO card, NO bubble, NO avatar beside prose; streaming blur-to-sharp word fade-in. |
| `MessageActions` | `apps/app/src/components/ai-elements/message.tsx` | Post-response reaction row. | **Strictly 3 buttons**: Copy, Helpful (Thumbs Up), Not helpful (Thumbs Down). Removed "Try again", verify badges, dismiss X, and trace drawers. Uses Drizzle persistence via `recordAiFeedbackAction`. |
| `PromptInput` | `apps/app/src/components/ai-elements/prompt-input.tsx` | Pinned bottom composer shell. | `rounded-2xl sm:rounded-3xl border border-border/80 bg-card p-3 shadow-xs`. Pinned to bottom, safe-area inset aware. |
| `PromptInputTextarea` | `apps/app/src/components/ai-elements/prompt-input.tsx` | Auto-expanding input field. | Auto-grows from 36px to 160px; Enter sends, Shift+Enter newlines. Placeholder: `"Ask Munshi…"`. |
| `PromptInputToolbar` | `apps/app/src/components/ai-elements/prompt-input.tsx` | Bottom row of composer. | Mascot avatar (**Munshi**, 24px) + quiet scope pill (`"This business"`) on left; `+` attachment, mic, and submit/stop button on right. |
| `PromptInputSubmit` | `apps/app/src/components/ai-elements/prompt-input.tsx` | Submit / Stop button morphing in place. | Circular pill button; transforms between Send (`ArrowRightIcon`) and Stop (`SquareIcon`) during streaming. |
| `Reasoning` | `apps/app/src/components/ai-elements/reasoning.tsx` | Collapsible "Thought for N sec" row. | Amber `LightbulbIcon`, elapsed seconds, right chevron; expands to friendly human accounting labels only (zero SQL, JSON, or tool name leakage). |
| `Task` | `apps/app/src/components/ai-elements/task.tsx` | Plan / To-do progress card. | Vibrant magenta-to-orange gradient banner (`#e02475` to `#f97316`), `To-dos 0/5` badge, purple sub-step indicators with `L`-connectors. |

---

## 2. Icon & Design Token Rules Applied

1. **HugeIcons**: All stroke icons use HugeIcons via `@indisoftpro/ui/components/ui/icons` (`ThumbsUpIcon`, `ThumbsDownIcon`, `CopyIcon`, `ArrowRightIcon`, `ArrowDownIcon`, `ChevronRightIcon`, `PlusIcon`, `MicIcon`, etc.).
2. **Tokens**: No arbitrary hex colors in component logic. Theme tokens (`bg-card`, `border-border/80`, `text-foreground`, `text-muted-foreground`, `bg-surface-secondary`) ensure dark/light mode consistency.
3. **Mascot Identity**: Original vector SVG `MunshiAvatar` with CSS keyframe animation (`idle`, `thinking`, `done`), representing Indisoftpro's AI assistant with round spectacles and accountant ledger quill.
