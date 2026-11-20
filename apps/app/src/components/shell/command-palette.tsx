"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  NAV_BY_ID,
  type NavEntry,
} from "@/config/nav-manifest";
import { searchLocalManifest } from "@/lib/search/local-search";
import type { Tenant } from "@/lib/tenant-context";
import { Badge } from "@indisoftpro/ui/components/reui/badge";
import { Button } from "@indisoftpro/ui/components/ui/button";
import { Checkbox } from "@indisoftpro/ui/components/ui/checkbox";
import {
  Dialog,
  DialogPopup,
} from "@indisoftpro/ui/components/ui/dialog";
import { Input } from "@indisoftpro/ui/components/ui/input";
import { Kbd } from "@indisoftpro/ui/components/ui/kbd";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@indisoftpro/ui/components/ui/popover";
import {
  BookOpenIcon,
  FileTextIcon,
  PackageIcon,
  SearchIcon,
  SlidersIcon,
  SparklesIcon,
  UsersIcon,
  XIcon,
} from "@indisoftpro/ui/components/ui/icons";
import { cn } from "@indisoftpro/ui/lib/utils";
import { useAiPanel } from "./ai-panel-context";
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
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  isAiSuggested?: boolean;
}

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
    gstin: string | null;
  }>;
  parties: Array<{
    id: string;
    name: string;
    gstin: string | null;
  }>;
  items: Array<{
    id: string;
    name: string;
    hsnSac: string | null;
    gstRate?: string | null;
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
  isAiSuggested = false,
): UnifiedSearchItem {
  const parent = entry.parentId ? NAV_BY_ID.get(entry.parentId) : undefined;
  const title = parent ? `${parent.title} › ${entry.title}` : entry.title;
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
    href: entry.href,
    actionId: entry.actionId,
    manifestId: entry.id,
    icon: getNavIcon(entry.icon),
    isAiSuggested,
  };
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <strong className="font-semibold text-foreground">
        {text.slice(idx, idx + q.length)}
      </strong>
      {text.slice(idx + q.length)}
    </>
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
  const pathname = usePathname() || "/";
  const { ask, setOpen: setAiOpen } = useAiPanel();
  const { commandOpen, setCommandOpen, hideAdvanced, toggleCollapsed } =
    useShell();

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

  // Tier 2: Debounced 150ms server search with AbortController
  React.useEffect(() => {
    const trimmed = query.trim();
    if (!commandOpen || trimmed.length < 2) {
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
          `/api/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal },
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
  }, [commandOpen, query]);

  // Tier 3: Automatic AI routing when query has 4+ words or ends with '?'
  React.useEffect(() => {
    const trimmed = query.trim();
    const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
    const looksNaturalLanguage = wordCount >= 4 || trimmed.endsWith("?");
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
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: trimmed,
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
  }, [commandOpen, query, pathname, hideAdvanced, initialTenant]);

  // Build unified items list
  const allItems = React.useMemo<UnifiedSearchItem[]>(() => {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const localHits = searchLocalManifest(trimmed, {
      hideAdvanced,
      recentIds,
      limit: 30,
    });

    const seenManifest = new Set<string>();
    const items: UnifiedSearchItem[] = [];

    // AI-routed manifest suggestions at top when present
    for (const id of aiIds) {
      const entry = NAV_BY_ID.get(id);
      if (!entry || seenManifest.has(id)) continue;
      seenManifest.add(id);
      items.push(entryToUnifiedItem(entry, true));
    }

    // Tier 1 local instant results
    for (const hit of localHits) {
      if (seenManifest.has(hit.entry.id)) continue;
      seenManifest.add(hit.entry.id);
      items.push(entryToUnifiedItem(hit.entry));
    }

    // Tier 2 remote entity results
    if (remoteData) {
      for (const acc of remoteData.accounts) {
        items.push({
          id: `account:${acc.id}`,
          category: "accounts",
          title: acc.name,
          description: acc.gstin ? `Ledger · GSTIN ${acc.gstin}` : "Ledger account",
          kindTag: "Account",
          href: `/reports/ledger?account=${acc.id}`,
          icon: BookOpenIcon,
        });
      }
      for (const party of remoteData.parties) {
        items.push({
          id: `party:${party.id}`,
          category: "parties",
          title: party.name,
          description: party.gstin ? `Party · GSTIN ${party.gstin}` : "Customer / Supplier",
          kindTag: "Party",
          href: `/parties/${party.id}`,
          icon: UsersIcon,
        });
      }
      for (const item of remoteData.items) {
        items.push({
          id: `item:${item.id}`,
          category: "items",
          title: item.name,
          description: [
            item.hsnSac ? `HSN/SAC ${item.hsnSac}` : null,
            item.gstRate ? `GST ${item.gstRate}%` : null,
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
          description: `${v.voucherType.replace(/_/g, " ")} · ${v.date}${v.totalAmount ? ` · ₹${v.totalAmount}` : ""}`,
          kindTag: "Entry",
          href: `/vouchers/${v.id}`,
          icon: FileTextIcon,
        });
      }
    }

    return items.filter((item) => !hiddenCategories.has(item.category));
  }, [query, hideAdvanced, recentIds, aiIds, remoteData, hiddenCategories]);

  // Empty-query state: Recents + Suggested actions
  const emptyStateItems = React.useMemo(() => {
    const recents: UnifiedSearchItem[] = recentIds
      .map((id) => NAV_BY_ID.get(id))
      .filter((e): e is NavEntry => Boolean(e))
      .map((e) => entryToUnifiedItem(e));

    const suggested: UnifiedSearchItem[] = SUGGESTED_ACTION_IDS.map((id) =>
      NAV_BY_ID.get(id),
    )
      .filter((e): e is NavEntry => Boolean(e))
      .map((e) => entryToUnifiedItem(e));

    return { recents, suggested };
  }, [recentIds]);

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
      return [...emptyStateItems.recents, ...emptyStateItems.suggested];
    }
    if (activeCategory === "all") return allItems;
    return allItems.filter((item) => item.category === activeCategory);
  }, [query, emptyStateItems, activeCategory, allItems]);

  // Keep activeIndex in bounds whenever filteredItems change
  React.useEffect(() => {
    setActiveIndex(0);
  }, [query, activeCategory]);

  const executeItem = React.useCallback(
    (item: UnifiedSearchItem) => {
      if (item.manifestId) {
        setRecentIds(pushRecent(item.manifestId));
      }
      setCommandOpen(false);

      if (item.actionId === "ai.ask") {
        setAiOpen(true);
        return;
      }
      if (item.actionId === "sidebar.toggle") {
        toggleCollapsed();
        return;
      }
      if (item.actionId === "theme.toggle") {
        document.documentElement.classList.toggle("dark");
        return;
      }
      if (item.actionId === "company.switch") {
        router.push("/settings/profile");
        return;
      }
      if (item.href) {
        router.push(item.href);
      }
    },
    [router, setAiOpen, setCommandOpen, toggleCollapsed],
  );

  const handleAskIndi = React.useCallback(() => {
    const q = query.trim();
    setCommandOpen(false);
    if (q) {
      ask(q);
    } else {
      setAiOpen(true);
    }
  }, [ask, query, setAiOpen, setCommandOpen]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleAskIndi();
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
        executeItem(chosen);
      } else if (query.trim()) {
        handleAskIndi();
      }
    }
  };

  // Group filtered items for display
  const groupedSections = React.useMemo(() => {
    if (!query.trim()) {
      const sections: Array<{ label: string; items: UnifiedSearchItem[] }> = [];
      if (emptyStateItems.recents.length > 0) {
        sections.push({ label: "Recent", items: emptyStateItems.recents });
      }
      if (emptyStateItems.suggested.length > 0) {
        sections.push({ label: "Suggested", items: emptyStateItems.suggested });
      }
      return sections;
    }

    const order: Array<Exclude<ResultCategory, "all">> = [
      "pages",
      "actions",
      "reports",
      "settings",
      "accounts",
      "parties",
      "items",
      "entries",
    ];
    const sections: Array<{ label: string; items: UnifiedSearchItem[] }> = [];
    for (const cat of order) {
      const groupItems = filteredItems.filter((i) => i.category === cat);
      if (groupItems.length > 0) {
        sections.push({ label: CATEGORY_LABELS[cat], items: groupItems });
      }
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

  return (
    <Dialog open={commandOpen} onOpenChange={setCommandOpen}>
      <DialogPopup
        showCloseButton={false}
        className="top-[12vh] w-[calc(100vw-16px)] max-w-[640px] translate-y-0 overflow-hidden rounded-2xl border border-border bg-surface p-0 text-foreground shadow-dialog"
      >
        {/* Header search input */}
        <div className="flex items-center gap-2 border-b border-border px-3.5 py-2.5">
          <SearchIcon
            aria-hidden="true"
            className="size-4 shrink-0 text-muted-foreground"
          />
          <Input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="command-search-listbox"
            aria-activedescendant={
              activeItemId ? `cmd-opt-${activeItemId}` : undefined
            }
            aria-label="Search pages, reports, settings, accounts, parties, items"
            placeholder="Search pages, reports, settings, accounts, parties, items…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            className="h-9 flex-1 border-0 bg-transparent px-0 text-sm shadow-none ring-0 focus-within:ring-0 focus-visible:ring-0 [&>input]:focus-visible:ring-0"
          />
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
            >
              <XIcon className="size-4" aria-hidden="true" />
            </Button>
          )}
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant={hiddenCategories.size > 0 ? "secondary" : "ghost"}
                  size="icon-xs"
                  aria-label="Filter result types"
                />
              }
            >
              <SlidersIcon className="size-4" aria-hidden="true" />
            </PopoverTrigger>
            <PopoverContent
              align="end"
              sideOffset={6}
              className="w-52 rounded-xl border border-border bg-surface p-2 text-foreground shadow-dialog"
            >
              <div className="px-2 py-1 text-xs font-semibold text-muted-foreground">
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

        {/* Result-type chips with live counts (shown when query is non-empty) */}
        {query.trim().length > 0 && categoryCounts.all > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 px-3.5 py-2">
            {(Object.keys(CATEGORY_LABELS) as ResultCategory[]).map((cat) => {
              const count = categoryCounts[cat];
              if (cat !== "all" && count === 0) return null;
              const isSelected = activeCategory === cat;
              return (
                <Button
                  key={cat}
                  type="button"
                  size="xs"
                  variant={isSelected ? "primary" : "secondary"}
                  onClick={() => setActiveCategory(cat)}
                  className="h-6 rounded-full px-2.5 text-xs font-medium tabular-nums"
                >
                  {CATEGORY_LABELS[cat]}{" "}
                  <span className="opacity-75">{count}</span>
                </Button>
              );
            })}
          </div>
        )}

        {/* Results listbox */}
        <div
          id="command-search-listbox"
          role="listbox"
          className="max-h-[420px] overflow-y-auto px-2 py-2"
        >
          {groupedSections.map((section) => (
            <div key={section.label} className="mb-2 last:mb-0">
              <div className="px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
                {section.label}
              </div>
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
                      variant="ghost"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => executeItem(item)}
                      className={cn(
                        "flex h-auto w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left font-normal transition-colors duration-[var(--motion-fast)]",
                        isActive ? "bg-muted" : "hover:bg-muted/60",
                      )}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <Icon
                          aria-hidden={true}
                          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                        />
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm text-foreground">
                            <HighlightMatch text={item.title} query={query} />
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
                          <Badge variant="info-light" size="xs">
                            Indi
                          </Badge>
                        )}
                        <span className="text-[11px] text-muted-foreground">
                          {item.kindTag}
                        </span>
                        {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
                      </div>
                    </Button>
                  );
                })}
              </div>
            </div>
          ))}

          {/* Tier 2 loading row (does not shift local rows above) */}
          {remoteLoading && (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground animate-pulse">
              <SearchIcon className="size-3.5" aria-hidden="true" />
              <span>Searching your books…</span>
            </div>
          )}

          {/* Tier 3 AI thinking row */}
          {aiLoading && (
            <div className="flex items-center gap-2 px-3 py-2 text-xs text-muted-foreground animate-pulse">
              <SparklesIcon className="size-3.5 text-primary" aria-hidden="true" />
              <span>Indi is thinking…</span>
            </div>
          )}

          {/* Non-blocking error notice */}
          {remoteError && !remoteLoading && (
            <div className="px-3 py-1.5 text-xs text-muted-foreground">
              Couldn&apos;t search your books. Showing pages only.
            </div>
          )}

          {/* Empty / No results + prominent Ask Indi row */}
          {query.trim().length > 0 &&
            filteredItems.length === 0 &&
            !remoteLoading && (
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <p className="text-xs text-muted-foreground">
                  No matching pages or records for &ldquo;{query.trim()}&rdquo;.
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAskIndi}
                  className="gap-1.5"
                >
                  <SparklesIcon className="size-3.5 text-primary" aria-hidden="true" />
                  <span>Ask Indi: &ldquo;{query.trim()}&rdquo;</span>
                </Button>
              </div>
            )}
        </div>

        {/* Footer hints bar (matching Shopify keycap style) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/30 px-3.5 py-2 text-xs text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={handleAskIndi}
              className="h-auto gap-1.5 px-1 py-0.5 text-xs font-normal text-muted-foreground hover:text-foreground"
            >
              <span>Ask Indi</span>
              <Kbd>Ctrl ↵</Kbd>
            </Button>
            <span className="hidden items-center gap-1 sm:inline-flex">
              <Kbd>↑</Kbd>
              <Kbd>↓</Kbd>
              <span>navigate</span>
            </span>
            <span className="hidden items-center gap-1 sm:inline-flex">
              <Kbd>Esc</Kbd>
              <span>Close</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1">
            <span>Open</span>
            <Kbd>↵</Kbd>
          </span>
        </div>
      </DialogPopup>
    </Dialog>
  );
}
