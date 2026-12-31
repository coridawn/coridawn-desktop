"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { formatVoucherType, suggestHsnMatches } from "@coridawn/contracts";
import { validateGstin } from "@coridawn/tax";
import { useCompanyHref, useCompanyPathname } from "@/lib/company-urls";
import {
  NAV_BY_ID,
  NAV_MANIFEST,
  getVisibleCreateActions,
  resolveEntryHref,
  type NavEntry,
} from "@/config/nav-manifest";
import { searchLocalManifest } from "@/lib/search/local-search";
import {
  splitHighlightSegments,
  stripCommandPrefix,
} from "@coridawn/ui/lib/highlight-match";
import type { Tenant } from "@/lib/tenant-context";
import { Badge } from "@coridawn/ui/components/reui/badge";
import { ModuleBadgeIcon, type ModuleBadgeId } from "@coridawn/ui";
import { APP_MODULES } from "@/config/app-modules";
import { Button } from "@coridawn/ui/components/ui/button";
import { Checkbox } from "@coridawn/ui/components/ui/checkbox";
import { Dialog, DialogPopup } from "@coridawn/ui/components/ui/dialog";
import { Input } from "@coridawn/ui/components/ui/input";
import { Kbd } from "@coridawn/ui/components/ui/kbd";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@coridawn/ui/components/ui/popover";
import {
  Tooltip,
  TooltipPopup,
  TooltipTrigger,
} from "@coridawn/ui/components/ui/tooltip";
import {
  BookOpenIcon,
  BuildingIcon,
  CalculatorIcon,
  CornerDownLeftIcon,
  FileTextIcon,
  FilterIcon,
  PackageIcon,
  SearchIcon,
  SparklesIcon,
  StarFilledIcon,
  StarIcon,
  TagIcon,
  UsersIcon,
  XIcon,
} from "@coridawn/ui/components/ui/icons";
import { cn } from "@coridawn/ui/lib/utils";
import { useAiPanel } from "./ai-panel-context";
import { useOptionalFavorites } from "./favorites-context";
import { getNavIcon } from "./nav-icons";
import { useShell } from "./shell-context";

const RECENTS_STORAGE_KEY = "isp_search_recents_v1";

type ResultCategory =
  | "all"
  | "pages"
  | "reports"
  | "settings"
  | "actions"
  | "accounts"
  | "parties"
  | "items"
  | "entries";

const CATEGORY_LABELS: Record<ResultCategory, string> = {
  all: "All",
  pages: "Pages",
  reports: "Reports",
  settings: "Settings",
  actions: "Actions",
  accounts: "Accounts",
  parties: "Parties",
  items: "Items",
  entries: "Entries",
};

interface UnifiedSearchItem {
  id: string;
  category: Exclude<ResultCategory, "all">;
  title: string;
  description: string;
  kindTag: string;
  shortcut?: string;
  href?: string;
  actionId?: string;
  manifestId?: string;
  targetKey?: string;
  isStarred?: boolean;
  moduleBadgeId?: ModuleBadgeId;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  isAiSuggested?: boolean;
}

const MODULE_OVERVIEW_BADGE_BY_HREF = new Map<string, ModuleBadgeId>(
  APP_MODULES.map((m) => [m.overviewHref, m.id] as const),
);

interface RemoteSearchResponse {
  vouchers: Array<{
    id: string;
    voucherNumber: string;
    voucherType: string;
    date: string;
    partyName: string | null;
    totalAmount?: string | null;
    status?: string;
  }>;
  accounts: Array<{
    id: string;
    name: string;
    code?: string | null;
    gstin: string | null;
  }>;
  parties: Array<{
    id: string;
    name: string;
    gstin: string | null;
    partyType?: string | null;
    phone?: string | null;
    stateCode?: string | null;
  }>;
  items: Array<{
    id: string;
    name: string;
    hsnSac: string | null;
    gstRate?: string | null;
    baseUnit?: string | null;
    standardSellingPrice?: string | null;
  }>;
}

const SUGGESTED_ACTION_IDS = [
  "action.new.sale",
  "action.new.purchase",
  "action.new.receipt",
  "action.new.account",
  "action.new.party",
];

function manifestKindToCategory(
  kind: NavEntry["kind"],
): Exclude<ResultCategory, "all"> {
  if (kind === "report") return "reports";
  if (kind === "setting") return "settings";
  if (kind === "action") return "actions";
  return "pages";
}

