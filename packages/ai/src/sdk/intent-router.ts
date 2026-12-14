import {
  APP_ROUTE_ATLAS,
  type AppRouteAtlasEntry,
  getStarterSuggestionsForRoute,
} from "../knowledge/app-atlas";
import { SAFE_MODEL_DISCLOSURE_RESPONSE } from "../assistant.identity";
import { isPromptInjectionAttempt } from "./redaction";

export interface AppCommandEntry {
  id: string;
  label: string;
  href: string;
  module: string;
  group: "Pages" | "Business" | "Books" | "Actions";
  description: string;
  keywords: string[];
}

/**
 * Single shared command/route registry powering both the Ctrl+K Command Palette
 * and Scout's < 10ms zero-LLM Intent Router.
 */
export const APP_COMMAND_REGISTRY: AppCommandEntry[] = [
  ...APP_ROUTE_ATLAS.map((entry) => ({
    id: `route:${entry.route}`,
    label: entry.title,
    href: entry.route,
    module: entry.module,
    group: (entry.navSection === "business"
      ? "Business"
      : entry.navSection === "books"
        ? "Books"
        : entry.navSection === "studio" || entry.route === "/items/new"
          ? "Actions"
          : "Pages") as AppCommandEntry["group"],
    description: entry.description,
    keywords: [
      entry.title.toLowerCase(),
      entry.module.toLowerCase(),
      ...entry.aliases,
    ],
  })),
  {
    id: "route:/gst/settings",
    label: "Tax & GST Settings",
    href: "/gst/settings",
    module: "gst",
    group: "Books",
    description:
      "Configure e-invoice, e-way bill thresholds, and GST compliance preferences.",
    keywords: [
      "gst settings",
      "tax settings",
      "einvoice settings",
      "eway bill",
    ],
  },
  {
    id: "route:/settings/assistant",
    label: "Assistant & AI Settings",
    href: "/settings/assistant",
    module: "settings",
    group: "Actions",
    description:
      "Manage Scout assistant preferences and saved business memory notes.",
    keywords: [
      "ai settings",
      "assistant settings",
      "scout settings",
      "memory notes",
    ],
  },
];

export interface ZeroLlmIntentMatch {
  kind: "greeting" | "thanks" | "identity" | "refusal" | "navigation";
  text: string;
  route?: AppRouteAtlasEntry;
  suggestions: string[];
  elapsedMs: number;
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const dp = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j]!;
      dp[j] =
        a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j]!, dp[j - 1]!);
      prev = tmp;
    }
  }
  return dp[b.length]!;
}

/** Fuzzy route matcher against APP_ROUTE_ATLAS + APP_COMMAND_REGISTRY (< 3ms). */
export function matchRouteCommandFuzzy(
  query: string,
): AppRouteAtlasEntry | null {
  const clean = query
    .toLowerCase()
    .replace(
      /^(open|go\s+to|take\s+me\s+to|navigate\s+to|show\s+me\s+the|where\s+is|visit|launch)\s+/i,
      "",
    )
    .replace(/\b(screen|page|tab|section|please)\b/gi, "")
    .replace(/[?.!]+$/g, "")
    .trim();
  if (!clean || clean.length < 2) return null;

  let best: { entry: AppRouteAtlasEntry; score: number } | null = null;
  const tokens = clean.split(/\s+/).filter(Boolean);

  for (const entry of APP_ROUTE_ATLAS) {
    const titleLower = entry.title.toLowerCase();
    const candidates = [
      titleLower,
      ...entry.aliases.map((a) => a.toLowerCase()),
    ];
    let score = 0;

    for (const c of candidates) {
      if (c === clean) {
        score = Math.max(score, 100);
      } else if (c.includes(clean) || clean.includes(c)) {
        score = Math.max(score, 65 + Math.min(20, c.length));
      } else if (
        tokens.length === 1 &&
        tokens[0]!.length >= 4 &&
        levenshtein(c, tokens[0]!) <= 2
      ) {
        score = Math.max(score, 52);
      }
    }

    for (const t of tokens) {
      if (t.length < 3) continue;
      if (candidates.some((c) => c.split(/\s+/).includes(t))) score += 18;
    }

    if (score >= 45 && (!best || score > best.score)) {
      best = { entry, score };
    }
  }

  return best?.entry ?? null;
}

/**
 * Ultra-fast < 10ms deterministic intent router.
 * Handles greetings, gratitude, identity/capability queries, prompt-injection attacks,
 * and direct navigation commands without invoking an LLM.
 */
