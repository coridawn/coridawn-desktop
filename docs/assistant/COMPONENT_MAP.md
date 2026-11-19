# Component Map (`docs/assistant/COMPONENT_MAP.md`)

This document tracks the current chat presentation built from the shadcn AI Elements patterns. The patterns are local source components; the app's existing streaming endpoint and accounting-specific answer rendering remain in place.

---

## 1. Adopted Chat Components

| Library Component       | Indisoftpro Implementation                                                               | Purpose                                                                                 | Indisoftpro Adaptations                                                                                                    |
| :---------------------- | :--------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------- |
| `Message Scroller`      | `apps/app/src/components/ai-elements/message-scroller.tsx`                               | Anchored chat thread, scroll-follow behavior, unread state, and jump-to-latest control. | Shared by the full-page assistant and docked panel; respects a reader's scroll position while content streams.             |
| `Message` and `Bubble`  | `apps/app/src/components/ai-elements/message.tsx`                                        | Message alignment, content, user bubbles, and response actions.                         | Uses the shared UI button and theme tokens; accounting answer content remains in `AnswerCard`.                             |
| `Prompt Input`          | `@indisoftpro/ui/components/ui/input-group`                                              | Composer input, controls, and send/stop actions.                                        | Composed in both assistant surfaces with Enter-to-send, Shift+Enter for a new line, attachment, voice, and scope controls. |
| `Trace`                 | `apps/app/src/components/ai-elements/trace.tsx`                                          | Shared structure for reasoning and tool execution steps.                                | Tool names are mapped to human-readable accounting descriptions; failures are visibly marked.                              |
| `Reasoning`             | `apps/app/src/components/ai-elements/reasoning.tsx`                                      | Collapsible account-checking progress.                                                  | Built on Trace and keeps the existing friendly accounting-label mapping.                                                   |
| `Suggestion`            | `apps/app/src/components/ai-elements/suggestion.tsx`                                     | Quick prompts in the empty state.                                                       | Uses the app's shared button primitive and existing prompt set.                                                            |
| `MessageActions`        | `apps/app/src/components/ai-elements/message.tsx`                                        | Post-response copy and feedback actions.                                                | Copy, Helpful, and Not helpful remain connected to `recordAiFeedbackAction`.                                               |
| Accounting answer cards | `apps/app/src/modules/ai/answer-card.tsx` and `apps/app/src/components/assistant/cards/` | Accounting-specific facts, tables, reports, plans, and draft confirmation.              | Retained because the generic AI Elements patterns do not replace these domain-specific renderers.                          |

---

## 2. Icon & Design Token Rules Applied

1. **HugeIcons**: All stroke icons use HugeIcons via `@indisoftpro/ui/components/ui/icons` (`ThumbsUpIcon`, `ThumbsDownIcon`, `CopyIcon`, `ArrowRightIcon`, `ArrowDownIcon`, `ChevronRightIcon`, `PlusIcon`, `MicIcon`, etc.).
2. **Tokens**: No arbitrary hex colors in component logic. Theme tokens (`bg-card`, `border-border/80`, `text-foreground`, `text-muted-foreground`, `bg-surface-secondary`) ensure dark/light mode consistency.
3. **Assistant identity**: The chat surfaces use the current shadcn message patterns without a custom avatar component.

The implementation follows the [shadcn AI Elements patterns](https://ui.shadcn.com/docs/ai-elements), while retaining Indisoftpro's UI package, streaming transport, accounting response schema, and business-specific actions.
