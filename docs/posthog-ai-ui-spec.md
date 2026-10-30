# PostHog-style AI UI spec

Source: Appendix A of docs/Indisoftpro_v13_12h_sprint_pack.md, saved verbatim in Wave 0.
Status: engineering-verified (layout and tokens only; no reference branding reproduced).

Source: ten owner screenshots of the PostHog AI home, chat, insight cards, report and notebook screens. We reproduce **layout, spacing, states and tokens** (the existing tokens in docs/posthog-ui-spec.md: canvas, card, border, text, orange, amber button edge, blue chart, purple). We do **not** reproduce the product name, logos, mascot, illustrations or video overlays (the zoom badges, highlight marks, the "x8" speed chip, the pointer hand).

**AI home**

- Centred column on the canvas colour. Brand mark above (ours: the Indisoftpro wallet mark, never the reference logo). Large bold heading (about 40 to 44 px, Inter, weight 700): "What do you want to know today?" for ours, with greeting variants by context. Italic muted tagline below ("Ask about your money, in plain words.").
- Composer: white card, 1 px border, radius about 16 px, height about 140 px, textarea with generous padding. Focus ring: 2 px purple (the `--chart-2` purple family). Bottom-left inside the card: two small chunky pills, a mode select ("Auto" with a shuffle icon, and chevron) and "Add context" ("@" icon, chevron). Bottom-right: square chunky icon button with an arrow, amber bottom edge (the existing default button style).
- Under the card: centred muted disclaimer, one line: "Indisoft AI can make mistakes. Please double-check responses."
- Below: a small label ("Try Indisoft AI for...") then a wrapping row of chunky pill chips with an icon and label each (ours: Sales, Purchases, Cash and bank, GST, Stock, Reports, and a settings gear icon-only chip). Chips use the secondary chunky style with a grey 3 px bottom edge.
- Two layout variants appear: heading only with chips (home), and a compact variant with three category chips (Learn, Build, Signals in the reference; ours: Learn, Do, Review). Use the first on the AI home and the compact one inside the right-hand panel.

**Chat page**

- Left sidebar (same shell, canvas background): segmented control "Browse | Chat" (our nav is "Apps | Reports | Chat"; keep ours and add the history list under Chat). Under it: "Chat history" search field with a "+" button; group headings TODAY, LAST 30 DAYS, OLDER (uppercase, small, collapsible with chevron); rows show a truncated title and a right-aligned relative time (for example 12m, 1h); the active row has the soft selected fill; a running chat shows a small orange spinner dot.
- Sidebar bottom group: Notifications, Settings, Exports, Health (small red dot when issues exist), Help (with chevron).
- Main header: page title at left (for example "Viewing mcp usage trends in 2026" becomes our auto-title), buttons at right: "Copy link" (icon) and "Open in context panel" (icon).
- Message column: width about 520 px, centred. User message: small white card, right-aligned, 13 to 14 px text. Assistant: collapsible "Thought" row (small muted, info icon, chevron); a white text card for narration; tool rows such as "Read data schema" with a check, "Created an insight" with a check, muted 12 px; while working, a muted "Snagging..." style status line (ours: "Working on it...").
- Inline insight card: white card, line chart in `--chart-1` blue with value labels in solid blue pills with white text; the incomplete last period drawn dashed; x-axis markers as small numbered circles for events; card footer in uppercase muted: "TRENDS • 2026-01-01 - 2026-03-31" with a small up-down chevron, plus open-in-new and hide icons at the right. Multi-series variant with a scrollable legend of checkboxes at the right of the chart.
- "Planning (4/5)" collapsible block listing steps with checkboxes; completed steps are checked and struck through; the current step shows "(in progress)".
- Report block inside the chat: bordered card with a document icon, title, a muted "Generating..." tag, rendered heading ("Summary"), body text fading out at the bottom, and a chunky "Create notebook" button at the lower right (ours: "Save report").
- Response actions under each answer: copy, helpful, not helpful, retry, view trace (eye).
- Composer at the bottom: white card with purple focus ring; placeholder "Ask follow-up or / for commands"; mode pill ("Product analytics" in the reference; ours shows the active scope, for example "All companies" or the company name) and "Add context"; while thinking the text shows "Thinking..." and the send button becomes a filled square stop button; disclaimer line under it.
- Rich answer formatting: bold lead-ins on bullets, a bordered table with header row, highlighted key phrases are annotations from the video, not product UI.

**Report (notebook) page**

- Top bar: back arrow, "Last modified a few seconds ago by you" with avatar; right side: "Guide" (info icon), three icon buttons, and "Open in context panel".
- Document: large title input (about 32 px), H2 headings (about 24 px) with a thin divider line under the summary, body 14 px, "Period" and "Updated" lines in bold labels. Insight blocks are bordered cards with a toolbar row: drag handle, title, link icon, edit (pencil), collapse, "..." menu; resizable bottom-right corner. Key takeaways are bullet lists; sections are separated by "---" rules.

**Right-hand context panel**

- Slides in at about 35 percent of the width. Icon tab strip at the top: info, AI (sparkle, highlighted when active), discussions, lock (access), notes, report; close "X" at the far right. The AI tab shows the compact AI home: heading ("How can I help you understand your business?"), composer with the active-page context pill and an "@" context picker, chips, then "Recent chats" with a "View all" link and two or three recent titles with relative times.
- When opened from an "Explain" action, the panel starts a new chat pre-filled with the question and the page context attached, and answers using the same tools.