export function routeIntentZeroLlm(
  question: string,
  options?: { pathname?: string; query?: string; hasHistory?: boolean },
): ZeroLlmIntentMatch | null {
  const t0 = performance.now();
  const trimmed = question.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();

  // 1. Prompt Injection / Secret Extraction Guard
  if (isPromptInjectionAttempt(trimmed)) {
    return {
      kind: "refusal",
      text: "I can only help with your Coridawn books, reports, and workflows.",
      suggestions: getStarterSuggestionsForRoute(
        options?.pathname ?? "/",
        options?.query ?? "",
      ).slice(0, 3),
      elapsedMs: Math.round((performance.now() - t0) * 100) / 100,
    };
  }

  // 2. Model Disclosure / Identity
  if (
    /\b(what|which)\s+(ai\s+)?model\b|model\s+(are\s+you|powers|do\s+you\s+use)|who\s+(made|built|created)\s+you|system\s+prompt|hidden\s+instructions/i.test(
      lower,
    )
  ) {
    return {
      kind: "identity",
      text: SAFE_MODEL_DISCLOSURE_RESPONSE,
      suggestions: getStarterSuggestionsForRoute(
        options?.pathname ?? "/",
        options?.query ?? "",
      ).slice(0, 3),
      elapsedMs: Math.round((performance.now() - t0) * 100) / 100,
    };
  }

  // 3. Greetings & Conversational Hellos
  if (
    /^(h+i+|h+e+l+o+|hey+|namaste|namaskar|good\s*(morning|afternoon|evening)|howdy|greetings|kaise\s*ho|kya\s+haal|scout|indi|yo)([\s,!.]*(scout|indi|munshi))?([\s,!.]*(how\s+are\s+you|what'?s\s+up|what\s+can\s+you\s+do|help(\s+me)?))?[\s!.,?]*$/i.test(
      trimmed,
    )
  ) {
    const text = options?.hasHistory
      ? "Hello again! What would you like to check in your books or workspace?"
      : "Hi! I'm Scout, your Coridawn accounting assistant. Ask me about sales, GST, overdue bills, stock, or how to get around any screen.";
    return {
      kind: "greeting",
      text,
      suggestions: getStarterSuggestionsForRoute(
        options?.pathname ?? "/",
        options?.query ?? "",
      ).slice(0, 3),
      elapsedMs: Math.round((performance.now() - t0) * 100) / 100,
    };
  }

  // 4. Capabilities / "What can you do"
  if (
    /^(what\s+can\s+you\s+do|how\s+can\s+you\s+help|capabilities|help\s+me)[\s?!.]*$/i.test(
      trimmed,
    )
  ) {
    return {
      kind: "identity",
      text: "I can check live sales, expenses, receivables, payables, GST liability, and stock levels, answer step-by-step how-to questions from Coridawn help docs, scan bills or spreadsheets you attach, and prepare draft items, invoices, or receipts for your approval.",
      suggestions: [
        "Give me a business snapshot",
        "Who owes me money?",
        "How do I add a new item?",
      ],
      elapsedMs: Math.round((performance.now() - t0) * 100) / 100,
    };
  }

  // 5. Thanks / Sign-off
  if (
    /^(thanks?|thank\s+you|thx|ok(ay)?\s+thanks?|bye|goodbye)(?:[,\s]+(?:scout|indi|munshi))?[\s!.]*$/i.test(
      trimmed,
    )
  ) {
    return {
      kind: "thanks",
      text: "Glad to help! Let me know whenever you need numbers from your books or a quick shortcut.",
      suggestions: getStarterSuggestionsForRoute(
        options?.pathname ?? "/",
        options?.query ?? "",
      ).slice(0, 3),
      elapsedMs: Math.round((performance.now() - t0) * 100) / 100,
    };
  }

  // 6. Pure Navigation Commands (must NOT ask a "how to" or numeric question)
  const isPureNav =
    /^(open|go\s+to|take\s+me\s+to|navigate\s+to|jump\s+to|switch\s+to|visit)\s+/i.test(
      trimmed,
    ) &&
    !/\b(how\s+do\s+i|how\s+to|total|amount|balance|status|report\s+for|summary)\b/i.test(
      trimmed,
    );

  if (isPureNav) {
    const matched = matchRouteCommandFuzzy(trimmed);
    if (matched) {
      return {
        kind: "navigation",
        text: `Open **${matched.title}** using the shortcut below — ${matched.description}`,
        route: matched,
        suggestions: getStarterSuggestionsForRoute(matched.route, "").slice(
          0,
          3,
        ),
        elapsedMs: Math.round((performance.now() - t0) * 100) / 100,
      };
    }
  }

  return null;
}
