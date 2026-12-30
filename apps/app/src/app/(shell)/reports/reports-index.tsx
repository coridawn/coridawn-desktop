"use client";

import { Button } from "@coridawn/ui/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@coridawn/ui/components/ui/empty";
import { Input } from "@coridawn/ui/components/ui/input";
import {
  ArrowRightIcon,
  BarChart3Icon,
  SearchIcon,
  StarIcon,
  TableIcon,
  TrendingUpIcon,
} from "@coridawn/ui/components/ui/icons";
import { Illustration } from "@coridawn/ui/components/ui/illustration";
import { useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useCompanyHref } from "@/lib/company-urls";
import { SceneHeader } from "@/components/shell/scene-header";
import { useAssistantPageContext } from "@/components/shell/ai-panel-context";
import { useOptionalShell } from "@/components/shell/shell-context";
import {
  reportCatalogue,
  reportGroups,
  type ReportDefinition,
} from "@/lib/report-catalogue";

const FAVOURITES = "indisoftpro:report-favourites";
const RECENT = "indisoftpro:report-recent";
const SYNC = "indisoftpro:local-store";
const EMPTY: string[] = [];

const cache = new Map<string, { raw: string | null; ids: string[] }>();

/**
 * Favourites and recently viewed are per person on this device, so they live in
 * the browser. A stored snapshot keeps useSyncExternalStore honest: the same
 * array comes back until the raw value changes, and the server snapshot is the
 * empty list, so nothing hydrates a star the visitor has not earned yet.
 */
function readIds(key: string): string[] {
  const raw = window.localStorage.getItem(key);
  const hit = cache.get(key);
  if (hit && hit.raw === raw) return hit.ids;
  let ids: string[] = [];
  try {
    const parsed: unknown = JSON.parse(raw ?? "[]");
    if (Array.isArray(parsed))
      ids = parsed.filter((id) => typeof id === "string");
  } catch {
    ids = [];
  }
  cache.set(key, { raw, ids });
  return ids;
}

function writeIds(key: string, ids: string[]) {
  window.localStorage.setItem(key, JSON.stringify(ids));
  window.dispatchEvent(new Event(SYNC));
}

function subscribe(onChange: () => void) {
  const handler = () => onChange();
  window.addEventListener("storage", handler);
  window.addEventListener(SYNC, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(SYNC, handler);
  };
}

function useStoredIds(key: string): string[] {
  return useSyncExternalStore(
    subscribe,
    () => readIds(key),
    () => EMPTY,
  );
}

const kindIcon = {
  trend: TrendingUpIcon,
  table: TableIcon,
  bar: BarChart3Icon,
} as const;

