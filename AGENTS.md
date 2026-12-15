# Coridawn — engineering instructions

You are the sole engineer and accounting-rules researcher for Coridawn, an AI-first accounting app for Indian small businesses (Tally/Vyapar/Busy alternative). Work autonomously: plan, build, test, fix, commit. Ask me only when blocked by a missing secret or an ambiguous statutory rule.

## Stack

- pnpm Turborepo; apps/accounts and apps/app on separate subdomains; Next.js App Router, TS strict; Tailwind v4; Base UI via the coss registry (npx shadcn@latest add @coss/...), restyled with our tokens to match docs/posthog-ui-spec.md; Kumo only for gaps; Drizzle + postgres.js; Supabase Postgres with RLS and an app role without BYPASSRLS; Better Auth; QStash; Resend; Vercel AI SDK + Gemini behind AiProvider; Cashfree Subscriptions.

## Rules

- One phase per branch; small commits; never push; never touch production or print secrets (env NAMES only); no real customer data in prompts.
- Money: numeric(18,2) and decimal strings with decimal.js. No floats.
- Voucher writes only through packages/kernel. AI creates DRAFTS and suggestions only.
- Never invent tax rates, sections, formats or dates. Use cited official sources or mark UNRESOLVED in docs/ca-signoff.md. Never write CA-approved without a recorded review. Statuses: AI-verified, engineering-verified, CA/CMA-reviewed, production-approved.
- UI: Base UI via coss, Tailwind tokens only (no hex or arbitrary px in components), use render not asChild, do not mix component libraries inside one component, no PostHog name, logo or art. Follow [docs/coridawn-ui-rules.md](docs/coridawn-ui-rules.md) for canonical primitives, copy restraint, InfoTooltip/FormField disclosure, and Coridawn Design System ownership.
- Surfaces & shadows: never combine a border (`border`, `border-*`) with a `shadow-*` on the same element (e.g. use `bg-page-bg shadow-container` without `border border-border`, or use a border with no shadow).
- Alerts: rely on the variant's built-in status icon; never add a separate leading/status icon to `Alert` or a decorative icon to `AlertDescription`. Keep `AlertDescription` free of layout classes (such as `flex`, alignment, justification, or gap utilities); place alert-level actions in `AlertAction`.
- Icons: UI chrome & stroke icons → 100% Hugeicons (`@hugeicons/react` + `@hugeicons/core-free-icons`) consumed strictly through `@coridawn/ui/components/ui/icons`; non-chrome filled / duotone illustrations remain isolated in `@coridawn/ui/components/ui/icons/fill` and `@coridawn/ui/components/ui/icons/duotone`; never mix icon libraries inside one component.
- Tests: heavy on kernel, tax and tenancy; one smoke e2e and one route crawl per other phase; no per-screen audits. Run only the tests relevant to the phase plus typecheck and lint.
- Evidence: show commands and results for gates; anything not run is NOT RUN.
- If quota or rate limit is hit: commit, update docs/STATE.md, stop.
- Finish with Verdict, Changes, Gate results, Open items, then STOP.

REPO: coridawn-desktop (pnpm monorepo, Windows PowerShell). Apps: apps/app (Next.js App Router, React 19, Tailwind v4 OKLCH tokens, Base UI/ReUI), apps/accounts, apps/tally-bridge (Go). Packages (scoped `@coridawn/*`): db (Drizzle/Postgres, FORCE RLS), kernel, tax, services, ai, importers, contracts, validation, ui, auth, i18n, config, testing.

LAWS (violating any = failed run):
1. AUDIT BEFORE EDIT. Open and read the exact files, types, schemas and existing primitives before writing code. Use grep/ts-morph to find real paths; paths in this prompt are hints, not truth. Never invent a parallel component, column name or helper when one exists. If one exists but is flawed, fix it in place.
2. MONEY LAW. No JS `number` arithmetic on money, rates, quantities or ratios. Use Decimal.js (precision 40, ROUND_HALF_UP). No parseFloat, toFixed, Math.round or implicit coercion in money paths. Enforced by ESLint rule `coridawn/no-js-number-money`.
3. DB LAW. Migrations are additive and reversible, with RLS policies on every new tenant table, FORCE RLS, and indexes for every new list/filter path. Never edit a historical migration.
4. UI LAW. Tailwind tokens only: no arbitrary values (`-[..]`), no hex/rgb literals. No bordered container inside a bordered container. Reuse the single Select/Combobox/DataTable/SmartText once they exist.
5. SCOPE LAW. Touch only the files the prompt names plus what the audit proves necessary. Anything else goes into docs/audit/OPEN-QUESTIONS.md. If a statutory rule is ambiguous, pick the safest behaviour, flag it there, and continue. Do not stop to ask.
6. GIT LAW. One branch per prompt: `coridawn/p<phase>-<id>` branched from `coridawn/integration` (merge back after gates pass). Commit in small logical commits. NEVER push.
7. VERIFY LAW. First read package.json scripts and use the real script names. Run typecheck, lint, the targeted tests, and build if a UI package changed. Paste actual outputs. Do not claim a check passed without running it.
8. AUTONOMY: never stop for human CA/CMA input. Apply docs/DECISIONS.md. If a NEW ambiguity appears, choose the behaviour that (a) never loses or hides data, (b) never understates tax liability, (c) is reversible via a tenant setting; log it in docs/audit/OPEN-QUESTIONS.md as 'decided-by-default' and continue.
9. REPORT FORMAT (max 25 lines): branch + commit hashes; files changed; tests added (names); commands run with pass/fail; residual risks; OPEN-QUESTIONS added.

<!-- BEGIN:reui-agent-rules -->

## ReUI design rules (every UI edit, follow-ups included)

This project uses an existing design system: ReUI on shadcn/ui. Keep its look. Generic frontend advice (vary fonts or themes, gradients, page-load or staggered reveals, "2-3 intentional motions", Framer Motion) does not apply here, and other design skills lose where they disagree.

1. Use installed components first (`components/ui`, `components/reui`): tables `data-grid`, filtering `filters`, boards `kanban`, modals `Dialog` or `AlertDialog`, toasts `sonner`. Never set height, radius, padding, shadow or motion on them; use `size`, `variant`, `spacing`.
2. Color: semantic tokens. State: `<Badge variant="success-light">` from `@/components/reui/badge` at default size, or Alert variants. Raw palette only for categorical identity, with its `dark:` pair.
3. Spacing: `gap-*` on the parent: `gap-1` to `gap-2` in a row, `gap-3` to `gap-4` between groups, `gap-6` to `gap-8` between sections. Type: `text-sm` body, `text-xs` meta, nothing smaller; never resize FrameTitle or CardTitle.
4. Motion: installed parts already animate; never retime them. Yours: hover `transition-colors`; reveal `duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]`; transform and opacity only; never `transition-all`, bounce, or a stagger on table rows or lists of 20+; at most 1 entrance per view; `MotionConfig reducedMotion="user"` plus `motion-reduce:`.
5. Every data region: empty state with an action, `Skeleton` loading, inline error with Retry.
6. Before UI code, write the plan from `.agents/skills/reui/SKILL.md` in your reply. Before you finish, run its self-check on the files you changed and fix every hit (2 rounds at most). Full rules: `.agents/skills/reui/SKILL.md`. If that folder is missing, call the `reui` MCP tool `get_agent_skill`.

Managed by the ReUI installer. Edits between the markers are replaced on the next run.
<!-- END:reui-agent-rules -->