function entryToUnifiedItem(
  entry: NavEntry,
  options?: {
    isAiSuggested?: boolean;
    isStarred?: boolean;
  },
): UnifiedSearchItem {
  const parent = entry.parentId ? NAV_BY_ID.get(entry.parentId) : undefined;
  const title = parent ? `${parent.title} › ${entry.title}` : entry.title;
  const targetKey =
    entry.kind === "report" && entry.id.startsWith("report.")
      ? `report:${entry.id.slice(7)}`
      : `nav:${entry.id}`;
  const resolvedHref = resolveEntryHref(entry);
  const cleanHref =
    (resolvedHref.split(/[?#]/)[0] || "/").replace(/\/+$/, "") || "/";
  const moduleBadgeId =
    entry.kind === "page"
      ? MODULE_OVERVIEW_BADGE_BY_HREF.get(cleanHref)
      : undefined;
  return {
    id: `nav:${entry.id}`,
    category: manifestKindToCategory(entry.kind),
    title,
    description: entry.description,
    kindTag:
      entry.kind === "page"
        ? "Page"
        : entry.kind === "report"
          ? "Report"
          : entry.kind === "setting"
            ? "Setting"
            : "Action",
    shortcut: entry.shortcut,
    href: resolvedHref,
    actionId: entry.actionId,
    manifestId: entry.id,
    targetKey,
    isStarred: options?.isStarred,
    moduleBadgeId,
    icon: getNavIcon(entry.icon),
    isAiSuggested: options?.isAiSuggested,
  };
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const segments = splitHighlightSegments(text, query);
  return (
    <span className="inline">
      {segments.map((seg, i) =>
        seg.match ? (
          <mark
            key={i}
            className="inline bg-transparent font-semibold text-foreground"
          >
            {seg.text}
          </mark>
        ) : (
          <React.Fragment key={i}>{seg.text}</React.Fragment>
        ),
      )}
    </span>
  );
}

function readRecents(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string").slice(0, 8)
      : [];
  } catch {
    return [];
  }
}

function pushRecent(id: string): string[] {
  const next = [id, ...readRecents().filter((x) => x !== id)].slice(0, 8);
  try {
    window.localStorage.setItem(RECENTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function CommandPalette({
  initialTenant,
}: {
  initialTenant?: Tenant | null;
}) {
  const router = useRouter();
  const pathname = useCompanyPathname();
  const hrefFor = useCompanyHref(initialTenant?.handle);
  const { ask, setOpen: setAiOpen } = useAiPanel();
  const {
    commandOpen,
    setCommandOpen,
    hideAdvanced,
    cpcEnabled,
    toggleCollapsed,
    notifyNavigationStart,
  } = useShell();
  const fav = useOptionalFavorites();

  const [query, setQuery] = React.useState("");
  const [activeCategory, setActiveCategory] =
    React.useState<ResultCategory>("all");
  const [hiddenCategories, setHiddenCategories] = React.useState<
    Set<Exclude<ResultCategory, "all">>
  >(() => new Set());
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [recentIds, setRecentIds] = React.useState<string[]>([]);

  // Tier 2 remote search state
  const [remoteLoading, setRemoteLoading] = React.useState(false);
  const [remoteError, setRemoteError] = React.useState(false);
  const [remoteData, setRemoteData] =
    React.useState<RemoteSearchResponse | null>(null);

  // Tier 3 AI router state
  const [aiLoading, setAiLoading] = React.useState(false);
  const [aiIds, setAiIds] = React.useState<string[]>([]);

  const inputRef = React.useRef<HTMLInputElement | null>(null);

  const trimmedStart = query.trimStart();
  const isActionPrefix = trimmedStart.startsWith(">");
  const isRoutePrefix = trimmedStart.startsWith("/");
  const effectiveQuery = stripCommandPrefix(query);

  // Reset state & focus input when opened
  React.useEffect(() => {
    if (commandOpen) {
      setRecentIds(readRecents());
      setActiveCategory("all");
      setActiveIndex(0);
      window.requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      setQuery("");
      setRemoteData(null);
      setRemoteError(false);
      setAiIds([]);
      setAiLoading(false);
    }
  }, [commandOpen]);

  // Tier 2: Debounced 150ms server search with AbortController (skipped for > action or / route prefixes)
  React.useEffect(() => {
    if (
      !commandOpen ||
      isActionPrefix ||
      isRoutePrefix ||
      effectiveQuery.length < 2
    ) {
      setRemoteData(null);
      setRemoteLoading(false);
      setRemoteError(false);
      return;
    }

    const controller = new AbortController();
    setRemoteLoading(true);
    setRemoteError(false);

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(effectiveQuery)}`,
          {
            signal: controller.signal,
            headers: initialTenant?.handle
              ? { "x-isp-company-handle": initialTenant.handle }
              : undefined,
          },
        );
        if (!res.ok) {
          setRemoteError(true);
          setRemoteData(null);
          return;
        }
        const json = (await res.json()) as RemoteSearchResponse;
        setRemoteData(json);
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setRemoteError(true);
        }
      } finally {
        if (!controller.signal.aborted) setRemoteLoading(false);
      }
    }, 150);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    commandOpen,
    isActionPrefix,
    isRoutePrefix,
    effectiveQuery,
    initialTenant?.handle,
  ]);

  // Tier 3: Automatic AI routing when query has 4+ words or ends with '?'
  React.useEffect(() => {
    const wordCount = effectiveQuery.split(/\s+/).filter(Boolean).length;
    const looksNaturalLanguage =
      !isActionPrefix &&
      !isRoutePrefix &&
      (wordCount >= 4 || effectiveQuery.endsWith("?"));
    if (!commandOpen || !looksNaturalLanguage) {
      setAiIds([]);
      setAiLoading(false);
      return;
    }

    const controller = new AbortController();
    setAiLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch("/api/search/ai", {
          method: "POST",
          signal: controller.signal,
          headers: {
            "Content-Type": "application/json",
            ...(initialTenant?.handle
              ? { "x-isp-company-handle": initialTenant.handle }
              : {}),
          },
          body: JSON.stringify({
            query: effectiveQuery,
            pathname,
            hideAdvanced,
            financialYear: initialTenant?.activeFyName ?? undefined,
            stateCode: initialTenant?.stateCode ?? undefined,
          }),
        });
        if (!res.ok) return;
        const json = (await res.json()) as {
          intent?: string;
          targetIds?: string[];
        };
        if (Array.isArray(json.targetIds) && json.targetIds.length > 0) {
          setAiIds(json.targetIds);
        } else {
          setAiIds([]);
        }
      } catch {
        // Silent fallback to Tier 1
      } finally {
        if (!controller.signal.aborted) setAiLoading(false);
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    commandOpen,
    isActionPrefix,
    isRoutePrefix,
    effectiveQuery,
    pathname,
    hideAdvanced,
    initialTenant,
  ]);

  // Build star action items ("Star this page" / "Unstar this page" / "Manage starred")
  const starActionItems = React.useMemo<UnifiedSearchItem[]>(() => {
    if (!fav || !fav.favoritesEnabled) return [];
    const list: UnifiedSearchItem[] = [];
    const candidate = fav.currentPageCandidate;
    if (candidate) {
      const starred = fav.isStarred(candidate.targetKey);
      list.push({
        id: "action:star.toggle-current",
        category: "actions",
        title: starred
          ? `Unstar this page (${candidate.label})`
          : `Star this page (${candidate.label})`,
        description: starred
          ? "Remove the current page from your Starred shortcuts."
          : "Pin the current page to your Starred shortcuts at the top of the sidebar.",
        kindTag: "Action",
        shortcut: "Alt+Shift+S",
        actionId: "star.toggle-current",
        icon: starred ? StarFilledIcon : StarIcon,
      });
    }
    list.push({
      id: "action:star.manage",
      category: "actions",
      title: "Manage starred",
      description: "Reorder, rename, or remove your Starred shortcuts.",
      kindTag: "Action",
      actionId: "star.manage",
      icon: StarFilledIcon,
    });
    return list;
  }, [fav]);

  // Build unified items list when query is non-empty (or `>` action mode)
  const allItems = React.useMemo<UnifiedSearchItem[]>(() => {
    if (!query.trim()) return [];

    // `>` prefix: filter strictly to actions (manifest actions + createActions + star actions)
    if (isActionPrefix) {
      const q = effectiveQuery.toLowerCase();
      const manifestActions = NAV_MANIFEST.filter(
        (e) =>
          e.kind === "action" &&
          (!hideAdvanced || !e.advanced) &&
          (!e.cpcOnly || cpcEnabled),
      ).map((e) => entryToUnifiedItem(e));
      const seenHrefs = new Set(
        manifestActions
          .map((a) => a.href)
          .filter((h): h is string => Boolean(h)),
      );
      const createActions = getVisibleCreateActions({
        hideAdvanced,
      })
        .filter((act) => !seenHrefs.has(act.href))
        .map<UnifiedSearchItem>((act) => ({
          id: `create:${act.id}`,
          category: "actions",
          title: `New ${act.label}`,
          description: act.description,
          kindTag: "Action",
          href: act.href,
          icon: getNavIcon(act.icon),
        }));
      const combined = [
        ...manifestActions,
        ...createActions,
        ...starActionItems,
      ];
      if (!q) return combined;
      return combined.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q),
      );
    }

    // `/` prefix: quick-jump navigation routes across pages, reports, and settings
    if (isRoutePrefix) {
      const candidates: NavEntry[] = effectiveQuery
        ? searchLocalManifest(effectiveQuery, {
            hideAdvanced,
            cpcEnabled,
            recentIds,
            limit: 40,
          }).map((h) => h.entry)
        : NAV_MANIFEST.filter(
            (e) =>
              e.kind !== "action" &&
              (!hideAdvanced || !e.advanced) &&
              (!e.cpcOnly || cpcEnabled),
          ).slice(0, 24);

      return candidates
        .filter((e) => e.kind !== "action")
        .map((e) => {
          const tKey =
            e.kind === "report" && e.id.startsWith("report.")
              ? `report:${e.id.slice(7)}`
              : `nav:${e.id}`;
          return entryToUnifiedItem(e, { isStarred: fav?.isStarred(tKey) });
        })
        .filter((item) => !hiddenCategories.has(item.category));
    }

    const localHits = searchLocalManifest(effectiveQuery, {
      hideAdvanced,
      cpcEnabled,
      recentIds,
      limit: 30,
    });

    const seenManifest = new Set<string>();
    const items: UnifiedSearchItem[] = [];

    // AI-routed manifest suggestions at top when present
    for (const id of aiIds) {
      const entry = NAV_BY_ID.get(id);
      if (!entry || seenManifest.has(id)) continue;
      if (entry.cpcOnly && !cpcEnabled) continue;
      seenManifest.add(id);
      const tKey =
        entry.kind === "report" && entry.id.startsWith("report.")
          ? `report:${entry.id.slice(7)}`
          : `nav:${entry.id}`;
      items.push(
        entryToUnifiedItem(entry, {
          isAiSuggested: true,
          isStarred: fav?.isStarred(tKey),
        }),
      );
    }

    // Matching star actions when searching "star" / "manage starred"
    const qLower = effectiveQuery.toLowerCase();
    for (const starAct of starActionItems) {
      if (
        starAct.title.toLowerCase().includes(qLower) ||
        starAct.description.toLowerCase().includes(qLower)
      ) {
        items.push(starAct);
      }
    }

    // Tier 1 local instant results
    for (const hit of localHits) {
      if (seenManifest.has(hit.entry.id)) continue;
      seenManifest.add(hit.entry.id);
      const tKey =
        hit.entry.kind === "report" && hit.entry.id.startsWith("report.")
          ? `report:${hit.entry.id.slice(7)}`
          : `nav:${hit.entry.id}`;
      items.push(
        entryToUnifiedItem(hit.entry, {
          isStarred: fav?.isStarred(tKey),
        }),
      );
    }

    // Smart GSTIN & HSN/SAC intent recognition (instant client-side recognition)
    const cleanQueryUpper = effectiveQuery
      .trim()
      .replace(/\s+/g, "")
      .toUpperCase();
    const isGstinCandidate = /^[0-9]{2}[A-Z0-9]{13}$/.test(cleanQueryUpper);
    if (isGstinCandidate) {
      const gstCheck = validateGstin(cleanQueryUpper);
      const exactPartyMatch = remoteData?.parties?.some(
        (p) => (p.gstin ?? "").toUpperCase() === cleanQueryUpper,
      );
      if (gstCheck.valid) {
        if (!exactPartyMatch) {
          items.push({
            id: `intent:gstin-customer:${cleanQueryUpper}`,
            category: "actions",
            title: `Add customer with GSTIN ${cleanQueryUpper}`,
            description: `${gstCheck.stateName} (${gstCheck.stateCode}) · PAN ${gstCheck.pan} · Auto-fetch details`,
            kindTag: "GSTIN",
            href: `/sales/customers?new=1&gstin=${encodeURIComponent(cleanQueryUpper)}`,
            icon: BuildingIcon,
          });
          items.push({
            id: `intent:gstin-supplier:${cleanQueryUpper}`,
            category: "actions",
            title: `Add supplier with GSTIN ${cleanQueryUpper}`,
            description: `${gstCheck.stateName} (${gstCheck.stateCode}) · PAN ${gstCheck.pan} · Auto-fetch details`,
            kindTag: "GSTIN",
            href: `/purchases/suppliers?new=1&gstin=${encodeURIComponent(cleanQueryUpper)}`,
            icon: BuildingIcon,
          });
        }
        items.push({
          id: `intent:gstin-compliance:${cleanQueryUpper}`,
          category: "settings",
          title: `Check GST compliance for ${cleanQueryUpper}`,
          description: `${gstCheck.stateName} (${gstCheck.stateCode}) · Open GST compliance hub`,
          kindTag: "GST",
          href: "/gst/compliance",
          icon: CalculatorIcon,
        });
      } else {
        items.push({
          id: `intent:gstin-invalid:${cleanQueryUpper}`,
          category: "actions",
          title: `Invalid GSTIN ${cleanQueryUpper}`,
          description:
            gstCheck.reason ??
            "Check the 15-character GSTIN format and checksum.",
          kindTag: "Check",
          actionId: "ai.ask.query",
          icon: BuildingIcon,
        });
      }
    } else if (/^\d{4,8}$/.test(effectiveQuery.trim())) {
      const hsnCode = effectiveQuery.trim();
      const hsnMatches = suggestHsnMatches({ searchQuery: hsnCode, limit: 3 });
      for (const hsn of hsnMatches) {
        items.push({
          id: `intent:hsn:${hsn.code}`,
          category: "items",
          title: `${hsn.isService ? "SAC" : "HSN"} ${hsn.code} · ${hsn.gstRate}% GST`,
          description: `${hsn.description} · Create item or check rate`,
          kindTag: hsn.isService ? "SAC" : "HSN",
          href: `/items/new?hsn=${encodeURIComponent(hsn.code)}`,
          icon: TagIcon,
        });
      }
      if (!hsnMatches.some((h) => h.code === hsnCode)) {
        const isSac = hsnCode.startsWith("99");
        items.push({
          id: `intent:hsn-custom:${hsnCode}`,
          category: "actions",
          title: `Create ${isSac ? "service" : "item"} with ${isSac ? "SAC" : "HSN"} ${hsnCode}`,
          description: "Prefills HSN/SAC code on a new catalog item.",
          kindTag: isSac ? "SAC" : "HSN",
          href: `/items/new?hsn=${encodeURIComponent(hsnCode)}`,
          icon: TagIcon,
        });
      }
      items.push({
        id: `intent:hsn-rates:${hsnCode}`,
        category: "settings",
        title: `Open GST tax rates for ${hsnCode}`,
        description: "Review CGST, SGST, IGST & Cess slabs in GST settings.",
        kindTag: "GST",
        href: "/gst/rates",
        icon: CalculatorIcon,
      });
    }

    // Tier 2 remote entity results
    if (remoteData) {
      for (const acc of remoteData.accounts) {
        items.push({
          id: `account:${acc.id}`,
          category: "accounts",
          title: acc.name,
          description:
            [
              acc.code ? `Code ${acc.code}` : null,
              acc.gstin ? `GSTIN ${acc.gstin}` : null,
            ]
              .filter(Boolean)
              .join(" · ") || "Ledger account",
          kindTag: "Account",
          href: `/reports/ledger?account=${acc.id}`,
          icon: BookOpenIcon,
        });
      }
      for (const party of remoteData.parties) {
        const partyKindLabel =
          party.partyType === "debtor"
            ? "Customer"
            : party.partyType === "creditor"
              ? "Supplier"
              : "Party";
        const partyHref =
          party.partyType === "debtor"
            ? `/sales/customers/${party.id}`
            : party.partyType === "creditor"
              ? `/purchases/suppliers/${party.id}`
              : `/parties/${party.id}`;
        items.push({
          id: `party:${party.id}`,
          category: "parties",
          title: party.name,
          description:
            [
              partyKindLabel,
              party.gstin ? `GSTIN ${party.gstin}` : null,
              party.phone ?? null,
            ]
              .filter(Boolean)
              .join(" · ") || partyKindLabel,
          kindTag: partyKindLabel,
          href: partyHref,
          icon: UsersIcon,
        });
      }
      for (const item of remoteData.items) {
        items.push({
          id: `item:${item.id}`,
          category: "items",
          title: item.name,
          description:
            [
              item.hsnSac ? `HSN/SAC ${item.hsnSac}` : null,
              item.gstRate ? `GST ${item.gstRate}%` : null,
              item.standardSellingPrice
                ? `₹${item.standardSellingPrice}`
                : null,
            ]
              .filter(Boolean)
              .join(" · ") || "Catalog item",
          kindTag: "Item",
          href: `/items/${item.id}`,
          icon: PackageIcon,
        });
      }
      for (const v of remoteData.vouchers) {
        items.push({
          id: `voucher:${v.id}`,
          category: "entries",
          title: `${v.voucherNumber}${v.partyName ? ` · ${v.partyName}` : ""}`,
          description: `${formatVoucherType(v.voucherType, "founder")} · ${v.date}${v.totalAmount ? ` · ₹${v.totalAmount}` : ""}`,
          kindTag: "Entry",
          href: `/vouchers/${v.id}`,
          icon: FileTextIcon,
        });
      }
    }

    return items.filter((item) => !hiddenCategories.has(item.category));
  }, [
    query,
    isActionPrefix,
    isRoutePrefix,
    effectiveQuery,
    hideAdvanced,
    cpcEnabled,
    recentIds,
    aiIds,
    remoteData,
    hiddenCategories,
    starActionItems,
    fav,
  ]);

  // Empty-query state: Starred -> Recent -> Suggested actions (no raw paths)
  const emptyStateItems = React.useMemo(() => {
    const starred: UnifiedSearchItem[] = (fav?.visibleFavorites ?? []).map(
      (f) => ({
        id: `starred:${f.targetKey}`,
        category: f.targetType === "report" ? "reports" : "pages",
        title: f.parentLabel ? `${f.parentLabel} › ${f.label}` : f.label,
        description: f.parentLabel
          ? `${f.parentLabel} · Starred shortcut`
          : "Starred shortcut",
        kindTag: "Starred",
        href: f.href,
        targetKey: f.targetKey,
        isStarred: true,
        icon: getNavIcon(f.icon),
      }),
    );

    const starredKeys = new Set(
      (fav?.visibleFavorites ?? []).map((f) => f.targetKey),
    );

    const recentFromVisits: UnifiedSearchItem[] = (fav?.recents ?? [])
      .filter((r) => !starredKeys.has(r.targetKey))
      .map((r) => ({
        id: `recent:${r.targetKey}`,
        category: "pages",
        title: r.parentTitle ? `${r.parentTitle} › ${r.title}` : r.title,
        description: r.parentTitle
          ? `${r.parentTitle} · Recently visited`
          : "Recently visited",
        kindTag: "Recent",
        href: r.href,
        targetKey: r.targetKey,
        icon: getNavIcon(r.icon),
      }));

    const recentFromSearch: UnifiedSearchItem[] = recentIds
      .map((id) => NAV_BY_ID.get(id))
      .filter((e): e is NavEntry => Boolean(e))
      .filter((e) => (e.cpcOnly ? cpcEnabled : true))
      .filter(
        (e) =>
          !starredKeys.has(`nav:${e.id}`) &&
          !recentFromVisits.some((r) => r.targetKey === `nav:${e.id}`),
      )
      .map((e) => entryToUnifiedItem(e));

    const recents = [...recentFromVisits, ...recentFromSearch].slice(0, 6);

    const suggested: UnifiedSearchItem[] = [
      ...SUGGESTED_ACTION_IDS.map((id) => NAV_BY_ID.get(id))
        .filter((e): e is NavEntry => Boolean(e))
        .map((e) => entryToUnifiedItem(e)),
      ...starActionItems,
    ];

    return { starred, recents, suggested };
  }, [
    fav?.visibleFavorites,
    fav?.recents,
    recentIds,
    starActionItems,
    cpcEnabled,
  ]);

  // Live category counts for chips
  const categoryCounts = React.useMemo(() => {
    const counts: Record<ResultCategory, number> = {
      all: allItems.length,
      pages: 0,
      reports: 0,
      settings: 0,
      actions: 0,
      accounts: 0,
      parties: 0,
      items: 0,
      entries: 0,
    };
    for (const item of allItems) {
      counts[item.category]++;
    }
    return counts;
  }, [allItems]);

  const filteredItems = React.useMemo(() => {
    if (!query.trim()) {
      return [
        ...emptyStateItems.starred,
        ...emptyStateItems.recents,
        ...emptyStateItems.suggested,
      ];
    }
    if (isActionPrefix || activeCategory === "all") return allItems;
    return allItems.filter((item) => item.category === activeCategory);
  }, [query, isActionPrefix, emptyStateItems, activeCategory, allItems]);

  React.useEffect(() => {
    if (isActionPrefix || isRoutePrefix) {
      setActiveCategory("all");
    }
  }, [isActionPrefix, isRoutePrefix]);

  React.useEffect(() => {
    if (activeCategory !== "all" && categoryCounts[activeCategory] === 0) {
      setActiveCategory("all");
    }
  }, [activeCategory, categoryCounts]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query, activeCategory]);

  const executeItem = React.useCallback(
    (item: UnifiedSearchItem, openInNewTab = false) => {
      if (item.manifestId) {
        setRecentIds(pushRecent(item.manifestId));
      }
      setCommandOpen(false);

      if (item.actionId === "star.toggle-current") {
        const candidate = fav?.currentPageCandidate;
        if (candidate && fav) {
          void fav.toggleStar({
            targetKey: candidate.targetKey,
            label: candidate.label,
            href: candidate.href,
            icon: candidate.icon,
            parentLabel: candidate.parentLabel,
          });
        }
        return;
      }
      if (item.actionId === "star.manage") {
        fav?.setStarredManagerOpen(true);
        return;
      }
      if (item.actionId === "ai.ask") {
        setAiOpen(true);
        return;
      }
      if (item.actionId === "ai.ask.query") {
        const q = effectiveQuery.trim();
        if (q) ask(q);
        else setAiOpen(true);
        return;
      }
      if (item.actionId === "sidebar.toggle") {
        toggleCollapsed();
        return;
      }
      if (item.actionId === "company.switch") {
        router.push("/choose");
        return;
      }
      if (item.href) {
        const dest = hrefFor(item.href);
        if (openInNewTab && typeof window !== "undefined") {
          window.open(dest, "_blank", "noopener,noreferrer");
        } else {
          notifyNavigationStart(dest);
          router.push(dest);
        }
      }
    },
    [
      ask,
      effectiveQuery,
      fav,
      hrefFor,
      notifyNavigationStart,
      router,
      setAiOpen,
      setCommandOpen,
      toggleCollapsed,
    ],
  );

  const handleAskScout = React.useCallback(() => {
    const q = effectiveQuery;
    setCommandOpen(false);
    if (q) {
      ask(q);
    } else {
      setAiOpen(true);
    }
  }, [ask, effectiveQuery, setAiOpen, setCommandOpen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      const chosen = filteredItems[activeIndex];
      if (chosen && chosen.href) {
        executeItem(chosen, true);
      } else {
        handleAskScout();
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredItems.length === 0 ? 0 : (prev + 1) % filteredItems.length,
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) =>
        filteredItems.length === 0
          ? 0
          : (prev - 1 + filteredItems.length) % filteredItems.length,
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      const chosen = filteredItems[activeIndex];
      if (chosen) {
        executeItem(chosen, false);
      } else if (query.trim()) {
        handleAskScout();
      }
    }
  };

  // Group filtered items for display
  const groupedSections = React.useMemo(() => {
    if (!query.trim()) {
      const sections: Array<{ label: string; items: UnifiedSearchItem[] }> = [];
      if (emptyStateItems.starred.length > 0) {
        sections.push({ label: "Starred", items: emptyStateItems.starred });
      }
      if (emptyStateItems.recents.length > 0) {
        sections.push({ label: "Recent", items: emptyStateItems.recents });
      }
      if (emptyStateItems.suggested.length > 0) {
        sections.push({
          label: "Suggested actions",
          items: emptyStateItems.suggested,
        });
      }
      return sections;
    }

    const seen = new Map<Exclude<ResultCategory, "all">, UnifiedSearchItem[]>();
    for (const item of filteredItems) {
      const bucket = seen.get(item.category);
      if (bucket) {
        bucket.push(item);
      } else {
        seen.set(item.category, [item]);
      }
    }
    const sections: Array<{ label: string; items: UnifiedSearchItem[] }> = [];
    for (const [cat, groupItems] of seen.entries()) {
      sections.push({ label: CATEGORY_LABELS[cat], items: groupItems });
    }
    return sections;
  }, [query, emptyStateItems, filteredItems]);

  const flatIndexMap = React.useMemo(() => {
    const map = new Map<string, number>();
    let idx = 0;
    for (const sec of groupedSections) {
      for (const item of sec.items) {
        map.set(item.id, idx++);
      }
    }
    return map;
  }, [groupedSections]);

  const activeItemId = filteredItems[activeIndex]?.id;

  React.useEffect(() => {
    if (!commandOpen || !activeItemId) return;
    const el = document.getElementById(`cmd-opt-${activeItemId}`);
    el?.scrollIntoView({ block: "nearest" });
  }, [commandOpen, activeItemId]);

  return (
    <Dialog open={commandOpen} onOpenChange={setCommandOpen}>
      <DialogPopup
        showCloseButton={false}
        bottomStickOnMobile={false}
        className="fixed top-[12vh] left-1/2 flex max-h-palette w-palette-mobile max-w-160 -translate-x-1/2 translate-y-0 flex-col overflow-hidden rounded-modal bg-card p-0 text-foreground shadow-dialog"
      >
        {/* Header search input */}
        <div className="flex min-h-13 shrink-0 items-center gap-2.5 border-b border-border/50 px-4 py-2.5">
          <SearchIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-foreground/80"
          />
          {isRoutePrefix && (
            <Badge variant="info-light" className="shrink-0">
              / Routes
            </Badge>
          )}
          {isActionPrefix && (
            <Badge variant="secondary" className="shrink-0">
              &gt; Actions
            </Badge>
          )}
          <Input
            ref={inputRef}
            unstyled
            role="combobox"
            aria-expanded="true"
            aria-controls="command-search-listbox"
            aria-activedescendant={
              activeItemId ? `cmd-opt-${activeItemId}` : undefined
            }
            aria-label="Search pages, reports, settings, accounts, parties, items"
            placeholder="Search pages, parties, items, GSTIN, or entries…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            className="flex-1 text-sm"
          />
          {query && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon-sm"
                    aria-label="Clear search"
                    onClick={() => {
                      setQuery("");
                      inputRef.current?.focus();
                    }}
                    className="size-7 rounded-full text-muted-foreground hover:text-foreground"
                  >
                    <XIcon className="size-4" aria-hidden="true" />
                  </Button>
                }
              />
              <TooltipPopup>Clear search</TooltipPopup>
            </Tooltip>
          )}
          <Popover>
            <Tooltip>
              <PopoverTrigger
                render={
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant={
                          hiddenCategories.size > 0 ? "secondary" : "tertiary"
                        }
                        size="icon-sm"
                        aria-label="Filter result types"
                        className="size-7 rounded-full text-muted-foreground hover:text-foreground"
                      />
                    }
                  />
                }
              >
                <FilterIcon className="size-4" aria-hidden="true" />
              </PopoverTrigger>
              <TooltipPopup>Filter result types</TooltipPopup>
            </Tooltip>
            <PopoverContent
              align="end"
              sideOffset={6}
              className="w-52 rounded-xl bg-surface p-2 text-foreground shadow-dialog"
            >
              <div className="px-2 py-1 text-xs font-medium text-muted-foreground">
                Include result types
              </div>
              {(
                [
                  "pages",
                  "reports",
                  "settings",
                  "actions",
                  "accounts",
                  "parties",
                  "items",
                  "entries",
                ] as const
              ).map((cat) => {
                const enabled = !hiddenCategories.has(cat);
                return (
                  <label
                    key={cat}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-muted/50"
                  >
                    <Checkbox
                      checked={enabled}
                      onCheckedChange={(checked) => {
                        setHiddenCategories((prev) => {
                          const next = new Set(prev);
                          if (checked) next.delete(cat);
                          else next.add(cat);
                          return next;
                        });
                      }}
                    />
                    <span>{CATEGORY_LABELS[cat]}</span>
                  </label>
                );
              })}
            </PopoverContent>
          </Popover>
        </div>

        {/* Result-type chips with live counts (Shopify soft-chip style) */}
        {query.trim().length > 0 &&
          categoryCounts.all > 0 &&
          !isActionPrefix && (
            <div className="flex shrink-0 flex-wrap items-center gap-1.5 px-4 pt-2.5 pb-1">
              {(Object.keys(CATEGORY_LABELS) as ResultCategory[]).map((cat) => {
                const count = categoryCounts[cat];
                if (cat !== "all" && count === 0) return null;
                const isSelected = activeCategory === cat;
                return (
                  <Button
                    key={cat}
                    type="button"
                    size="sm"
                    aria-pressed={isSelected}
                    variant="tertiary"
                    onClick={() => setActiveCategory(cat)}
                    className={cn(
                      "h-7 rounded-lg px-2.5 text-xs font-medium tabular-nums shadow-none",
                      isSelected
                        ? "bg-primary-subtle text-primary-subtle-foreground hover:bg-primary-subtle"
                        : "bg-surface-secondary text-foreground hover:bg-muted",
                    )}
                  >
                    <span>{CATEGORY_LABELS[cat]}</span>
                    <span
                      className={cn(
                        isSelected
                          ? "text-primary-subtle-foreground/80"
                          : "text-muted-foreground",
                      )}
                    >
                      {count}
                    </span>
                  </Button>
                );
              })}
            </div>
          )}

        {/* Results listbox */}
        <div
          id="command-search-listbox"
          role="listbox"
          className="min-h-0 max-h-105 flex-1 overflow-y-auto px-2.5 py-2"
        >
          {groupedSections.map((section) => (
            <div key={section.label} className="mb-2 last:mb-0">
              {!query.trim() && (
                <div className="px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  {section.label}
                </div>
              )}
              <div className="flex flex-col gap-0.5">
                {section.items.map((item) => {
                  const Icon = item.icon;
                  const idx = flatIndexMap.get(item.id) ?? -1;
                  const isActive = idx === activeIndex;
                  return (
                    <Button
                      key={item.id}
                      id={`cmd-opt-${item.id}`}
                      role="option"
                      aria-selected={isActive}
                      type="button"
                      variant="tertiary"
                      inlineSize="fill"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={(e) => executeItem(item, e.ctrlKey || e.metaKey)}
                      className={cn(
                        "h-auto min-h-12 justify-between rounded-xl px-3 py-2 text-left [&>span]:w-full [&>span]:justify-between",
                        isActive
                          ? "bg-surface-secondary"
                          : "hover:bg-surface-secondary/70",
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className={cn(
                            "flex size-6 shrink-0 items-center justify-center",
                            item.isAiSuggested
                              ? "text-primary"
                              : "text-foreground",
                          )}
                        >
                          {item.moduleBadgeId ? (
                            <ModuleBadgeIcon
                              module={item.moduleBadgeId}
                              variant="medallion"
                              surface="none"
                              size="xs"
                            />
                          ) : (
                            <Icon aria-hidden={true} />
                          )}
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span
                              data-cmd-title=""
                              className="truncate text-sm text-foreground"
                            >
                              <HighlightMatch text={item.title} query={query} />
                            </span>
                            {item.isStarred && (
                              <StarFilledIcon
                                className="size-3 shrink-0 text-warning"
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
                            <HighlightMatch
                              text={item.description}
                              query={query}
                            />
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {item.isAiSuggested && (
                          <Badge variant="info-light">Scout</Badge>
                        )}
                        {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
                      </div>
                    </Button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Tier 2 loading row */}
          {remoteLoading && (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground animate-pulse motion-reduce:animate-none">
              <SearchIcon className="size-3.5" aria-hidden="true" />
              <span>Searching your books…</span>
            </div>
          )}

          {/* Tier 3 AI thinking row */}
          {aiLoading && (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground animate-pulse motion-reduce:animate-none">
              <SparklesIcon
                className="size-3.5 text-primary"
                aria-hidden="true"
              />
              <span>Scout is thinking…</span>
            </div>
          )}

          {/* Non-blocking error notice */}
          {remoteError && !remoteLoading && (
            <div className="px-3 py-1.5 text-xs text-muted-foreground">
              Couldn&apos;t search your books. Showing pages only.
            </div>
          )}

          {/* Empty / No results + prominent Ask Scout row (Shopify Ctrl+K style) */}
          {query.trim().length > 0 &&
            filteredItems.length === 0 &&
            !remoteLoading && (
              <div className="cd-motion-fade-up flex flex-col gap-3 px-2 py-4">
                <p className="py-6 text-center text-sm text-muted-foreground">
                  No results for{" "}
                  <span className="font-semibold text-foreground">
                    &ldquo;{query.trim()}&rdquo;
                  </span>
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  inlineSize="fill"
                  onClick={handleAskScout}
                  className="h-auto justify-between rounded-xl px-3.5 py-2.5 text-left"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <SparklesIcon
                      className="size-4 shrink-0 text-ai"
                      aria-hidden="true"
                    />
                    <span className="truncate text-sm font-medium text-foreground">
                      Ask Scout
                    </span>
                  </span>
                  <Kbd className="inline-flex items-center gap-1">
                    <span>Ctrl</span>
                    <CornerDownLeftIcon className="size-3" aria-hidden="true" />
                  </Kbd>
                </Button>
              </div>
            )}
        </div>

        {/* Minimal Shopify-style footer hints bar */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-border/50 bg-card px-4 py-2.5 text-xs text-muted-foreground">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            onClick={handleAskScout}
            className="h-auto gap-1.5 rounded-lg px-1.5 py-0.5 text-xs font-normal text-muted-foreground hover:text-foreground"
          >
            <span>Ask Scout</span>
            <Kbd className="inline-flex items-center gap-1">
              <span>Ctrl</span>
              <CornerDownLeftIcon className="size-3" aria-hidden="true" />
            </Kbd>
          </Button>
          <span className="inline-flex items-center gap-1.5">
            <span>Open</span>
            <Kbd className="inline-flex items-center justify-center">
              <CornerDownLeftIcon className="size-3" aria-hidden="true" />
            </Kbd>
          </span>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