function ReportTable({
  rows,
  query,
  favourites,
  recent,
  isCaPro,
  onToggleFavourite,
  onOpen,
  emptyLabel,
}: {
  rows: ReportDefinition[];
  query: string;
  favourites: string[];
  recent: string[];
  isCaPro: boolean;
  onToggleFavourite: (id: string) => void;
  onOpen: (id: string) => void;
  emptyLabel?: string;
}) {
  const hrefFor = useCompanyHref();

  if (rows.length === 0) {
    return (
      <div className="rounded-2xl bg-card px-5 py-6 text-sm text-muted-foreground shadow-container">
        {emptyLabel ?? `No report matches “${query}”.`}
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl bg-card shadow-container divide-y divide-border-subdued">
      {rows.map((r) => {
        const Icon = kindIcon[r.kind];
        const isFavourite = favourites.includes(r.id);
        const label = isCaPro ? (r.caProName ?? r.name) : r.name;
        const desc = isCaPro
          ? (r.caProDescription ?? r.description)
          : r.description;
        return (
          <div
            key={r.id}
            className="group flex items-center gap-3 px-4 py-3 transition-colors duration-fast hover:bg-surface-hover"
          >
            <Button
              aria-label={
                isFavourite
                  ? `Remove ${label} from favourites`
                  : `Add ${label} to favourites`
              }
              aria-pressed={isFavourite}
              className={
                isFavourite
                  ? "shrink-0 text-warning"
                  : "shrink-0 text-muted-foreground"
              }
              onClick={() => onToggleFavourite(r.id)}
              size="icon"
              variant="tertiary"
            >
              <StarIcon className="size-4" aria-hidden="true" />
            </Button>
            <Link
              className="flex min-w-0 flex-1 items-center justify-between gap-4"
              href={hrefFor(r.href ?? `/reports/${r.id}`)}
              onClick={() => onOpen(r.id)}
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-secondary text-muted-foreground transition-colors group-hover:text-foreground">
                  <Icon aria-hidden="true" className="size-4" />
                </span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <span className="truncate text-sm font-semibold text-foreground">
                    {label}
                  </span>
                  <p className="truncate text-xs text-muted-foreground">
                    {desc}
                    {recent.includes(r.id) && (
                      <span className="text-muted-foreground/75">
                        {" "}
                        · Recently viewed
                      </span>
                    )}
                  </p>
                </div>
              </div>
              <ArrowRightIcon
                aria-hidden="true"
                className="size-4 shrink-0 -translate-x-0.5 text-muted-foreground opacity-0 transition-[opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-0 group-hover:opacity-100 motion-reduce:transition-none"
              />
            </Link>
          </div>
        );
      })}
    </div>
  );
}

export function ReportsIndex() {
  const hrefFor = useCompanyHref();
  const shell = useOptionalShell();
  const cpcEnabled = shell?.cpcEnabled ?? false;
  const isCaPro = shell?.isCaPro ?? false;
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("All");
  const favourites = useStoredIds(FAVOURITES);
  const recent = useStoredIds(RECENT);

  const visibleCatalogue = useMemo(
    () => reportCatalogue.filter((r) => !r.cpcOnly || cpcEnabled),
    [cpcEnabled],
  );

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return visibleCatalogue.filter((r: ReportDefinition) => {
      if (activeCategory !== "All" && r.group !== activeCategory) return false;
      if (!needle) return true;
      return (
        r.name.toLowerCase().includes(needle) ||
        (r.caProName?.toLowerCase().includes(needle) ?? false) ||
        r.description.toLowerCase().includes(needle) ||
        (r.caProDescription?.toLowerCase().includes(needle) ?? false)
      );
    });
  }, [activeCategory, query, visibleCatalogue]);

  const byId = useMemo(
    () => new Map(visibleCatalogue.map((r) => [r.id, r] as const)),
    [visibleCatalogue],
  );

  useAssistantPageContext({
    pathname: "/reports",
    pageTitle: "Reports",
    module: "reports",
    visibleSummary: {
      availableReports: reportCatalogue.length,
      matchingReports: matches.length,
      ...(query ? { searchQuery: query } : {}),
    },
  });

  const toggleFavourite = (id: string) => {
    writeIds(
      FAVOURITES,
      favourites.includes(id)
        ? favourites.filter((entry) => entry !== id)
        : [...favourites, id],
    );
  };

  const openReport = (id: string) => {
    writeIds(
      RECENT,
      [id, ...recent.filter((entry) => entry !== id)].slice(0, 5),
    );
  };

  const pinned = favourites
    .map((id) => byId.get(id))
    .filter((r): r is ReportDefinition => Boolean(r))
    .filter((r) => matches.some((entry) => entry.id === r.id));
  const visited = recent
    .map((id) => byId.get(id))
    .filter((r): r is ReportDefinition => Boolean(r))
    .filter((r) => matches.some((entry) => entry.id === r.id));

  const shared = {
    query,
    favourites,
    recent,
    isCaPro,
    onToggleFavourite: toggleFavourite,
    onOpen: openReport,
  };

  return (
    <main className="flex flex-col gap-6 px-5 py-4">
      <SceneHeader
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="md"
              variant="secondary"
              render={<Link href={hrefFor("/analytics")} />}
            >
              Analytics dashboard
            </Button>
            <Button
              size="md"
              variant="secondary"
              render={<Link href={hrefFor("/analytics/live")} />}
            >
              Live view
            </Button>
            <Button
              size="md"
              variant="secondary"
              render={<Link href={hrefFor("/reports/studio")} />}
            >
              Scout Query Explorer
            </Button>
            <Button
              variant="primary"
              size="md"
              data-primary-cta=""
              render={<Link href={hrefFor("/reports/profit-loss")} />}
            >
              View profit & loss
            </Button>
          </div>
        }
        description="Statements, registers and books computed from your posted entries."
        icon={
          <BarChart3Icon aria-hidden="true" className="size-4.5 text-chart-1" />
        }
        title="Reports"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-xs">
          <SearchIcon
            aria-hidden="true"
            className="pointer-events-none absolute inset-s-2.5 top-1/2 z-10 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            aria-label="Search reports"
            className="ps-8"
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search for reports"
            value={query}
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-full bg-surface-secondary p-1">
          {[
            "All",
            ...reportGroups.filter(
              (g) => g !== "Cost & Profit Centres" || cpcEnabled,
            ),
          ].map((cat) => (
            <Button
              key={cat}
              type="button"
              size="sm"
              variant={activeCategory === cat ? "secondary" : "tertiary"}
              className={
                activeCategory === cat
                  ? "rounded-full bg-card shadow-100"
                  : "rounded-full text-muted-foreground hover:text-foreground"
              }
              onClick={() => setActiveCategory(cat)}
            >
              {cat}
            </Button>
          ))}
        </div>
      </div>

      {pinned.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 font-medium text-sm">Favourites</h2>
          <ReportTable
            rows={pinned}
            emptyLabel="No favourites yet."
            {...shared}
          />
        </section>
      )}
      {visited.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="px-1 font-medium text-sm">Recently viewed</h2>
          <ReportTable
            rows={visited}
            emptyLabel="Nothing viewed yet."
            {...shared}
          />
        </section>
      )}

      {matches.length === 0 ? (
        <Empty className="rounded-2xl bg-card shadow-container py-12">
          <EmptyHeader>
            <Illustration
              name={query.trim() ? "system-search-empty" : "reports-empty"}
              size={query.trim() ? "sm" : "md"}
              fallback={
                <EmptyMedia variant="icon">
                  <SearchIcon />
                </EmptyMedia>
              }
            />
            <EmptyTitle>No report matches &ldquo;{query}&rdquo;</EmptyTitle>
            <EmptyDescription>
              Try a broader term like Profit, GST, Receivables, or Trial
              Balance.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button size="sm" variant="secondary" onClick={() => setQuery("")}>
              Clear search
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        reportGroups.map((group) => {
          if (group === "Cost & Profit Centres" && !cpcEnabled) return null;
          const groupRows = matches.filter((r) => r.group === group);
          if (query.trim() && groupRows.length === 0) return null;
          return (
            <section className="flex flex-col gap-2" key={group}>
              <h2 className="px-1 font-medium text-sm">{group}</h2>
              <ReportTable rows={groupRows} {...shared} />
            </section>
          );
        })
      )}
    </main>
  );
}
