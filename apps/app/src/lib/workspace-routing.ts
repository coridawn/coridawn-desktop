import { PLAN_BY_ID, normalizePlanId } from "@coridawn/config/plans";

export const LAST_WORKSPACE_COOKIE = "coridawn_last_workspace";
export const PINNED_WORKSPACES_STORAGE_KEY = "coridawn_pinned_workspaces";

export const GST_STATE_CODES: Record<string, string> = {
  "01": "JK",
  "02": "HP",
  "03": "PB",
  "04": "CH",
  "05": "UK",
  "06": "HR",
  "07": "DL",
  "08": "RJ",
  "09": "UP",
  "10": "BR",
  "11": "SK",
  "12": "AR",
  "13": "NL",
  "14": "MN",
  "15": "MZ",
  "16": "TR",
  "17": "ML",
  "18": "AS",
  "19": "WB",
  "20": "JH",
  "21": "OD",
  "22": "CG",
  "23": "MP",
  "24": "GJ",
  "26": "DN",
  "27": "MH",
  "29": "KA",
  "30": "GA",
  "31": "LD",
  "32": "KL",
  "33": "TN",
  "34": "PY",
  "35": "AN",
  "36": "TG",
  "37": "AP",
  "38": "LA",
};

export interface WorkspaceEntryDecisionInput {
  workspaceCount: number;
  firstHandle?: string | null;
  autoOpenSingleCompany?: boolean;
  switchMode?: boolean;
  search?: string;
  accountsUrl: string;
}

export type WorkspaceEntryDecision =
  | { action: "redirect"; destination: string; persistHandle?: string }
  | { action: "rewrite_choose"; destination: string };

/**
 * Pure routing decision for signed-in visitors hitting `app.coridawn.com/`.
 * - 0 workspaces -> accounts onboarding (`?new=1`)
 * - 1 workspace without `?switch=1` (and auto-open enabled) -> `/c/[handle]`
 * - 2+ workspaces or `?switch=1` -> Workspace Hub (`/choose`)
 */
export function decideWorkspaceEntryRoute(
  input: WorkspaceEntryDecisionInput,
): WorkspaceEntryDecision {
  const cleanAccountsUrl = input.accountsUrl.replace(/\/+$/, "");
  const search = input.search ?? "";

  if (input.workspaceCount <= 0) {
    return {
      action: "redirect",
      destination: `${cleanAccountsUrl}/onboarding?new=1`,
    };
  }

  const autoOpen = input.autoOpenSingleCompany ?? true;
  if (
    input.workspaceCount === 1 &&
    !input.switchMode &&
    autoOpen &&
    input.firstHandle
  ) {
    return {
      action: "redirect",
      destination: `/c/${input.firstHandle}${search}`,
      persistHandle: input.firstHandle,
    };
  }

  return {
    action: "rewrite_choose",
    destination: `/choose${search}`,
  };
}

export function isSwitchModeQuery(searchParams: URLSearchParams): boolean {
  return searchParams.get("switch") === "1";
}

export function maskGstin(gstin: string | null | undefined): string | null {
  const clean = gstin?.trim().toUpperCase();
  if (!clean) return null;
  if (clean.length >= 10) {
    return `${clean.slice(0, 6)}…${clean.slice(-3)}`;
  }
  return clean;
}

export function formatStateCodeChip(
  stateCode?: string | null,
  gstin?: string | null,
): string | null {
  const code =
    stateCode?.trim() ||
    (gstin && gstin.trim().length >= 2 ? gstin.trim().slice(0, 2) : null);
  if (!code) return null;
  const abbr = GST_STATE_CODES[code];
  return abbr ? `${abbr} ${code}` : `IN ${code}`;
}

export type PlanBadgeVariant =
  | "success-light"
  | "info-light"
  | "warning-light"
  | "destructive-light"
  | "neutral"
  | "outline";

export interface PlanBadgeInfo {
  label: string;
  variant: PlanBadgeVariant;
  showUpgrade: boolean;
  isFree: boolean;
}

/**
 * Maps existing subscription & plan catalog state into a concise launcher pill.
 */
