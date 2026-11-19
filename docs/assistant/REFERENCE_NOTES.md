# Assistant Reference Notes (`docs/assistant/REFERENCE_NOTES.md`)

This reference specification is derived from a full-resolution audit of all reference materials in `docs/reference/` (Shopify Sidekick, PostHog Agent, and user-provided screenshots).

---

## 1. Primary Reference: Shopify Sidekick (UI & Motion Law)

_References: `docs/reference/chatbot/`, `user-sidekick-todos.png`, `user-sidekick-docked.png`, and user uploaded `media_1793777077637_839bfe32.png`._

### A. Panel Shell & Header Treatment

1. **Docked Side Panel Geometry**:
   - Width: `465px–480px` (desktop: flex sibling pushing main application canvas with smooth transition, instead of overlay occluding inputs).
   - Radius: `16px` (`rounded-2xl` / `rounded-frame`).
   - Margin / Inset: `8px` top, right, bottom relative to the application shell.
   - Background: Pure white `#ffffff` in light mode, `#161616` in dark mode. 1px hairline border `border-border/60`.

2. **Panel Header Controls**:
   - Height: `52px` fixed.
   - Left: **Summary Conversation Title** (`14px font-semibold text-foreground truncate`, e.g. `"Greeting with no topic raised"` or `"Month-end checklist & reconciliation"`). Not raw user question.
   - History Access: Reachable via title popover/dropdown (shadcn Popover/Command) rather than extra cluttered header rows.
   - Right cluster: Three circular 32px icon buttons (`size-8 rounded-full border border-border/60 bg-surface-secondary/40 text-muted-foreground hover:text-foreground hover:bg-surface-secondary`):
     - **New chat / Edit** (`EditIcon` / `PencilIcon`)
     - **Expand to full-page chat** (`Maximize2Icon` / `ExternalLinkIcon`)
     - **Close side panel** (`XIcon`, with shortcut tooltip `Ctrl+J`)

### B. Message Styling

1. **User Message**:
   - Right-aligned light-grey capsule pill (`#f1f1f1` in light mode, `#262626` in dark mode).
   - Radius: `18px` (`rounded-2xl`).
   - Padding: `10px 16px`.
   - Typography: `14px` (`text-foreground`, font-medium).
   - Max-width: `85%`.
   - Margin bottom: `12px`.

2. **Assistant Message**:
   - **NO enclosing card bubble**.
   - **NO avatar beside message**.
   - Direct left-aligned prose rendered directly on panel background.
   - Typography: `14px`, line-height `22px`, paragraph spacing `12px`.
   - Rich Markdown: headings (`font-bold text-foreground`), bullet lists with distinct circular bullets, bold highlights, inline code, and entity record links.

### C. Reaction Row (Exactly Three Controls)

_Shown clearly in `media_1793777077637_839bfe32.png`:_

- Position: Immediately below completed assistant prose (`pt-2 flex items-center gap-1 text-muted-foreground`).
- Exactly three outline icon buttons (HugeIcons, 28px circular ghost buttons, 16px icon):
  1. **Copy** (`CopyIcon`, tooltip `"Copy"`): copies rendered answer text/markdown to clipboard; morphs to checkmark on success.
  2. **Helpful** (`ThumbsUpIcon`, tooltip `"Helpful"`): toggle state with fill.
  3. **Not helpful** (`ThumbsDownIcon`, tooltip `"Not helpful"`): toggle state with fill.
- **Removed completely**: No "Try again / Regenerate", no verify badges, no dismiss X, no trace panels in user view.

### D. The Reasoning Row ("Thought for N sec")

- Collapsible row at top of assistant answer with a lightbulb icon (`LightbulbIcon size-3.5 text-warning`).
- Summary text: `Thought for 1 sec` (or dynamic elapsed duration) with right chevron (`ChevronRightIcon`).
- **Expanded content**: Friendly human-readable step labels only (e.g. `"Checked your invoices"`, `"Looked up Sharma Traders"`). **Zero technical leakage**: no SQL, no JSON, no function names, no model names.

### E. Working State

- Shimmer `"Working on it"` line with animated dots glyph (braille dot spinner `⠋ ⠙ ⠹ ⠸ ⠼ ⠴ ⠦ ⠧ ⠇ ⠏` cycling at `80ms`).
- Animated step tree with continuous 1px left rule connecting tool step rows with checkmarks.

### F. Plan / To-Do Card

- Gradient to-do banner with glowing magenta-to-orange gradient (`#e02475` to `#f97316`).
- Badge: `To-dos 0/5`.
- Step list with active purple indicators and indented sub-steps with `L`-shaped branch connectors.

### G. Composer

- Large rounded container (`rounded-2xl` / `rounded-3xl` border `border-border/80 bg-card p-3 shadow-sm`).
- Top: auto-resizing textarea with placeholder `"Ask Munshi…"`.
- Bottom row:
  - Bottom-left: Mascot avatar (**Munshi**, 24px animated SVG character) + Quiet scope chip (`"This business"`).
  - Bottom-right: Attachment `+` icon, microphone icon, and send/stop button transforming in place.
- **Pinned to bottom**: Pinned using `max(0.75rem, env(safe-area-inset-bottom))` and never hidden by mobile keyboard or scrolling.

### H. Streaming & Scrolling Behavior

- Stick-to-bottom auto-scroll while streaming.
- Floating circular scroll-to-bottom button appears when user scrolls up, with a pulsating unread cue when new tokens arrive.
- Word-by-word blur-to-sharp fade-in (`opacity: 0 → 1`, `filter: blur(6px) → 0`, `translateY(2px) → 0` over 280ms ease-out staggered 14ms per word). Respects `prefers-reduced-motion`.

---

## 2. Brand & Identity: Munshi

- **Name**: Munshi (the traditional, trusted Indian business accountant/clerk).
- **Mascot**: Original inline SVG character with round glasses and ledger/pen accent.
- **Voice**: Calm, confident, formal yet warm, precise with numbers. Never mentions underlying LLM models or infrastructure.