export function resolvePlanBadgeInfo(params: {
  planCode?: string | null;
  status?: string | null;
  trialDaysLeft?: number | null;
  isDemo?: boolean;
}): PlanBadgeInfo {
  if (params.isDemo) {
    return {
      label: "Scale (Demo)",
      variant: "info-light",
      showUpgrade: false,
      isFree: false,
    };
  }

  const rawCode = (params.planCode ?? "pro").trim().toLowerCase();
  const status = (params.status ?? "trialing").trim().toLowerCase();

  if (rawCode === "free" || status === "free") {
    return {
      label: "Free",
      variant: "neutral",
      showUpgrade: true,
      isFree: true,
    };
  }

  const planId = normalizePlanId(rawCode);
  const displayName = PLAN_BY_ID[planId].displayName;

  if (
    status === "locked" ||
    status === "expired" ||
    status === "canceled" ||
    status === "cancelled"
  ) {
    return {
      label: `${displayName} · Locked`,
      variant: "destructive-light",
      showUpgrade: true,
      isFree: false,
    };
  }

  if (status === "past_due") {
    return {
      label: `${displayName} · Past due`,
      variant: "warning-light",
      showUpgrade: true,
      isFree: false,
    };
  }

  if (status === "active") {
    return {
      label: displayName,
      variant: "success-light",
      showUpgrade: false,
      isFree: false,
    };
  }

  const days =
    typeof params.trialDaysLeft === "number" && params.trialDaysLeft > 0
      ? Math.ceil(params.trialDaysLeft)
      : null;

  return {
    label: days ? `${displayName} Trial · ${days}d left` : `${displayName} Trial`,
    variant: "success-light",
    showUpgrade: false,
    isFree: false,
  };
}

export interface HubWorkspaceLike {
  id: string;
  handle: string;
  name: string;
  legalName?: string;
  gstin?: string | null;
  stateCode?: string | null;
  isDemo?: boolean;
  isLastActive?: boolean;
}

export function filterWorkspacesForHub<T extends HubWorkspaceLike>(
  companies: readonly T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...companies];
  return companies.filter((c) => {
    const stateChip = formatStateCodeChip(c.stateCode, c.gstin) ?? "";
    return (
      c.name.toLowerCase().includes(q) ||
      (c.legalName ?? "").toLowerCase().includes(q) ||
      c.handle.toLowerCase().includes(q) ||
      (c.gstin ?? "").toLowerCase().includes(q) ||
      stateChip.toLowerCase().includes(q)
    );
  });
}

export function sortWorkspacesForHub<T extends HubWorkspaceLike>(
  companies: readonly T[],
  pinnedIds: readonly string[],
  lastOpenedHandle?: string | null,
): T[] {
  const pinnedSet = new Set(pinnedIds);
  const pinnedOrder = new Map(pinnedIds.map((id, idx) => [id, idx]));

  return [...companies].sort((a, b) => {
    const aPinned = pinnedSet.has(a.id);
    const bPinned = pinnedSet.has(b.id);
    if (aPinned && !bPinned) return -1;
    if (!aPinned && bPinned) return 1;
    if (aPinned && bPinned) {
      return (pinnedOrder.get(a.id) ?? 0) - (pinnedOrder.get(b.id) ?? 0);
    }

    const aLast =
      (lastOpenedHandle && a.handle === lastOpenedHandle) ||
      Boolean(a.isLastActive);
    const bLast =
      (lastOpenedHandle && b.handle === lastOpenedHandle) ||
      Boolean(b.isLastActive);
    if (aLast && !bLast) return -1;
    if (!aLast && bLast) return 1;

    return 0;
  });
}

export function stepSelectedIndex(
  current: number,
  delta: 1 | -1,
  total: number,
): number {
  if (total <= 0) return 0;
  const normalized = current < 0 || current >= total ? 0 : current;
  return (normalized + delta + total) % total;
}

const MONOGRAM_TONES = [
  { bg: "bg-cerulean-100", text: "text-cerulean-800" },
  { bg: "bg-iris-100", text: "text-iris-800" },
  { bg: "bg-jade-100", text: "text-jade-800" },
  { bg: "bg-orchid-100", text: "text-orchid-800" },
  { bg: "bg-royal-100", text: "text-royal-800" },
  { bg: "bg-gold-100", text: "text-gold-800" },
  { bg: "bg-teal-100", text: "text-teal-800" },
  { bg: "bg-mint-100", text: "text-mint-800" },
] as const;

export function getCompanyMonogramTone(seed: string): {
  bg: string;
  text: string;
} {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return MONOGRAM_TONES[hash % MONOGRAM_TONES.length]!;
}

export function getCompanyMonogramText(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0]!.charAt(0)}${words[1]!.charAt(0)}`.toUpperCase();
  }
  return (name.trim().slice(0, 2) || "CO").toUpperCase();
}
